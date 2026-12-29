import { SchedulingService } from './scheduling-service.js';
import type { RevisionRow } from './scheduling-service.js';
import { ApiError, forbidden } from './errors.js';
import { isAdministrator } from './service.js';
import { invalid, objectInput, text } from './validation.js';
import { regulations } from './organizer-ai.js';
import { parseSheet } from './organizer-sheet.js';
import { planImport } from './organizer-import.js';

type Scope = { cookie: string | undefined; org: string; event: string };
export class OrganizerService extends SchedulingService {
  async regulations(cookie: string | undefined, org: string, body: unknown) {
    await this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      if (!isAdministrator(ctx.role)) throw forbidden();
    });
    return regulations(text(objectInput(body, ['text']).text, 'text', 1, 5000));
  }
  async parse({ cookie, org, event }: Scope, body: unknown) {
    await this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, false);
      if (!access.canManage) throw forbidden();
    });
    return parseSheet(body);
  }
  async overview({ cookie, org, event }: Scope) {
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, false);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      const args = [ctx.orgId, e.id];
      const organizer = (
        await c.query(
          'SELECT region,players_per_side AS "playersPerSide",team_count AS "teamCount",cover FROM organizer_settings WHERE org_id=$1 AND event_id=$2',
          args,
        )
      ).rows[0] ?? { region: '', playersPerSide: 5, teamCount: null, cover: 'court' };
      const scheduling = await this.schedulingDto(c, ctx, access);
      const freeze = await this.freeze(c, ctx.orgId, e.id);
      const teams = (
        await c.query(
          `SELECT e.team_name AS "teamName",e.id AS "entryId",e.status,o.group_key AS "group",o.declared_count AS "playerCount"
    FROM entries e LEFT JOIN organizer_entries o ON (e.org_id,e.event_id,e.id)=(o.org_id,o.event_id,o.entry_id)
    WHERE e.org_id=$1 AND e.event_id=$2 AND e.status NOT IN ('WITHDRAWN','REJECTED') ORDER BY o.group_key,e.team_name`,
          args,
        )
      ).rows;
      const revision = (
        await c.query<RevisionRow>(
          'SELECT * FROM schedule_revisions WHERE org_id=$1 AND event_id=$2 AND id=$3',
          [...args, e.current_schedule_revision_id],
        )
      ).rows[0];
      const published = !!scheduling.publication;
      const matchCount = published
        ? scheduling.publication!.matchCount
        : revision
          ? (await this.fixtures(c, revision)).length
          : 0;
      const groupCount =
        revision?.group_config?.groupCount ??
        new Set(teams.map((t) => t.group).filter(Boolean)).size;
      const courts = (
        await c.query(
          "SELECT id,name FROM courts WHERE org_id=$1 AND status='ACTIVE' ORDER BY name",
          [ctx.orgId],
        )
      ).rows;
      const groups = e.format === 'GROUP_KNOCKOUT';
      const assigned = new Map<string, string>();
      if (revision?.group_config)
        revision.ordered_entry_ids.forEach((id, i) => {
          const j = i % groupCount;
          assigned.set(
            id,
            String.fromCharCode(65 + (Math.floor(i / groupCount) % 2 ? groupCount - 1 - j : j)),
          );
        });
      const count = freeze?.entries.length ?? teams.length;
      const ready = !!freeze && count >= 2;
      const valid =
        published || !!(revision && (await this.validation(c, ctx, access, revision)).valid);
      const rules =
        !groups ||
        !!(e as unknown as { locked_standings_ruleset_id: string }).locked_standings_ruleset_id;
      const checks = [
        { key: 'info', label: '赛事资料', passed: !!e.name, detail: e.start_date + ' 开赛' },
        {
          key: 'teams',
          label: groups ? '球队分组' : '球队名单',
          passed: ready && (!groups || !!revision?.group_config),
          detail: !freeze
            ? '请审核并冻结名单'
            : !ready
              ? '请核对计划与冻结队数'
              : organizer.teamCount && organizer.teamCount !== count
                ? '计划 ' + organizer.teamCount + ' 队，按冻结名单 ' + count + ' 队发布'
                : groups
                  ? groupCount + ' 组 · ' + count + ' 支球队'
                  : count + ' 支球队',
        },
        {
          key: 'schedule',
          label: '赛程安排',
          passed: valid && rules,
          detail: !revision
            ? '请先编排赛程'
            : !valid
              ? '请修正赛程冲突'
              : !rules
                ? '请先发布积分规则'
                : matchCount + ' 场，时间无冲突',
        },
        {
          key: 'venue',
          label: '比赛场馆',
          passed: !!e.venue_name && !!courts.length,
          detail: e.venue_name && courts.length ? e.venue_name : '请补齐场馆和场地',
        },
      ];
      return {
        event: this.dtoEvent(access),
        organizer,
        teams: teams.map((t) => ({
          ...t,
          group: assigned.get(t.entryId) ?? t.group ?? '',
          playerCount:
            freeze?.entries.find((x) => x.entryId === t.entryId)?.players.length ?? t.playerCount,
        })),
        groupCount,
        matchCount,
        revisionId: revision?.id ?? null,
        revisionVersion: revision?.version ?? null,
        checks,
        canPublish:
          !published &&
          revision?.status === 'DRAFT' &&
          e.status === 'REGISTRATION_CLOSED' &&
          checks.every((x) => x.passed),
        published,
        courts,
        canImportTeams: isAdministrator(ctx.role) && e.status === 'REGISTRATION_OPEN',
        canImportSchedule:
          scheduling.capabilities.canGenerate &&
          ['GROUP_KNOCKOUT', 'ROUND_ROBIN'].includes(e.format),
      };
    });
  }
  async import({ cookie, org, event }: Scope, body: unknown, commit: boolean) {
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      if (commit) await this.mutex(c, ctx.orgId);
      const access = await this.event(c, ctx, event, commit);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      const scheduling = await this.schedulingDto(c, ctx, access);
      const freeze = await this.freeze(c, ctx.orgId, e.id);
      if (!scheduling.capabilities.canGenerate || !freeze)
        throw new ApiError(409, 'SCHEDULE_NOT_OPEN', '请先审核并冻结报名，已有赛程请进入赛程管理');
      const courts = (
        await c.query<{ name: string; id: string }>(
          "SELECT id,name FROM courts WHERE org_id=$1 AND status='ACTIVE' ORDER BY id FOR SHARE",
          [ctx.orgId],
        )
      ).rows;
      const names = (
        await c.query(
          'SELECT entry_id,group_key FROM organizer_entries WHERE org_id=$1 AND event_id=$2 AND group_key IS NOT NULL',
          [ctx.orgId, e.id],
        )
      ).rows;
      const from = e.start_date + 'T00:00:00+08:00',
        to = e.end_date + 'T23:59:59.999+08:00';
      const occupied = (
        await c.query(
          `SELECT 'court:'||court_id AS key,starts_at,ends_at FROM court_reservations WHERE org_id=$1 AND starts_at<$3 AND ends_at>$2 UNION ALL
    SELECT 'team:'||team_id AS key,starts_at,ends_at FROM team_reservations WHERE org_id=$1 AND starts_at<$3 AND ends_at>$2 AND team_id=ANY($4::uuid[]) LIMIT 10001`,
          [ctx.orgId, from, to, freeze.entries.map((x) => x.teamId)],
        )
      ).rows;
      if (occupied.length > 10000) invalid('资源占用过多，请缩短比赛时段');
      const local = await this.localReservations(
        c,
        [...courts.map((k) => 'court:' + k.id), ...freeze.entries.map((t) => 'team:' + t.teamId)],
        from,
        to,
        0,
      );
      const plan = planImport(
        body,
        freeze,
        e,
        courts,
        new Map(names.map((t) => [t.entry_id, t.group_key])),
        [
          ...occupied.map((r) => ({
            start: r.starts_at.getTime(),
            end: r.ends_at.getTime(),
            resources: [r.key],
          })),
          ...local.map((r) => ({
            start: Date.parse(r.startsAt),
            end: Date.parse(r.endsAt),
            resources: [r.kind.toLowerCase() + ':' + r.resourceId],
          })),
        ],
      );
      if (!commit) return plan.view;
      const { hash, expectedEventVersion } = body as Record<string, unknown>;
      if (hash !== plan.view.hash || expectedEventVersion !== e.version)
        throw new ApiError(409, 'STALE_PREVIEW', '赛事或导入表已变更，请重新预览');
      if (plan.view.conflicts.length) invalid('仍有场地或球队冲突，未写入草稿');
      const revision = await this.storeSchedule(
        c,
        ctx,
        access,
        freeze,
        plan.policy,
        plan.view.hash,
        plan.groupConfig ? 'GK_BALANCED_V1' : 'RR_CIRCLE_V1',
        plan.groupConfig,
        plan.generated,
        null,
      );
      const validation = await this.validation(
        c,
        ctx,
        await this.event(c, ctx, e.id, false),
        revision,
      );
      if (!validation.valid)
        throw new ApiError(409, 'SCHEDULE_CONFLICT', '赛程未通过完整校验，未写入草稿');
      return {
        revisionId: revision.id,
        revisionVersion: revision.version,
        matchCount: plan.view.rows.length,
      };
    });
  }
}
