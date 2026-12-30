import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  EventRulesetData,
  GroupAdvancementMode,
  PlayinPairRule,
  PlayerJerseyKind,
} from '@small-city-basketball/contracts';
import { GroupKnockoutService } from './group-knockout-service.js';
import { normalizeCity } from './directory-domain.js';
import { canAnnounce, planNotice, type ScheduleNotice } from './schedule-notice.js';
import type { OrgActor } from './service.js';
import type { EventAccess, RevisionRow } from './scheduling-service.js';
import { ApiError, forbidden, notFound } from './errors.js';
import { isAdministrator } from './service.js';
import { invalid, objectInput, resourceId, text } from './validation.js';
import { assertJerseyNumbers, expectedVersion } from './registration-validation.js';
import { regulations } from './organizer-ai.js';
import { parseStewardSheet, teamList } from './steward-sheet.js';
import { RecruitmentService } from './recruitment-service.js';
import { parseSheet } from './organizer-sheet.js';
import { planImport } from './organizer-import.js';
import { defaultPlayinPairs } from './group-knockout-domain.js';
import { parseScheduleTimestamp } from './scheduling-domain.js';
import { requestFingerprint } from './recruitment-domain.js';
import { readEntryParticipantEligibility } from './participant-materials-eligibility.js';
import type { ParticipantMaterialGuards } from './participant-materials-guards.js';
import { participantKey, participantKeyId } from './participant-materials-domain.js';
import type { SourceTradeHooks } from './trade-source-hooks.js';
import type { ApiOptions } from './service.js';

type Scope = { cookie: string | undefined; org: string; event: string };

interface ProxyPlayerInput {
  teamName: string;
  name: string;
  jerseyNo: string;
  playerKind: PlayerJerseyKind;
}

export class OrganizerService extends GroupKnockoutService {
  constructor(
    pool: Pool,
    options: ApiOptions,
    private readonly trade?: SourceTradeHooks,
    private readonly materialGuards: ParticipantMaterialGuards = {},
  ) {
    super(pool, options);
  }

  private async loadRuleset(
    c: PoolClient,
    orgId: string,
    eventId: string,
    rulesetId: string | null,
  ): Promise<EventRulesetData | null> {
    if (!rulesetId) return null;
    const row = (
      await c.query<{
        id: string;
        eventId: string;
        version: number;
        minPlayers: number;
        maxPlayers: number;
        zeroAndDoubleZeroDistinct: boolean;
        requireIdentity: boolean;
        requireInsurance: boolean;
        requireParticipantMaterials: boolean;
        jerseyPolicyEnabled: boolean;
        foreignJerseyMin: number | null;
        foreignJerseyMax: number | null;
        localJerseyMin: number | null;
        localJerseyMax: number | null;
        created_at: Date;
      }>(
        `SELECT id,event_id AS "eventId",version,min_players AS "minPlayers",max_players AS "maxPlayers",
         zero_and_double_zero_distinct AS "zeroAndDoubleZeroDistinct",require_identity AS "requireIdentity",
         require_insurance AS "requireInsurance",require_participant_materials AS "requireParticipantMaterials",
         jersey_policy_enabled AS "jerseyPolicyEnabled",foreign_jersey_min AS "foreignJerseyMin",
         foreign_jersey_max AS "foreignJerseyMax",local_jersey_min AS "localJerseyMin",
         local_jersey_max AS "localJerseyMax",created_at
         FROM event_rulesets WHERE org_id=$1 AND event_id=$2 AND id=$3`,
        [orgId, eventId, rulesetId],
      )
    ).rows[0];
    if (!row) return null;
    const {
      created_at,
      requireParticipantMaterials,
      jerseyPolicyEnabled,
      foreignJerseyMin,
      foreignJerseyMax,
      localJerseyMin,
      localJerseyMax,
      ...rest
    } = row;
    return {
      ...rest,
      ...(requireParticipantMaterials ? { requireParticipantMaterials: true } : {}),
      ...(jerseyPolicyEnabled &&
      foreignJerseyMin !== null &&
      foreignJerseyMax !== null &&
      localJerseyMin !== null &&
      localJerseyMax !== null
        ? {
            jerseyPolicy: {
              enabled: true,
              foreignMin: foreignJerseyMin,
              foreignMax: foreignJerseyMax,
              localMin: localJerseyMin,
              localMax: localJerseyMax,
            },
          }
        : {}),
      createdAt: created_at.toISOString(),
    };
  }

  private async loadEventRuleRow(c: PoolClient, orgId: string, eventId: string) {
    const r = (
      await c.query<{
        current_ruleset_id: string | null;
        locked_ruleset_id: string | null;
      }>('SELECT current_ruleset_id,locked_ruleset_id FROM events WHERE org_id=$1 AND id=$2', [
        orgId,
        eventId,
      ])
    ).rows[0];
    return this.loadRuleset(
      c,
      orgId,
      eventId,
      r?.locked_ruleset_id ?? r?.current_ruleset_id ?? null,
    );
  }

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

  async stewardSheet({ cookie, org, event }: Scope, body: unknown) {
    // Authenticate before decompression or model usage. No network call while holding row locks.
    const { calendar, defaultCourt } = await this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, false);
      if (!access.canManage) throw forbidden();
      const calendar = access.row;
      const courts = (
        await c.query<{ name: string }>(
          "SELECT name FROM courts WHERE org_id=$1 AND status='ACTIVE'",
          [ctx.orgId],
        )
      ).rows;
      const matched = courts.find((t) => t.name === calendar.venue_name);
      return {
        calendar,
        defaultCourt: matched?.name ?? (courts.length === 1 ? courts[0]!.name : ''),
      };
    });
    return parseStewardSheet(body, calendar, defaultCourt);
  }

  async overview({ cookie, org, event }: Scope) {
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, false);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      const args = [ctx.orgId, e.id];
      const organizerRow = (
        await c.query(
          `SELECT region,players_per_side AS "playersPerSide",team_count AS "teamCount",cover,
           advancement_mode AS "advancementMode",short_gap_confirmed AS "shortGapConfirmed",
           short_gap_reason AS "shortGapReason",schedule_notice AS notice
           FROM organizer_settings WHERE org_id=$1 AND event_id=$2`,
          args,
        )
      ).rows[0];
      const notice: ScheduleNotice | null = organizerRow?.notice ?? null;
      const organizer = organizerRow
        ? {
            region: organizerRow.region,
            playersPerSide: organizerRow.playersPerSide,
            teamCount: organizerRow.teamCount,
            cover: organizerRow.cover,
            ...(organizerRow.advancementMode === 'GROUP_PLAYIN_TOP16'
              ? { advancementMode: 'GROUP_PLAYIN_TOP16' as const }
              : {}),
            ...(organizerRow.shortGapConfirmed
              ? {
                  shortGapConfirmed: true,
                  shortGapReason: organizerRow.shortGapReason ?? null,
                }
              : {}),
          }
        : {
            region: '',
            playersPerSide: 5,
            teamCount: null,
            cover: 'court',
          };
      const scheduling = await this.schedulingDto(c, ctx, access);
      const freeze = await this.freeze(c, ctx.orgId, e.id);
      const teams = (
        await c.query(
          `SELECT e.team_name AS "teamName",e.id AS "entryId",e.status,o.group_key AS "group",
           COALESCE(NULLIF((SELECT count(*)::int FROM entry_roster_players p WHERE p.org_id=e.org_id AND p.entry_id=e.id AND p.revision_id=e.roster_revision_id), 0), o.declared_count, 0) AS "playerCount"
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
      const playinSlotsCount = (
        await c.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM event_playin_slots WHERE org_id=$1 AND event_id=$2',
          args,
        )
      ).rows[0]!.n;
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
      const rules = !groups || !!e.locked_standings_ruleset_id;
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
                : playinSlotsCount > 0
                  ? matchCount + ' 场小组赛 + ' + playinSlotsCount + ' 场附加赛占位，时间无冲突'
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
        playinSlotsCount,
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
        scheduleNotice: notice
          ? {
              publicEventId: notice.publicEventId,
              createdAt: notice.createdAt,
              durationMinutes: notice.durationMinutes,
              city: notice.city,
              slots: notice.slots,
              rows: notice.rows.map(
                ({ home, away, date, time, court, group, officialOrder, durationMinutes }) => ({
                  home,
                  away,
                  date,
                  time,
                  court,
                  group,
                  officialOrder,
                  durationMinutes,
                }),
              ),
            }
          : null,
        canPublishNotice: !notice && canAnnounce(e.format, e.status, rules, !!freeze, teams.length),
        canImportTeams: isAdministrator(ctx.role) && e.status === 'REGISTRATION_OPEN',
        canImportSchedule:
          scheduling.capabilities.canGenerate &&
          ['GROUP_KNOCKOUT', 'ROUND_ROBIN'].includes(e.format),
      };
    });
  }

  private async importResources(
    c: PoolClient,
    ctx: OrgActor,
    e: EventAccess['row'],
    entries: { teamId: string }[],
  ) {
    const courts = (
      await c.query<{ name: string; id: string }>(
        "SELECT id,name FROM courts WHERE org_id=$1 AND status='ACTIVE' ORDER BY id FOR SHARE",
        [ctx.orgId],
      )
    ).rows;
    const from = e.start_date + 'T00:00:00+08:00',
      to = e.end_date + 'T23:59:59.999+08:00';
    const occupied = (
      await c.query(
        `SELECT 'court:'||court_id AS key,starts_at,ends_at FROM court_reservations WHERE org_id=$1 AND starts_at<$3 AND ends_at>$2 UNION ALL
           SELECT 'team:'||team_id AS key,starts_at,ends_at FROM team_reservations WHERE org_id=$1 AND starts_at<$3 AND ends_at>$2 AND team_id=ANY($4::uuid[]) LIMIT 10001`,
        [ctx.orgId, from, to, entries.map((x) => x.teamId)],
      )
    ).rows;
    if (occupied.length > 10000) invalid('资源占用过多，请缩短比赛时段');
    const local = await this.localReservations(
      c,
      [...courts.map((k) => 'court:' + k.id), ...entries.map((t) => 'team:' + t.teamId)],
      from,
      to,
      0,
    );
    return {
      courts,
      bookings: [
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
    };
  }

  private checkGaps(
    plan: Pick<ReturnType<typeof planImport>, 'requiresShortGapConfirmation' | 'shortGapWarnings'>,
    rawBody: Record<string, unknown>,
  ) {
    const { shortGapConfirmed, shortGapReason } = rawBody;
    let confirmedReason: string | null = null;
    if (plan.requiresShortGapConfirmation) {
      if (shortGapConfirmed !== true)
        throw new ApiError(
          409,
          'SHORT_GAP_CONFIRMATION_REQUIRED',
          '赛程存在小于60分钟的短间隔风险场次，需主办方勾选确认并填写说明后方可保存',
          { shortGapWarnings: plan.shortGapWarnings },
        );
      confirmedReason = text(shortGapReason, 'shortGapReason', 4, 500);
    }
    return confirmedReason;
  }

  async scheduleNotice(
    { cookie, org, event }: Scope,
    raw: unknown,
    commit: boolean,
    steward = false,
  ) {
    const body = objectInput(raw, [
      'rows',
      'durationMinutes',
      'mode',
      'expectedEventVersion',
      'hash',
      'slots',
      'city',
      'confirmPublic',
      'shortGapConfirmed',
      'shortGapReason',
    ]);
    if (steward) body.mode = 'EXTERNAL_OFFICIAL';
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      if (commit) await this.mutex(c, ctx.orgId);
      const access = await this.event(c, ctx, event, commit);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      if (expectedVersion(body.expectedEventVersion) !== e.version)
        throw new ApiError(409, 'STALE_PREVIEW', '赛事已更新，请重新预览');
      const args = [ctx.orgId, e.id];
      const existing = await c.query(
        'SELECT 1 FROM organizer_settings WHERE org_id=$1 AND event_id=$2 AND schedule_notice IS NOT NULL',
        args,
      );
      if (existing.rowCount) throw new ApiError(409, 'NOTICE_ALREADY_PUBLIC', '请先撤下原赛程公告');
      const teams = (
        await c.query<{ teamName: string; entryId: string; teamId: string; group: string }>(
          `SELECT r.id AS "entryId",r.team_id AS "teamId",r.team_name AS "teamName", COALESCE(o.group_key,'') AS "group"
         FROM entries r LEFT JOIN organizer_entries o ON (o.org_id,o.event_id,o.entry_id)=(r.org_id,r.event_id,r.id)
         WHERE r.org_id=$1 AND r.event_id=$2 AND r.status NOT IN ('REJECTED','WITHDRAWN')
         ORDER BY r.id FOR SHARE OF r`,
          args,
        )
      ).rows;
      const reusedTeamCount = teams.length;
      const missing: { teamName: string; group: string }[] = [];
      if (steward) {
        if (e.current_schedule_revision_id) invalid('已有正式排赛草稿，请先在赛程管理中核对');
        const declared = teamList(body.rows);
        if (
          teams.some(
            (t) =>
              !declared.some((d) => d.teamName === t.teamName && (!t.group || t.group === d.group)),
          )
        )
          invalid('已有参赛球队名称或组别与表格不一致，请先核对本届报名');
        for (const t of declared)
          if (!teams.some((old) => old.teamName === t.teamName)) missing.push(t);
        if (missing.length && !isAdministrator(ctx.role)) throw forbidden();
        if (missing.length && e.status !== 'REGISTRATION_OPEN')
          invalid('请先配置报名规则并开放报名，再导入新球队');
      }
      if (
        !canAnnounce(
          e.format,
          e.status,
          !!e.locked_standings_ruleset_id,
          !!(await this.freeze(c, ctx.orgId, e.id)),
          teams.length + missing.length,
        )
      )
        throw new ApiError(
          409,
          'NOTICE_NOT_OPEN',
          '请先确认32队、分组赛制和已发布的积分规则，在冻结报名前公告赛程',
        );
      if (
        !Array.isArray(body.slots) ||
        body.slots.length !== 8 ||
        body.slots.some(
          (s) =>
            !s ||
            typeof s !== 'object' ||
            !['slotCode', 'homeGroupKey', 'awayGroupKey'].every(
              (key) => typeof s[key] === 'string' && s[key].trim(),
            ) ||
            ![2, 3].includes(s.homeGroupRank) ||
            ![2, 3].includes(s.awayGroupRank),
        )
      )
        invalid('请完整填写8场附加赛编号和名次来源');
      const createTeams = missing.length
        ? await new RecruitmentService(this.pool, this.options).prepareNoticeTeams(
            c,
            cookie,
            org,
            event,
            missing,
          )
        : null;
      const { courts, bookings } = await this.importResources(c, ctx, e, teams);
      // Stable lookup keys for the pure schedule solver. Never use them in database queries.
      for (const [i, t] of missing.entries()) {
        const key = '00000000-0000-4000-8000-' + String(i + 1).padStart(12, '0');
        teams.push({ ...t, teamId: key, entryId: key });
      }
      const prepared = await this.preparePlayin(c, ctx, access, {
        expectedEventVersion: e.version,
        durationMinutes: body.durationMinutes,
        slots: body.slots,
      });
      const plan = planNotice({
        body,
        event: e,
        teams,
        courts,
        bookings,
        slots: prepared.slots,
        city: normalizeCity(body.city, invalid),
      });
      if (steward && prepared.risks.length) {
        plan.view.shortGapWarnings.push(...prepared.risks);
        plan.view.requiresShortGapConfirmation = true;
      }
      const hash = steward
        ? requestFingerprint({
            source: 'steward',
            actor: ctx.user.id,
            org: ctx.orgId,
            event: e.id,
            version: e.version,
            notice: plan.view.hash,
            missing,
          })
        : plan.view.hash;
      if (!commit)
        return steward
          ? { ...plan.view, hash, newTeamCount: missing.length, reusedTeamCount }
          : plan.view;
      if (body.confirmPublic !== true) invalid('请明确确认公开赛程并列入公开目录');
      if (body.hash !== hash) throw new ApiError(409, 'STALE_PREVIEW', '预览已变化，请重新确认');
      if (plan.view.conflicts.length) invalid('请先解决赛程冲突');
      const reason = this.checkGaps(plan.view, body);
      const notice = plan.materialize();
      if (createTeams) {
        const fresh = await createTeams();
        for (const t of notice.teams) {
          const created = fresh.get(t.teamName);
          if (created) Object.assign(t, created);
          else if (missing.some((x) => x.teamName === t.teamName))
            invalid('未能为新球队创建本届报名');
        }
      }
      await this.ensureFreshSession(c, ctx);
      // Slot upsert and event version bump are atomic with the snapshot and audit.
      await prepared.save();
      await c.query(
        'UPDATE organizer_settings SET schedule_notice=$3::jsonb WHERE org_id=$1 AND event_id=$2',
        [...args, JSON.stringify(notice)],
      );
      await this.audit(c, ctx.user.id, ctx.orgId, 'schedule_notice.published', 'event', e.id, {
        hash: notice.hash,
        reason,
        listed: true,
        matchCount: 48,
        slotCount: 8,
      });
      return {
        publicEventId: notice.publicEventId,
        matchCount: 48,
        slotCount: 8,
        eventVersion: e.version + 1,
      };
    });
  }

  async withdrawNotice({ cookie, org, event }: Scope, raw: unknown) {
    const body = objectInput(raw, ['expectedEventVersion', 'publicEventId']);
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, true);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      if (e.version !== expectedVersion(body.expectedEventVersion))
        throw new ApiError(409, 'VERSION_CONFLICT', '赛事已更新');
      const id = text(body.publicEventId, 'publicEventId', 43, 43);
      await this.ensureFreshSession(c, ctx);
      const removed = await c.query(
        "UPDATE organizer_settings SET schedule_notice=NULL WHERE org_id=$1 AND event_id=$2 AND schedule_notice->>'publicEventId'=$3",
        [ctx.orgId, e.id, id],
      );
      if (!removed.rowCount) throw notFound();
      await c.query(
        'UPDATE events SET version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND id=$2',
        [ctx.orgId, e.id],
      );
      await this.audit(c, ctx.user.id, ctx.orgId, 'schedule_notice.withdrawn', 'event', e.id);
      return { withdrawn: true, eventVersion: e.version + 1 };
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
      const settingsRow = (
        await c.query<{ advancement_mode: GroupAdvancementMode }>(
          'SELECT advancement_mode FROM organizer_settings WHERE org_id=$1 AND event_id=$2',
          [ctx.orgId, e.id],
        )
      ).rows[0];
      const existingPlayin = (
        await c.query<{
          slot_code: string;
          home_group_key: string;
          home_group_rank: number;
          away_group_key: string;
          away_group_rank: number;
        }>(
          'SELECT slot_code,home_group_key,home_group_rank,away_group_key,away_group_rank FROM event_playin_slots WHERE org_id=$1 AND event_id=$2 ORDER BY position_no',
          [ctx.orgId, e.id],
        )
      ).rows;
      const playinPairs: PlayinPairRule[] | undefined = existingPlayin.length
        ? existingPlayin.map((r) => ({
            slotCode: r.slot_code,
            homeGroupKey: r.home_group_key,
            homeGroupRank: r.home_group_rank,
            awayGroupKey: r.away_group_key,
            awayGroupRank: r.away_group_rank,
          }))
        : undefined;
      const { courts, bookings } = await this.importResources(c, ctx, e, freeze.entries);
      const names = (
        await c.query(
          'SELECT entry_id,group_key FROM organizer_entries WHERE org_id=$1 AND event_id=$2 AND group_key IS NOT NULL',
          [ctx.orgId, e.id],
        )
      ).rows;
      const plan = planImport(
        body,
        freeze,
        e,
        courts,
        new Map(names.map((t) => [t.entry_id, t.group_key])),
        bookings,
        {
          advancementMode: settingsRow?.advancement_mode,
          playinPairs,
        },
      );
      if (!commit) return plan.view;
      const rawBody = body as Record<string, unknown>;
      const { hash, expectedEventVersion } = rawBody;
      if (hash !== plan.view.hash || expectedEventVersion !== e.version)
        throw new ApiError(409, 'STALE_PREVIEW', '赛事或导入表已变更，请重新预览');
      if (plan.view.conflicts.length) invalid('仍有场地或球队冲突，未写入草稿');
      const confirmedReason = this.checkGaps(plan, rawBody);
      const revision = await this.storeSchedule(
        c,
        ctx,
        access,
        freeze,
        plan.policy,
        plan.seed,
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
      const finalAdvMode =
        plan.groupConfig?.advancementMode ?? settingsRow?.advancement_mode ?? 'DIRECT_TOP2';
      if (confirmedReason || finalAdvMode === 'GROUP_PLAYIN_TOP16') {
        await c.query(
          `INSERT INTO organizer_settings(org_id,event_id,region,players_per_side,team_count,cover,advancement_mode,short_gap_confirmed,short_gap_reason,short_gap_confirmed_by,short_gap_confirmed_at)
           VALUES($1,$2,'',5,$3,'court',$4,$5,$6,$7,$8)
           ON CONFLICT (org_id,event_id) DO UPDATE SET
             advancement_mode=EXCLUDED.advancement_mode,
             short_gap_confirmed=CASE WHEN EXCLUDED.short_gap_confirmed THEN true ELSE organizer_settings.short_gap_confirmed END,
             short_gap_reason=COALESCE(EXCLUDED.short_gap_reason, organizer_settings.short_gap_reason),
             short_gap_confirmed_by=COALESCE(EXCLUDED.short_gap_confirmed_by, organizer_settings.short_gap_confirmed_by),
             short_gap_confirmed_at=COALESCE(EXCLUDED.short_gap_confirmed_at, organizer_settings.short_gap_confirmed_at)`,
          [
            ctx.orgId,
            e.id,
            freeze.entries.length,
            finalAdvMode,
            Boolean(confirmedReason),
            confirmedReason,
            confirmedReason ? ctx.user.id : null,
            confirmedReason ? new Date().toISOString() : null,
          ],
        );
      }
      if (confirmedReason) {
        await this.audit(
          c,
          ctx.user.id,
          ctx.orgId,
          'SCHEDULE_IMPORT_SHORT_GAP_CONFIRMED',
          'event',
          e.id,
          {
            revisionId: revision.id,
            reason: confirmedReason,
            warningCount: plan.shortGapWarnings.length,
            warnings: plan.shortGapWarnings.map((w) => ({
              date: w.date,
              time: w.time,
              nextTime: w.nextTime,
              gapMinutes: w.gapMinutes,
              suggestedDurationMinutes: w.suggestedDurationMinutes,
            })),
          },
        );
      }
      return {
        revisionId: revision.id,
        revisionVersion: revision.version,
        matchCount: plan.view.rows.length,
        ...(plan.shortGapWarnings.length ? { shortGapWarnings: plan.shortGapWarnings } : {}),
      };
    });
  }

  async getPlayinSlots({ cookie, org, event }: Scope) {
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, false);
      if (!access.canManage) throw forbidden();
      const rows = (
        await c.query<{
          id: string;
          slot_code: string;
          position_no: number;
          official_order: number | null;
          home_group_key: string;
          home_group_rank: number;
          away_group_key: string;
          away_group_rank: number;
          court_id: string;
          court_name: string;
          starts_at: Date;
          ends_at: Date;
          resolved_match_id: string | null;
          resolved_at: Date | null;
          version: number;
        }>(
          `SELECT s.*, ct.name AS court_name
           FROM event_playin_slots s JOIN courts ct ON ct.org_id=s.org_id AND ct.id=s.court_id
           WHERE s.org_id=$1 AND s.event_id=$2 ORDER BY s.position_no`,
          [ctx.orgId, access.row.id],
        )
      ).rows;
      return {
        event: this.dtoEvent(access),
        slots: rows.map((r) => ({
          id: r.id,
          slotCode: r.slot_code,
          positionNo: r.position_no,
          officialOrder: r.official_order,
          homeGroupKey: r.home_group_key,
          homeGroupRank: r.home_group_rank,
          awayGroupKey: r.away_group_key,
          awayGroupRank: r.away_group_rank,
          homeSourceLabel: `${r.home_group_key}组第${r.home_group_rank}名`,
          awaySourceLabel: `${r.away_group_key}组第${r.away_group_rank}名`,
          courtId: r.court_id,
          courtName: r.court_name,
          startsAt: r.starts_at.toISOString(),
          endsAt: r.ends_at.toISOString(),
          plannedDurationMinutes: Math.max(
            1,
            Math.round((r.ends_at.getTime() - r.starts_at.getTime()) / 60000),
          ),
          resolvedMatchId: r.resolved_match_id,
          resolvedAt: r.resolved_at?.toISOString() ?? null,
          version: r.version,
        })),
      };
    });
  }

  async putPlayinSlots({ cookie, org, event }: Scope, raw: unknown) {
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, true);
      if (!access.canManage) throw forbidden();
      if (
        (
          await c.query(
            'SELECT 1 FROM organizer_settings WHERE org_id=$1 AND event_id=$2 AND schedule_notice IS NOT NULL',
            [ctx.orgId, access.row.id],
          )
        ).rowCount
      )
        throw new ApiError(409, 'NOTICE_ALREADY_PUBLIC', '修改附加赛前请先撤下赛程公告');
      return (await this.preparePlayin(c, ctx, access, raw)).save();
    });
  }

  private async preparePlayin(c: PoolClient, ctx: OrgActor, access: EventAccess, raw: unknown) {
    const input = objectInput(raw, ['expectedEventVersion', 'durationMinutes', 'slots']);
    const version = expectedVersion(input.expectedEventVersion);
    const defaultDuration =
      input.durationMinutes === undefined ? 90 : Number(input.durationMinutes);
    if (!Number.isInteger(defaultDuration) || defaultDuration < 30 || defaultDuration > 1440)
      invalid('预计场地占用时长须为 30–1440 分钟');
    if (!Array.isArray(input.slots) || ![4, 8].includes(input.slots.length))
      invalid('附加赛占位配置须为 4 场或 8 场');
    const rawSlots = input.slots as unknown[];
    const e = access.row;
    if (e.format !== 'GROUP_KNOCKOUT')
      throw new ApiError(422, 'UNSUPPORTED_EVENT_FORMAT', '仅分组接淘汰赛事支持附加赛占位配置');
    if (e.version !== version)
      throw new ApiError(409, 'VERSION_CONFLICT', '赛事已更新，请刷新后再保存');
    const existingPub = await c.query(
      'SELECT 1 FROM group_qualification_publications WHERE org_id=$1 AND event_id=$2',
      [ctx.orgId, e.id],
    );
    if (existingPub.rowCount)
      throw new ApiError(409, 'PLAYIN_ALREADY_PUBLISHED', '附加赛已正式解析发布，不能修改占位配置');
    const courts = (
      await c.query<{ id: string; name: string }>(
        "SELECT id,name FROM courts WHERE org_id=$1 AND status='ACTIVE' ORDER BY id FOR SHARE",
        [ctx.orgId],
      )
    ).rows;
    const courtById = new Map(courts.map((ct) => [ct.id, ct]));
    const courtByName = new Map(courts.map((ct) => [ct.name, ct]));
    const groupCount = rawSlots.length as 4 | 8;
    const validGroups = new Set(
      Array.from({ length: groupCount }, (_, i) => String.fromCharCode(65 + i)),
    );
    const from = Date.parse(e.start_date + 'T00:00:00+08:00');
    const until = Date.parse(e.end_date + 'T00:00:00+08:00') + 86400000;
    const seenCodes = new Set<string>();
    const seenSeeds = new Set<string>();
    const defaults = defaultPlayinPairs(groupCount);

    const parsed = rawSlots.map((rawSlot, idx) => {
      const s = objectInput(rawSlot, [
        'slotCode',
        'officialOrder',
        'homeGroupKey',
        'homeGroupRank',
        'awayGroupKey',
        'awayGroupRank',
        'courtId',
        'court',
        'date',
        'time',
        'startsAt',
        'durationMinutes',
      ]);
      const fallback = defaults[idx]!;
      const slotCode =
        typeof s.slotCode === 'string' && s.slotCode.trim()
          ? s.slotCode.trim().toUpperCase()
          : fallback.slotCode;
      if (!/^P0[1-8]$/.test(slotCode) || seenCodes.has(slotCode)) invalid('附加赛编号无效或重复');
      seenCodes.add(slotCode);
      const homeGroupKey =
        typeof s.homeGroupKey === 'string'
          ? s.homeGroupKey.trim().toUpperCase()
          : fallback.homeGroupKey;
      const awayGroupKey =
        typeof s.awayGroupKey === 'string'
          ? s.awayGroupKey.trim().toUpperCase()
          : fallback.awayGroupKey;
      const homeGroupRank =
        s.homeGroupRank === undefined ? fallback.homeGroupRank : Number(s.homeGroupRank);
      const awayGroupRank =
        s.awayGroupRank === undefined ? fallback.awayGroupRank : Number(s.awayGroupRank);
      if (
        !validGroups.has(homeGroupKey) ||
        !validGroups.has(awayGroupKey) ||
        homeGroupKey === awayGroupKey ||
        !Number.isInteger(homeGroupRank) ||
        !Number.isInteger(awayGroupRank) ||
        homeGroupRank < 2 ||
        homeGroupRank > 3 ||
        awayGroupRank < 2 ||
        awayGroupRank > 3
      )
        invalid('附加赛必须配置不同小组第2名与第3名交叉对阵');
      const hs = `${homeGroupKey}${homeGroupRank}`;
      const as = `${awayGroupKey}${awayGroupRank}`;
      if (seenSeeds.has(hs) || seenSeeds.has(as)) invalid('同一小组名次只能参加一场附加赛');
      seenSeeds.add(hs);
      seenSeeds.add(as);
      const ct =
        typeof s.courtId === 'string'
          ? courtById.get(resourceId(s.courtId))
          : typeof s.court === 'string'
            ? courtByName.get(s.court.trim())
            : undefined;
      if (!ct) invalid(`附加赛 ${slotCode} 请选择有效启用场地`);
      const startsAtIso =
        typeof s.startsAt === 'string'
          ? parseScheduleTimestamp(s.startsAt)
          : parseScheduleTimestamp(
              text(s.date, 'date', 10, 10) + 'T' + text(s.time, 'time', 5, 5) + ':00+08:00',
            );
      const startMs = Date.parse(startsAtIso);
      if (startMs < from || startMs >= until) invalid(`附加赛 ${slotCode} 超出赛事日期范围`);
      let officialOrder: number | null = null;
      if (s.officialOrder !== undefined && s.officialOrder !== null && s.officialOrder !== '') {
        const n = Number(s.officialOrder);
        if (!Number.isInteger(n) || n < 1 || n > 999) invalid('附加赛场序须为 1–999 的整数');
        officialOrder = n;
      }
      const explicitDur =
        s.durationMinutes !== undefined && s.durationMinutes !== null
          ? Number(s.durationMinutes)
          : undefined;
      if (
        explicitDur !== undefined &&
        (!Number.isInteger(explicitDur) || explicitDur < 30 || explicitDur > 1440)
      )
        invalid('附加赛单场占用时长须为 30–1440 分钟');
      return {
        slotCode,
        positionNo: idx + 1,
        officialOrder,
        homeGroupKey,
        homeGroupRank,
        awayGroupKey,
        awayGroupRank,
        courtId: ct.id,
        courtName: ct.name,
        startMs,
        startsAtIso,
        explicitDur,
        durationMinutes: explicitDur ?? defaultDuration,
        endsAtIso: '',
      };
    });

    // Compute adjacent same-court occupancy cleanly (e.g. 19:00 & 20:25 => 85m) while blocking true overlap (< 30m).
    const risks: ReturnType<typeof planImport>['shortGapWarnings'] = [];
    const byCourt = new Map<string, typeof parsed>();
    for (const p of parsed) {
      const list = byCourt.get(p.courtId) ?? [];
      list.push(p);
      byCourt.set(p.courtId, list);
    }
    for (const list of byCourt.values()) {
      list.sort((a, b) => a.startMs - b.startMs);
      for (let i = 0; i < list.length; i++) {
        const cur = list[i]!;
        const nxt = list[i + 1];
        if (nxt) {
          const gapMin = Math.round((nxt.startMs - cur.startMs) / 60000);
          if (gapMin < 30)
            throw new ApiError(
              409,
              'SCHEDULE_CONFLICT',
              `附加赛 ${cur.slotCode} 与 ${nxt.slotCode} 存在真实场地时间重叠`,
            );
          if (gapMin < 60) {
            const local = (ms: number) => new Date(ms + 8 * 3600000).toISOString();
            risks.push({
              index: 48 + cur.positionNo - 1,
              nextIndex: 48 + nxt.positionNo - 1,
              officialOrder: cur.officialOrder,
              nextOfficialOrder: nxt.officialOrder,
              date: local(cur.startMs).slice(0, 10),
              time: local(cur.startMs).slice(11, 16),
              nextTime: local(nxt.startMs).slice(11, 16),
              court: cur.courtName,
              gapMinutes: gapMin,
              suggestedDurationMinutes: Math.min(gapMin, cur.durationMinutes),
              severity: 'HIGH',
              requiresConfirmation: true,
              message: `附加赛 ${cur.slotCode} 与 ${nxt.slotCode} 同场地间隔仅 ${gapMin} 分钟，需核对开赛时间`,
            });
          }
          if (cur.explicitDur === undefined && gapMin < cur.durationMinutes) {
            cur.durationMinutes = gapMin;
          } else if (cur.durationMinutes > gapMin) {
            throw new ApiError(
              409,
              'SCHEDULE_CONFLICT',
              `附加赛 ${cur.slotCode} 占用时长与 ${nxt.slotCode} 冲突`,
            );
          }
        }
        const endMs = cur.startMs + cur.durationMinutes * 60000;
        if (endMs > until) invalid(`附加赛 ${cur.slotCode} 结束时间超出赛事日期`);
        cur.endsAtIso = new Date(endMs).toISOString();
      }
    }

    await this.ensureFreshSession(c, ctx);
    const existingRevision = (
      await c.query<{ group_config: { playinPairs?: PlayinPairRule[] } | null }>(
        'SELECT group_config FROM schedule_revisions WHERE org_id=$1 AND event_id=$2 ORDER BY created_at DESC, id DESC LIMIT 1',
        [ctx.orgId, e.id],
      )
    ).rows[0];
    if (existingRevision) {
      const configured =
        existingRevision.group_config?.playinPairs ?? defaultPlayinPairs(groupCount);
      const mismatch = parsed.some((slot) => {
        const pair = configured.find((item) => item.slotCode === slot.slotCode);
        return (
          !pair ||
          pair.homeGroupKey !== slot.homeGroupKey ||
          pair.homeGroupRank !== slot.homeGroupRank ||
          pair.awayGroupKey !== slot.awayGroupKey ||
          pair.awayGroupRank !== slot.awayGroupRank
        );
      });
      if (mismatch)
        throw new ApiError(
          409,
          'PLAYIN_PAIRING_LOCKED',
          '赛程已生成，附加赛对阵来源不能再改；如需调整请先处理现有赛程草稿',
        );
    }
    return {
      risks,
      slots: parsed.map((p) => ({
        slotCode: p.slotCode,
        officialOrder: p.officialOrder,
        homeGroupKey: p.homeGroupKey,
        homeGroupRank: p.homeGroupRank,
        awayGroupKey: p.awayGroupKey,
        awayGroupRank: p.awayGroupRank,
        courtId: p.courtId,
        courtName: p.courtName,
        startsAt: p.startsAtIso,
        endsAt: p.endsAtIso,
      })),
      save: async () => {
        for (const p of parsed) {
          await c.query(
            `INSERT INTO event_playin_slots(id,org_id,event_id,slot_code,position_no,official_order,home_group_key,home_group_rank,away_group_key,away_group_rank,court_id,starts_at,ends_at,created_by)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::timestamptz,$13::timestamptz,$14)
           ON CONFLICT (org_id,event_id,slot_code) DO UPDATE SET
             official_order=EXCLUDED.official_order,
             home_group_key=EXCLUDED.home_group_key,
             home_group_rank=EXCLUDED.home_group_rank,
             away_group_key=EXCLUDED.away_group_key,
             away_group_rank=EXCLUDED.away_group_rank,
             court_id=EXCLUDED.court_id,
             starts_at=EXCLUDED.starts_at,
             ends_at=EXCLUDED.ends_at,
             version=event_playin_slots.version+1,
             updated_at=clock_timestamp()`,
            [
              randomUUID(),
              ctx.orgId,
              e.id,
              p.slotCode,
              p.positionNo,
              p.officialOrder,
              p.homeGroupKey,
              p.homeGroupRank,
              p.awayGroupKey,
              p.awayGroupRank,
              p.courtId,
              p.startsAtIso,
              p.endsAtIso,
              ctx.user.id,
            ],
          );
        }
        await c.query(
          `INSERT INTO organizer_settings(org_id,event_id,region,players_per_side,team_count,cover,advancement_mode)
         VALUES($1,$2,'',5,$3,'court','GROUP_PLAYIN_TOP16')
         ON CONFLICT (org_id,event_id) DO UPDATE SET advancement_mode='GROUP_PLAYIN_TOP16'`,
          [ctx.orgId, e.id, groupCount * 4],
        );
        await c.query(
          'UPDATE events SET version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND id=$2',
          [ctx.orgId, e.id],
        );
        await this.audit(c, ctx.user.id, ctx.orgId, 'PLAYIN_SLOTS_CONFIGURED', 'event', e.id, {
          count: parsed.length,
          slots: parsed.map((p) => ({
            slotCode: p.slotCode,
            home: `${p.homeGroupKey}${p.homeGroupRank}`,
            away: `${p.awayGroupKey}${p.awayGroupRank}`,
            startsAt: p.startsAtIso,
            endsAt: p.endsAtIso,
          })),
        });
        return {
          eventVersion: e.version + 1,
          count: parsed.length,
          slots: parsed.map((p) => ({
            slotCode: p.slotCode,
            positionNo: p.positionNo,
            officialOrder: p.officialOrder,
            homeSourceLabel: `${p.homeGroupKey}组第${p.homeGroupRank}名`,
            awaySourceLabel: `${p.awayGroupKey}组第${p.awayGroupRank}名`,
            courtId: p.courtId,
            courtName: p.courtName,
            startsAt: p.startsAtIso,
            endsAt: p.endsAtIso,
            plannedDurationMinutes: p.durationMinutes,
          })),
        };
      },
    };
  }

  async tryAutoResolvePlayin(cookie: string | undefined, org: string, eventId: string) {
    const check = await this.pool.query<{
      advancement_mode: string;
      unresolved: number;
      total: number;
    }>(
      `SELECT COALESCE(s.advancement_mode,'DIRECT_TOP2') AS advancement_mode,
              COUNT(p.id)::int AS total,
              COUNT(p.id) FILTER (WHERE p.resolved_match_id IS NULL)::int AS unresolved
         FROM organizer_settings s
         LEFT JOIN event_playin_slots p ON p.org_id=s.org_id AND p.event_id=s.event_id
        WHERE s.org_id=$1 AND s.event_id=$2
        GROUP BY s.advancement_mode`,
      [org, eventId],
    );
    const row = check.rows[0];
    if (!row || row.advancement_mode !== 'GROUP_PLAYIN_TOP16') return;
    if (row.total === 0 || row.unresolved === 0) return;
    const current = await this.getGroups(cookie, org, eventId);
    if (current.competition?.qualification.status !== 'READY') return;
    await this.resolvePlayinSlots({ cookie, org, event: eventId }, {}, true);
  }

  async resolvePlayinSlots({ cookie, org, event }: Scope, raw: unknown, automatic = false) {
    const input = objectInput(raw ?? {}, ['reason']);
    const reason =
      input.reason === undefined
        ? '小组赛全部确认，按正式附加赛占位配置自动解析对阵'
        : text(input.reason, 'reason', 4, 500);
    const current = await this.getGroups(cookie, org, event);
    const comp = current.competition;
    if (!comp || comp.advancementMode !== 'GROUP_PLAYIN_TOP16')
      throw new ApiError(422, 'UNSUPPORTED_EVENT_FORMAT', '当前赛事未启用小组赛+附加赛模式');
    if (comp.qualification.status === 'PUBLISHED') {
      return { alreadyPublished: true, groupKnockout: current };
    }
    if (comp.qualification.status !== 'READY' || !comp.nextRound) {
      throw new ApiError(
        409,
        'GROUP_QUALIFICATION_NOT_READY',
        comp.qualification.status === 'TIE_BREAK_REQUIRED'
          ? `小组 ${comp.qualification.unresolvedGroups.join('、')} 存在影响晋级的同分，请先完成抽签`
          : '小组赛尚未全部确认，暂不能解析正式附加赛对阵',
      );
    }
    const slots = comp.playinSlots ?? [];
    if (
      slots.length !== comp.nextRound.fixtures.length ||
      slots.some((s) => !s.courtId || !s.startsAt)
    )
      throw new ApiError(422, 'PLAYIN_SLOTS_INCOMPLETE', '请先完整配置全部附加赛占位时间与场地');
    const allocations = comp.nextRound.fixtures.map((f) => {
      const slot = slots.find((s) => s.positionNo === f.positionNo);
      if (!slot || !slot.courtId || !slot.startsAt)
        throw new ApiError(422, 'PLAYIN_SLOTS_INCOMPLETE', '附加赛占位配置缺失');
      return { fixtureKey: f.fixtureKey, courtId: slot.courtId, startsAt: slot.startsAt };
    });
    const updated = await this.publishQualification(
      cookie,
      org,
      event,
      {
        type: 'PUBLISH_QUALIFICATION',
        expectedEventVersion: current.event.version,
        expectedSourceHash: comp.qualification.sourceHash,
        reason,
        allocations,
      },
      automatic,
    );
    return { alreadyPublished: false, groupKnockout: updated };
  }

  private parseProxyPlayers(raw: unknown): ProxyPlayerInput[] {
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 1920)
      invalid('请提供 1–1920 条球员记录');
    return raw.map((item, i) => {
      const p = objectInput(item, ['teamName', 'name', 'jerseyNo', 'playerKind']);
      const teamName = text(p.teamName, 'teamName', 1, 80);
      const name = text(p.name, 'name', 1, 80);
      const jerseyNo = String(p.jerseyNo ?? '').trim();
      if (!/^(?:0|00|[1-9][0-9]?)$/.test(jerseyNo))
        invalid(`第 ${i + 1} 行球员「${name}」球衣号码无效（须为 0、00 或 1–99）`);
      const pk =
        p.playerKind === undefined || p.playerKind === 'LOCAL'
          ? 'LOCAL'
          : p.playerKind === 'FOREIGN'
            ? 'FOREIGN'
            : invalid(`第 ${i + 1} 行球员「${name}」球员类型无效`);
      return { teamName, name, jerseyNo, playerKind: pk };
    });
  }

  private async evaluateProxyRosters(
    c: PoolClient,
    orgId: string,
    eventId: string,
    eventVersion: number,
    rows: ProxyPlayerInput[],
    rules: EventRulesetData,
  ) {
    const entries = (
      await c.query<{
        id: string;
        team_id: string;
        team_name: string;
        status: string;
        version: number;
      }>(
        "SELECT id,team_id,team_name,status,version FROM entries WHERE org_id=$1 AND event_id=$2 AND status NOT IN ('WITHDRAWN','REJECTED') ORDER BY team_name",
        [orgId, eventId],
      )
    ).rows;
    const entryByName = new Map(entries.map((e) => [e.team_name, e]));
    const grouped = new Map<string, ProxyPlayerInput[]>();
    const errors: { teamName: string; playerName?: string; code: string; message: string }[] = [];
    for (const row of rows) {
      if (!entryByName.has(row.teamName)) {
        errors.push({
          teamName: row.teamName,
          playerName: row.name,
          code: 'TEAM_NOT_IN_EVENT',
          message: `球队「${row.teamName}」未在本届已导入报名列表中，请先核对队名`,
        });
        continue;
      }
      const list = grouped.get(row.teamName) ?? [];
      list.push(row);
      grouped.set(row.teamName, list);
    }
    const teams: {
      entryId: string;
      teamId: string;
      teamName: string;
      status: string;
      playerCount: number;
      valid: boolean;
      issues: { playerName?: string; code: string; message: string }[];
      players: ProxyPlayerInput[];
    }[] = [];
    for (const [teamName, players] of grouped) {
      const entry = entryByName.get(teamName)!;
      const issues: { playerName?: string; code: string; message: string }[] = [];
      if (!['DRAFT', 'CHANGES_REQUESTED', 'SUBMITTED'].includes(entry.status)) {
        issues.push({
          code: 'ENTRY_NOT_EDITABLE',
          message: `球队「${teamName}」当前状态为 ${entry.status}，须先退回修改才能更新名单`,
        });
      }
      if (players.length < rules.minPlayers || players.length > rules.maxPlayers) {
        issues.push({
          code: 'PLAYER_COUNT_OUT_OF_RANGE',
          message: `球队「${teamName}」共 ${players.length} 人，不符合本届 ${rules.minPlayers}–${rules.maxPlayers} 人要求`,
        });
      }
      const seenNames = new Set<string>();
      const seenJersey = new Set<string>();
      for (const p of players) {
        if (seenNames.has(p.name)) {
          issues.push({
            playerName: p.name,
            code: 'DUPLICATE_PLAYER_NAME',
            message: `球队「${teamName}」存在同名球员「${p.name}」`,
          });
        }
        seenNames.add(p.name);
        const jKey = !rules.zeroAndDoubleZeroDistinct && p.jerseyNo === '00' ? '0' : p.jerseyNo;
        if (seenJersey.has(jKey)) {
          issues.push({
            playerName: p.name,
            code: 'DUPLICATE_JERSEY',
            message: `球队「${teamName}」球员「${p.name}」球衣号 ${p.jerseyNo} 重复`,
          });
        }
        seenJersey.add(jKey);
        if (rules.jerseyPolicy?.enabled) {
          const num = p.jerseyNo === '00' ? 0 : Number(p.jerseyNo);
          if (p.playerKind === 'FOREIGN') {
            if (num < rules.jerseyPolicy.foreignMin || num > rules.jerseyPolicy.foreignMax) {
              issues.push({
                playerName: p.name,
                code: 'JERSEY_RANGE_VIOLATION',
                message: `球队「${teamName}」外援「${p.name}」号码 ${p.jerseyNo} 不在 ${rules.jerseyPolicy.foreignMin}–${rules.jerseyPolicy.foreignMax} 区间内`,
              });
            }
          } else if (num < rules.jerseyPolicy.localMin || num > rules.jerseyPolicy.localMax) {
            issues.push({
              playerName: p.name,
              code: 'JERSEY_RANGE_VIOLATION',
              message: `球队「${teamName}」本土球员「${p.name}」号码 ${p.jerseyNo} 不在 ${rules.jerseyPolicy.localMin}–${rules.jerseyPolicy.localMax} 区间内`,
            });
          }
        }
      }
      for (const issue of issues) errors.push({ teamName, ...issue });
      teams.push({
        entryId: entry.id,
        teamId: entry.team_id,
        teamName,
        status: entry.status,
        playerCount: players.length,
        valid: issues.length === 0,
        issues,
        players,
      });
    }
    const hash = requestFingerprint({ eventId, eventVersion, rows });
    return { teams, errors, valid: errors.length === 0 && teams.length > 0, hash };
  }

  async previewRosters({ cookie, org, event }: Scope, raw: unknown) {
    const input = objectInput(raw, ['rows']);
    const rows = this.parseProxyPlayers(input.rows);
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, false);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      if (!['REGISTRATION_OPEN', 'REGISTRATION_CLOSED'].includes(e.status))
        throw new ApiError(409, 'INVALID_EVENT_STATE', '当前赛事阶段不能代录球员名单');
      if (await this.freeze(c, ctx.orgId, e.id))
        throw new ApiError(409, 'REGISTRATION_FROZEN', '参赛名单已冻结，不能批量覆盖');
      const rules = await this.loadEventRuleRow(c, ctx.orgId, e.id);
      if (!rules) throw new ApiError(422, 'RULES_REQUIRED', '请先配置并锁定报名规则');
      return this.evaluateProxyRosters(c, ctx.orgId, e.id, e.version, rows, rules);
    });
  }

  async commitRosters({ cookie, org, event }: Scope, raw: unknown) {
    const input = objectInput(raw, ['rows', 'expectedEventVersion', 'hash', 'submit']);
    const rows = this.parseProxyPlayers(input.rows);
    const version = expectedVersion(input.expectedEventVersion);
    const shouldSubmit = input.submit !== false;
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, true);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      if (!['REGISTRATION_OPEN', 'REGISTRATION_CLOSED'].includes(e.status))
        throw new ApiError(409, 'INVALID_EVENT_STATE', '当前赛事阶段不能代录球员名单');
      if (await this.freeze(c, ctx.orgId, e.id))
        throw new ApiError(409, 'REGISTRATION_FROZEN', '参赛名单已冻结，不能批量修改');
      if (e.version !== version)
        throw new ApiError(409, 'STALE_PREVIEW', '赛事状态已变化，请重新预览名单');
      const rules = await this.loadEventRuleRow(c, ctx.orgId, e.id);
      if (!rules) throw new ApiError(422, 'RULES_REQUIRED', '请先配置并锁定报名规则');
      const evaluated = await this.evaluateProxyRosters(c, ctx.orgId, e.id, e.version, rows, rules);
      if (input.hash !== undefined && input.hash !== evaluated.hash)
        throw new ApiError(409, 'STALE_PREVIEW', '导入表格已变化，请重新预览后再提交');
      if (!evaluated.valid)
        throw new ApiError(422, 'INVALID_ROSTER_IMPORT', '球员名单校验未通过，请先修正错误项', {
          errors: evaluated.errors,
        });
      await this.ensureFreshSession(c, ctx);
      let submittedCount = 0;
      for (const team of evaluated.teams) {
        await c.query('SELECT id FROM teams WHERE org_id=$1 AND id=$2 FOR UPDATE', [
          ctx.orgId,
          team.teamId,
        ]);
        const entryRow = (
          await c.query<{ id: string; status: string; version: number }>(
            'SELECT id,status,version FROM entries WHERE org_id=$1 AND id=$2 FOR UPDATE',
            [ctx.orgId, team.entryId],
          )
        ).rows[0];
        if (!entryRow) throw notFound();
        const existingMembers = (
          await c.query<{ id: string; name: string }>(
            "SELECT id,name FROM team_members WHERE org_id=$1 AND team_id=$2 AND status='ACTIVE'",
            [ctx.orgId, team.teamId],
          )
        ).rows;
        const membersByName = new Map<string, string[]>();
        for (const member of existingMembers) {
          const ids = membersByName.get(member.name) ?? [];
          ids.push(member.id);
          membersByName.set(member.name, ids);
        }
        const resolvedPlayers: {
          memberId: string;
          name: string;
          jerseyNo: string;
          playerKind: PlayerJerseyKind;
        }[] = [];
        for (const p of team.players) {
          const matches = membersByName.get(p.name) ?? [];
          if (matches.length > 1)
            throw new ApiError(
              422,
              'AMBIGUOUS_TEAM_MEMBER',
              `球队「${team.teamName}」存在多名同名队员「${p.name}」，请先在球队资料中区分后再导入`,
            );
          let memberId = matches[0];
          if (!memberId) {
            memberId = randomUUID();
            await c.query(
              "INSERT INTO team_members(id,org_id,team_id,name,status) VALUES($1,$2,$3,$4,'ACTIVE')",
              [memberId, ctx.orgId, team.teamId, p.name],
            );
            membersByName.set(p.name, [memberId]);
          }
          resolvedPlayers.push({
            memberId,
            name: p.name,
            jerseyNo: p.jerseyNo,
            playerKind: p.playerKind,
          });
        }
        const revisionId = randomUUID();
        const nextRev = (
          await c.query<{ v: number }>(
            'SELECT COALESCE(max(version),0)+1 AS v FROM entry_roster_revisions WHERE org_id=$1 AND entry_id=$2',
            [ctx.orgId, team.entryId],
          )
        ).rows[0]!.v;
        await c.query(
          'INSERT INTO entry_roster_revisions(id,org_id,event_id,team_id,entry_id,version,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [revisionId, ctx.orgId, e.id, team.teamId, team.entryId, nextRev, ctx.user.id],
        );
        for (const rp of resolvedPlayers) {
          await c.query(
            'INSERT INTO entry_roster_players(org_id,revision_id,entry_id,team_id,member_id,name,jersey_no,player_kind) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
            [
              ctx.orgId,
              revisionId,
              team.entryId,
              team.teamId,
              rp.memberId,
              rp.name,
              rp.jerseyNo,
              rp.playerKind,
            ],
          );
        }
        const transitionSubmit =
          shouldSubmit && ['DRAFT', 'CHANGES_REQUESTED'].includes(entryRow.status);
        const replacementSubmitted = entryRow.status === 'SUBMITTED';
        await c.query(
          `UPDATE entries SET roster_revision_id=$3,
           status=CASE WHEN $4::boolean THEN 'SUBMITTED' ELSE status END,
           last_submitted_by=CASE WHEN $4::boolean OR $6::boolean THEN $5::uuid ELSE last_submitted_by END,
           version=version+1,updated_at=clock_timestamp()
           WHERE org_id=$1 AND id=$2`,
          [
            ctx.orgId,
            team.entryId,
            revisionId,
            transitionSubmit,
            ctx.user.id,
            replacementSubmitted,
          ],
        );
        if (transitionSubmit) {
          submittedCount++;
          await c.query(
            "INSERT INTO entry_review_history(id,org_id,event_id,entry_id,actor_id,command,reason,roster_revision_id) VALUES($1,$2,$3,$4,$5,'SUBMIT',$6,$7)",
            [
              randomUUID(),
              ctx.orgId,
              e.id,
              team.entryId,
              ctx.user.id,
              '主办方按权限代录并提交参赛名单',
              revisionId,
            ],
          );
        }
      }
      await c.query(
        'UPDATE events SET version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND id=$2',
        [ctx.orgId, e.id],
      );
      await this.audit(
        c,
        ctx.user.id,
        ctx.orgId,
        'ORGANIZER_PROXY_ROSTERS_COMMITTED',
        'event',
        e.id,
        {
          teamCount: evaluated.teams.length,
          playerCount: rows.length,
          submittedCount,
        },
      );
      return {
        eventVersion: e.version + 1,
        teamCount: evaluated.teams.length,
        playerCount: rows.length,
        submittedCount,
      };
    });
  }

  async updateProxyEntryRoster({ cookie, org, event }: Scope, entryId: string, raw: unknown) {
    const input = objectInput(raw, ['expectedEntryVersion', 'players', 'submit']);
    const expectedEntryVersion = expectedVersion(input.expectedEntryVersion);
    if (!Array.isArray(input.players) || input.players.length < 1 || input.players.length > 60)
      invalid('单队名单需为 1–60 名球员');
    const parsedPlayers = input.players.map((item, i) => {
      const p = objectInput(item, ['name', 'jerseyNo', 'playerKind']);
      const name = text(p.name, 'name', 1, 80);
      const jerseyNo = String(p.jerseyNo ?? '').trim();
      if (!/^(?:0|00|[1-9][0-9]?)$/.test(jerseyNo)) invalid(`第 ${i + 1} 名球员球衣号码无效`);
      const playerKind: PlayerJerseyKind =
        p.playerKind === undefined || p.playerKind === 'LOCAL'
          ? 'LOCAL'
          : p.playerKind === 'FOREIGN'
            ? 'FOREIGN'
            : invalid('球员类型无效');
      return { name, jerseyNo, playerKind };
    });
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, true);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      if (!['REGISTRATION_OPEN', 'REGISTRATION_CLOSED'].includes(e.status))
        throw new ApiError(409, 'INVALID_EVENT_STATE', '当前赛事阶段不能修改名单');
      if (await this.freeze(c, ctx.orgId, e.id))
        throw new ApiError(409, 'REGISTRATION_FROZEN', '参赛名单已冻结，不能修改');
      const rules = await this.loadEventRuleRow(c, ctx.orgId, e.id);
      if (!rules) throw new ApiError(422, 'RULES_REQUIRED', '请先配置并锁定报名规则');
      if (parsedPlayers.length < rules.minPlayers || parsedPlayers.length > rules.maxPlayers)
        invalid(`人数须在 ${rules.minPlayers}–${rules.maxPlayers} 人之间`);
      assertJerseyNumbers(parsedPlayers, rules.zeroAndDoubleZeroDistinct, rules.jerseyPolicy);
      const entryRow = (
        await c.query<{
          id: string;
          team_id: string;
          team_name: string;
          status: string;
          version: number;
        }>(
          'SELECT id,team_id,team_name,status,version FROM entries WHERE org_id=$1 AND event_id=$2 AND id=$3 FOR UPDATE',
          [ctx.orgId, e.id, resourceId(entryId)],
        )
      ).rows[0];
      if (!entryRow) throw notFound();
      if (entryRow.version !== expectedEntryVersion)
        throw new ApiError(409, 'VERSION_CONFLICT', '球队报名已被更新，请刷新');
      if (!['DRAFT', 'CHANGES_REQUESTED', 'SUBMITTED'].includes(entryRow.status))
        throw new ApiError(409, 'INVALID_ENTRY_STATE', '已通过或已终结的报名须先退回再改名单');
      await this.ensureFreshSession(c, ctx);
      const existingMembers = (
        await c.query<{ id: string; name: string }>(
          "SELECT id,name FROM team_members WHERE org_id=$1 AND team_id=$2 AND status='ACTIVE'",
          [ctx.orgId, entryRow.team_id],
        )
      ).rows;
      const membersByName = new Map<string, string[]>();
      for (const member of existingMembers) {
        const ids = membersByName.get(member.name) ?? [];
        ids.push(member.id);
        membersByName.set(member.name, ids);
      }
      const revisionId = randomUUID();
      const nextRev = (
        await c.query<{ v: number }>(
          'SELECT COALESCE(max(version),0)+1 AS v FROM entry_roster_revisions WHERE org_id=$1 AND entry_id=$2',
          [ctx.orgId, entryRow.id],
        )
      ).rows[0]!.v;
      await c.query(
        'INSERT INTO entry_roster_revisions(id,org_id,event_id,team_id,entry_id,version,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [revisionId, ctx.orgId, e.id, entryRow.team_id, entryRow.id, nextRev, ctx.user.id],
      );
      for (const p of parsedPlayers) {
        const matches = membersByName.get(p.name) ?? [];
        if (matches.length > 1)
          throw new ApiError(
            422,
            'AMBIGUOUS_TEAM_MEMBER',
            `球队「${entryRow.team_name}」存在多名同名队员「${p.name}」，请先在球队资料中区分后再保存`,
          );
        let memberId = matches[0];
        if (!memberId) {
          memberId = randomUUID();
          await c.query(
            "INSERT INTO team_members(id,org_id,team_id,name,status) VALUES($1,$2,$3,$4,'ACTIVE')",
            [memberId, ctx.orgId, entryRow.team_id, p.name],
          );
          membersByName.set(p.name, [memberId]);
        }
        await c.query(
          'INSERT INTO entry_roster_players(org_id,revision_id,entry_id,team_id,member_id,name,jersey_no,player_kind) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            ctx.orgId,
            revisionId,
            entryRow.id,
            entryRow.team_id,
            memberId,
            p.name,
            p.jerseyNo,
            p.playerKind,
          ],
        );
      }
      const doSubmit =
        input.submit === true && ['DRAFT', 'CHANGES_REQUESTED'].includes(entryRow.status);
      const replacementSubmitted = entryRow.status === 'SUBMITTED';
      await c.query(
        `UPDATE entries SET roster_revision_id=$3,
         status=CASE WHEN $4::boolean THEN 'SUBMITTED' ELSE status END,
         last_submitted_by=CASE WHEN $4::boolean OR $6::boolean THEN $5::uuid ELSE last_submitted_by END,
         version=version+1,updated_at=clock_timestamp()
         WHERE org_id=$1 AND id=$2`,
        [ctx.orgId, entryRow.id, revisionId, doSubmit, ctx.user.id, replacementSubmitted],
      );
      if (doSubmit) {
        await c.query(
          "INSERT INTO entry_review_history(id,org_id,event_id,entry_id,actor_id,command,reason,roster_revision_id) VALUES($1,$2,$3,$4,$5,'SUBMIT',$6,$7)",
          [
            randomUUID(),
            ctx.orgId,
            e.id,
            entryRow.id,
            ctx.user.id,
            '主办方代录修正并提交名单',
            revisionId,
          ],
        );
      }
      await this.audit(
        c,
        ctx.user.id,
        ctx.orgId,
        'ORGANIZER_PROXY_ENTRY_ROSTER_UPDATED',
        'entry',
        entryRow.id,
        {
          rosterRevisionId: revisionId,
          playerCount: parsedPlayers.length,
          submitted: doSubmit,
        },
      );
      return {
        entryId: entryRow.id,
        entryVersion: entryRow.version + 1,
        status: doSubmit ? 'SUBMITTED' : entryRow.status,
        rosterRevisionId: revisionId,
        playerCount: parsedPlayers.length,
      };
    });
  }

  async batchReviewEntries({ cookie, org, event }: Scope, raw: unknown) {
    const input = objectInput(raw, ['action', 'entryIds', 'reason', 'allowOrganizerProxyReview']);
    const action = input.action;
    if (action !== 'APPROVE' && action !== 'REQUEST_CHANGES')
      invalid('批量审核操作仅支持 APPROVE 或 REQUEST_CHANGES');
    const reason =
      action === 'REQUEST_CHANGES' || input.reason !== undefined
        ? text(input.reason, 'reason', 4, 500)
        : '主办方核验名单合格，批量审核通过';
    const allowProxy = input.allowOrganizerProxyReview === true;
    const requestedIds =
      input.entryIds === undefined
        ? null
        : Array.isArray(input.entryIds) && input.entryIds.length > 0 && input.entryIds.length <= 64
          ? input.entryIds.map((id) => resourceId(typeof id === 'string' ? id : ''))
          : invalid('请提供 1–64 个有效报名编号');
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, true);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      if (!['REGISTRATION_OPEN', 'REGISTRATION_CLOSED'].includes(e.status))
        throw new ApiError(409, 'INVALID_EVENT_STATE', '当前赛事阶段不允许审核报名');
      if (await this.freeze(c, ctx.orgId, e.id))
        throw new ApiError(409, 'REGISTRATION_FROZEN', '参赛名单已冻结，不能审核');
      const rules = await this.loadEventRuleRow(c, ctx.orgId, e.id);
      if (!rules) throw new ApiError(422, 'RULES_REQUIRED', '缺少锁定报名规则');
      const entries = (
        await c.query<{
          id: string;
          team_id: string;
          team_name: string;
          status: string;
          version: number;
          roster_revision_id: string | null;
          last_submitted_by: string | null;
        }>(
          `SELECT id,team_id,team_name,status,version,roster_revision_id,last_submitted_by
           FROM entries WHERE org_id=$1 AND event_id=$2
           AND ($3::uuid[] IS NULL OR id=ANY($3::uuid[]))
           ORDER BY team_name FOR UPDATE`,
          [ctx.orgId, e.id, requestedIds],
        )
      ).rows;
      const keyId = this.options.participantDataKey
        ? participantKeyId(participantKey(this.options.participantDataKey))
        : null;
      await this.ensureFreshSession(c, ctx);
      const processed: { entryId: string; teamName: string; status: string }[] = [];
      const skipped: { entryId: string; teamName: string; reasons: string[] }[] = [];

      for (const entry of entries) {
        const reasons: string[] = [];
        const isLeader = (
          await c.query(
            "SELECT 1 FROM team_access_grants WHERE org_id=$1 AND team_id=$2 AND user_id=$3 AND status='ACTIVE' LIMIT 1",
            [ctx.orgId, entry.team_id, ctx.user.id],
          )
        ).rowCount;
        if (isLeader) {
          reasons.push('领队不能审核本队报名');
        }
        if (entry.last_submitted_by === ctx.user.id) {
          const hasExternalLeader = (
            await c.query(
              "SELECT 1 FROM team_access_grants WHERE org_id=$1 AND team_id=$2 AND status='ACTIVE' LIMIT 1",
              [ctx.orgId, entry.team_id],
            )
          ).rowCount;
          if (!allowProxy || hasExternalLeader) {
            reasons.push('由本人提交且存在独立领队的报名须由其他审核人独立审核');
          }
        }
        if (action === 'APPROVE') {
          if (entry.status !== 'SUBMITTED')
            reasons.push(`当前状态为 ${entry.status}，非待审核状态`);
          if (!entry.roster_revision_id) {
            reasons.push('尚未录入球员名单');
          } else {
            const players = (
              await c.query<{ name: string; jerseyNo: string; playerKind: PlayerJerseyKind }>(
                'SELECT name,jersey_no AS "jerseyNo",player_kind AS "playerKind" FROM entry_roster_players WHERE org_id=$1 AND entry_id=$2 AND revision_id=$3',
                [ctx.orgId, entry.id, entry.roster_revision_id],
              )
            ).rows;
            if (players.length < rules.minPlayers || players.length > rules.maxPlayers) {
              reasons.push(
                `球员人数为 ${players.length} 人，不符合 ${rules.minPlayers}–${rules.maxPlayers} 人规则`,
              );
            }
            try {
              assertJerseyNumbers(players, rules.zeroAndDoubleZeroDistinct, rules.jerseyPolicy);
            } catch (err) {
              reasons.push(err instanceof Error ? err.message : '球衣号码不符合本届规则');
            }
            if (rules.requireParticipantMaterials) {
              const eligibility = await readEntryParticipantEligibility(
                c,
                {
                  orgId: ctx.orgId,
                  eventId: e.id,
                  entryId: entry.id,
                  rosterRevisionId: entry.roster_revision_id,
                  rulesetId: rules.id,
                  startDate: e.start_date,
                  endDate: e.end_date,
                  requireParticipantMaterials: true,
                  requireInsurance: rules.requireInsurance,
                  keyId,
                  participantDataKey: this.options.participantDataKey,
                },
                this.materialGuards,
              );
              if (!eligibility.ready) {
                reasons.push('本人资料、照片或保险审核未全部通过');
              }
            }
          }
        } else if (!['SUBMITTED', 'APPROVED'].includes(entry.status)) {
          reasons.push(`当前状态为 ${entry.status}，不能退回补齐`);
        }

        if (action === 'APPROVE') {
          try {
            await this.trade?.assertSourceFinancialGate(c, 'ENTRY_FEE', entry.id);
            await this.trade?.assertSourceFinancialGate(c, 'ENTRY_DEPOSIT', entry.id);
          } catch (err) {
            reasons.push(
              err instanceof Error ? err.message : '报名费或保证金尚未确认，不能审核通过',
            );
          }
        }
        if (reasons.length) {
          skipped.push({ entryId: entry.id, teamName: entry.team_name, reasons });
          continue;
        }
        const nextStatus = action === 'APPROVE' ? 'APPROVED' : 'CHANGES_REQUESTED';
        await c.query(
          'UPDATE entries SET status=$3,latest_review_reason=$4,version=version+1,updated_at=clock_timestamp() WHERE org_id=$1 AND id=$2',
          [ctx.orgId, entry.id, nextStatus, reason],
        );
        await c.query(
          'INSERT INTO entry_review_history(id,org_id,event_id,entry_id,actor_id,command,reason,roster_revision_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            randomUUID(),
            ctx.orgId,
            e.id,
            entry.id,
            ctx.user.id,
            action,
            reason,
            entry.roster_revision_id,
          ],
        );
        processed.push({ entryId: entry.id, teamName: entry.team_name, status: nextStatus });
      }

      if (processed.length) {
        await this.audit(c, ctx.user.id, ctx.orgId, 'ORGANIZER_BATCH_REVIEWED', 'event', e.id, {
          action,
          allowOrganizerProxyReview: allowProxy,
          reason,
          processedCount: processed.length,
          skippedCount: skipped.length,
        });
      }
      return { action, processed, skipped };
    });
  }

  async freezeReadiness({ cookie, org, event }: Scope) {
    return this.transaction(async (c) => {
      const ctx = await this.context(c, cookie, org);
      const access = await this.event(c, ctx, event, false);
      if (!access.canManage) throw forbidden();
      const e = access.row;
      const rules = await this.loadEventRuleRow(c, ctx.orgId, e.id);
      const settings = (
        await c.query<{ team_count: number | null; advancement_mode: GroupAdvancementMode }>(
          'SELECT team_count,advancement_mode FROM organizer_settings WHERE org_id=$1 AND event_id=$2',
          [ctx.orgId, e.id],
        )
      ).rows[0];
      const frozen = await this.freeze(c, ctx.orgId, e.id);
      const entries = (
        await c.query<{
          id: string;
          team_id: string;
          team_name: string;
          status: string;
          version: number;
          roster_revision_id: string | null;
          group_key: string | null;
        }>(
          `SELECT n.id,n.team_id,n.team_name,n.status,n.version,n.roster_revision_id,o.group_key
           FROM entries n LEFT JOIN organizer_entries o ON (n.org_id,n.event_id,n.id)=(o.org_id,o.event_id,o.entry_id)
           WHERE n.org_id=$1 AND n.event_id=$2 AND n.status NOT IN ('WITHDRAWN','REJECTED')
           ORDER BY o.group_key NULLS LAST, n.team_name`,
          [ctx.orgId, e.id],
        )
      ).rows;
      const keyId = this.options.participantDataKey
        ? participantKeyId(participantKey(this.options.participantDataKey))
        : null;
      const teams = [];
      let approvedCount = 0;
      let submittedCount = 0;
      let draftCount = 0;
      let changesRequestedCount = 0;
      for (const entry of entries) {
        if (entry.status === 'APPROVED') approvedCount++;
        else if (entry.status === 'SUBMITTED') submittedCount++;
        else if (entry.status === 'DRAFT') draftCount++;
        else if (entry.status === 'CHANGES_REQUESTED') changesRequestedCount++;

        const issues: { code: string; message: string; playerName?: string }[] = [];
        if (entry.status !== 'APPROVED') {
          issues.push({
            code: 'NOT_APPROVED',
            message: `当前状态为 ${entry.status}，尚未审核通过`,
          });
        }
        if (e.format === 'GROUP_KNOCKOUT' && !entry.group_key) {
          issues.push({ code: 'MISSING_GROUP', message: '尚未标明分组（A–H组）' });
        }
        let playerCount = 0;
        if (!entry.roster_revision_id) {
          issues.push({ code: 'MISSING_ROSTER', message: '尚未录入正式球员名单' });
        } else if (rules) {
          const players = (
            await c.query<{ name: string; jerseyNo: string; playerKind: PlayerJerseyKind }>(
              'SELECT name,jersey_no AS "jerseyNo",player_kind AS "playerKind" FROM entry_roster_players WHERE org_id=$1 AND entry_id=$2 AND revision_id=$3',
              [ctx.orgId, entry.id, entry.roster_revision_id],
            )
          ).rows;
          playerCount = players.length;
          if (playerCount < rules.minPlayers || playerCount > rules.maxPlayers) {
            issues.push({
              code: 'PLAYER_COUNT_OUT_OF_RANGE',
              message: `已录 ${playerCount} 人，不符合 ${rules.minPlayers}–${rules.maxPlayers} 人要求`,
            });
          }
          try {
            assertJerseyNumbers(players, rules.zeroAndDoubleZeroDistinct, rules.jerseyPolicy);
          } catch (err) {
            issues.push({
              code: 'JERSEY_RULE_VIOLATION',
              message: err instanceof Error ? err.message : '球衣号码不符合本届规则',
            });
          }
          if (rules.requireParticipantMaterials) {
            const eligibility = await readEntryParticipantEligibility(c, {
              orgId: ctx.orgId,
              eventId: e.id,
              entryId: entry.id,
              rosterRevisionId: entry.roster_revision_id,
              rulesetId: rules.id,
              startDate: e.start_date,
              endDate: e.end_date,
              requireParticipantMaterials: true,
              requireInsurance: rules.requireInsurance,
              keyId,
              participantDataKey: this.options.participantDataKey,
            });
            if (!eligibility.ready) {
              issues.push({
                code: 'PARTICIPANT_MATERIALS_INCOMPLETE',
                message: '本人资料、照片或保险审核尚未全部通过',
              });
            }
          }
        }
        teams.push({
          entryId: entry.id,
          teamId: entry.team_id,
          teamName: entry.team_name,
          group: entry.group_key ?? '',
          status: entry.status,
          version: entry.version,
          playerCount,
          ready: issues.length === 0,
          issues,
        });
      }
      const blockers: string[] = [];
      if (e.status !== 'REGISTRATION_CLOSED' && !frozen) {
        blockers.push('需先关闭报名（CLOSE_REGISTRATION）后才能冻结名单');
      }
      if (submittedCount > 0) blockers.push(`仍有 ${submittedCount} 支球队待审核`);
      if (changesRequestedCount > 0)
        blockers.push(`仍有 ${changesRequestedCount} 支球队已退回待补齐`);
      if (draftCount > 0) blockers.push(`仍有 ${draftCount} 支球队停留在草稿未提交`);
      const expectedTeamCount = settings?.team_count ?? null;
      if (expectedTeamCount && approvedCount !== expectedTeamCount) {
        blockers.push(`计划 ${expectedTeamCount} 支参赛球队，当前已通过 ${approvedCount} 支`);
      }
      if (approvedCount < 2) blockers.push('至少需要 2 支审核通过的球队');
      const problemTeams = teams.filter((t) => !t.ready);
      if (problemTeams.length) {
        blockers.push(`${problemTeams.length} 支球队资料或审核未就绪`);
      }
      return {
        event: this.dtoEvent(access),
        frozen: !!frozen,
        expectedTeamCount,
        totalEntries: entries.length,
        approvedCount,
        submittedCount,
        draftCount,
        changesRequestedCount,
        rules,
        readyToFreeze: !frozen && e.status === 'REGISTRATION_CLOSED' && blockers.length === 0,
        blockers,
        teams,
      };
    });
  }
}
