import type { PoolClient } from 'pg';
import { StandingsService } from './standings-service.js';
import { confirmedResult, type ResultRow } from './standings-domain.js';
import { administrativeResult } from './match-exception-domain.js';
import { EARLY_PUBLIC_SQL } from './early-public.js';
import type { ScheduleNotice } from './schedule-notice.js';
import { invalid, objectInput } from './validation.js';
import { ApiError, forbidden, notFound } from './errors.js';
import { opening, recap, type SoloMatch } from './solo-live-copy.js';
import { SoloMedia, type SoloKey } from './solo-live-media.js';

type Scope = { cookie: string | undefined; org: string; event: string };
type Game = { info: SoloMatch; match?: ResultRow };
const stale = () => new ApiError(409, 'SOLO_STALE', '比赛或直播设置已更新，请刷新后再操作');
function checkedScore(v: unknown) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 999)
    invalid('请输入 0–999 的整数比分');
  return v;
}
function commands(value: unknown) {
  const { action } = objectInput(value, [
    'action',
    'expectedVersion',
    'mode',
    'homeScore',
    'awayScore',
    'checked',
    'reviewed',
  ]);
  if (
    action !== 'OPENING' &&
    action !== 'SAVE' &&
    action !== 'REPORT' &&
    action !== 'PUBLISH' &&
    action !== 'WITHDRAW'
  )
    invalid('操作无效');
  const fields =
    action === 'SAVE'
      ? ['mode']
      : action === 'REPORT'
        ? ['homeScore', 'awayScore', 'checked']
        : action === 'PUBLISH'
          ? ['reviewed']
          : [];
  const b = objectInput(value, ['action', 'expectedVersion', ...fields]);
  if (!Number.isSafeInteger(b.expectedVersion) || Number(b.expectedVersion) < 0)
    invalid('版本无效');
  if (action === 'SAVE' && b.mode !== 'SYNC' && b.mode !== 'MANUAL') invalid('请选择比分来源');
  if (action === 'PUBLISH' && b.reviewed !== true) invalid('请先核对并审核战报');
  if (action === 'REPORT' && b.checked !== true) invalid('请先核对最终比分');
  return {
    action,
    version: Number(b.expectedVersion),
    mode: b.mode,
    scores:
      action === 'REPORT' ? { h: checkedScore(b.homeScore), a: checkedScore(b.awayScore) } : null,
  };
}
type Command = ReturnType<typeof commands>;

export class SoloLiveService extends StandingsService {
  private readonly media = new SoloMedia(this.pool);
  startWorker() {
    this.media.start();
  }
  onModuleDestroy() {
    return this.media.stop();
  }
  private async games(c: PoolClient, scope: Scope, write: boolean, matchKey?: string) {
    const ctx = await this.context(c, scope.cookie, scope.org);
    const { manager, event } = await this.event(c, ctx, scope.event, write);
    if (!manager) throw forbidden();
    const now = await this.now(c, ctx);
    const base = { eventId: event.id, eventName: event.name };
    if (
      matchKey &&
      !/^(?:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|[A-Za-z0-9_-]{43})$/.test(matchKey)
    )
      throw notFound();
    const matches =
      matchKey?.length === 43
        ? []
        : await this.matches(c, ctx.orgId, event.id, null, matchKey ?? null);
    const games: Game[] = [];
    if (matches.length) {
      for (const m of matches) {
        if (['POSTPONED', 'CANCELLED'].includes(m.status) || administrativeResult(m)) continue;
        games.push({
          match: m,
          info: {
            ...base,
            matchId: m.id,
            home: m.home_team_name,
            away: m.away_team_name,
            startsAt: new Date(m.starts_at).toISOString(),
            courtName: m.court_name,
            stage: '第 ' + m.round_no + ' 轮',
            notice: false,
          },
        });
      }
    } else {
      const q = await c.query<{ notice: ScheduleNotice }>(
        `SELECT os.schedule_notice AS notice FROM organizer_settings os JOIN events e ON e.org_id=os.org_id AND e.id=os.event_id WHERE e.org_id=$1 AND e.id=$2 AND ${EARLY_PUBLIC_SQL}`,
        [ctx.orgId, event.id],
      );
      for (const row of q.rows[0]?.notice.rows ?? [])
        games.push({
          info: {
            ...base,
            matchId: row.publicMatchId,
            home: row.home,
            away: row.away,
            startsAt: new Date(row.date + 'T' + row.time + ':00+08:00').toISOString(),
            courtName: row.court,
            stage: row.group + '组 · 小组赛',
            notice: true,
          },
        });
    }
    return { ctx, games, now };
  }
  async list(scope: Scope) {
    return this.transaction(async (c) =>
      (await this.games(c, scope, false)).games.map((g) => g.info),
    );
  }
  private async load(c: PoolClient, scope: Scope, id: string, write = false, cmd?: Command) {
    const { ctx, games, now } = await this.games(c, scope, write, id);
    const game = games.find((g) => g.info.matchId === id);
    if (!game) throw notFound();
    const { info, match: m } = game;
    const key: SoloKey = [ctx.orgId, info.eventId, id];
    if (write)
      await c.query(
        'INSERT INTO solo_live_sessions(org_id,event_id,match_key) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        key,
      );
    const row = (
      await c.query(
        'SELECT * FROM solo_live_sessions WHERE org_id=$1 AND event_id=$2 AND match_key=$3' +
          (write ? ' FOR UPDATE' : ''),
        key,
      )
    ).rows[0];
    const state = m?.state;
    const canManual = !m || (!state && ['SCHEDULED', 'READY'].includes(m.status));
    const mode = canManual ? (row?.mode ?? null) : 'SYNC';
    const report =
      mode === 'MANUAL' && row?.report ? { ...row.report, published: !!row.published_at } : null;
    const data = {
      ...info,
      version: Number(row?.version ?? 0),
      mode,
      score: state
        ? { home: state.home_score, away: state.away_score }
        : report
          ? { home: report.homeScore, away: report.awayScore }
          : null,
      period: state?.period ?? null,
      syncAvailable: !!state,
      canManual,
      canReport: !!m && !!confirmedResult(m),
      opening: String(row?.opening ?? ''),
      openingMethod: row?.opening_method ?? null,
      report,
      video: row?.video ?? null,
    };
    if (cmd) {
      if (cmd.version !== data.version) throw stale();
      if (
        cmd.action === 'SAVE' &&
        ((cmd.mode === 'SYNC' && info.notice) ||
          (cmd.mode === 'MANUAL' && !canManual) ||
          (cmd.mode !== 'MANUAL' && report?.published))
      )
        throw stale();
      if (cmd.scores || cmd.action === 'PUBLISH') {
        if (!canManual || mode !== 'MANUAL' || report?.published) throw stale();
        if (Date.parse(now) < Date.parse(info.startsAt)) invalid('开赛前不能补录赛果');
        if (cmd.action === 'PUBLISH' && !report) throw stale();
      }
      if (cmd.action === 'WITHDRAW' && !row?.published_at) throw stale();
    }
    return { data, key, actor: ctx.user.id };
  }
  read(scope: Scope, id: string) {
    return this.transaction(async (c) => (await this.load(c, scope, id)).data);
  }
  async change(scope: Scope, id: string, body: unknown) {
    const cmd = commands(body);
    const { action, scores } = cmd;
    // No model/network waits while holding a match, session or event lock.
    const before = await this.transaction((c) => this.load(c, scope, id, false, cmd));
    if (action === 'OPENING' || scores) await this.rateLimit('solo:' + before.actor, 12, 60);
    const script = action === 'OPENING' ? await opening(before.data, before.data.opening) : null;
    const draft = scores ? await recap(before.data, scores.h, scores.a) : null;
    await this.transaction(async (c) => {
      const { data, key, actor } = await this.load(c, scope, id, true, cmd);
      if (
        actor !== before.actor ||
        data.home !== before.data.home ||
        data.away !== before.data.away ||
        data.startsAt !== before.data.startsAt ||
        data.eventName !== before.data.eventName ||
        data.courtName !== before.data.courtName
      )
        throw stale();
      const update = await c.query(
        `UPDATE solo_live_sessions SET version=version+1,updated_at=now(),
   mode=coalesce($5,mode),opening=coalesce($6,opening),opening_method=coalesce($7,opening_method),
   report=CASE WHEN $5='SYNC' THEN NULL ELSE coalesce($8::jsonb,report) END,
   published_at=CASE WHEN $9='PUBLISH' THEN now() WHEN $9='WITHDRAW' OR $5='SYNC' THEN NULL ELSE published_at END,
   reviewed_by=CASE WHEN $9='PUBLISH' THEN $10::uuid WHEN $9='WITHDRAW' OR $5='SYNC' THEN NULL ELSE reviewed_by END
   WHERE org_id=$1 AND event_id=$2 AND match_key=$3 AND version=$4`,
        [...key, cmd.version, cmd.mode, script?.text, script?.method, draft, action, actor],
      );
      if (!update.rowCount) throw stale();
      await this.audit(c, actor, key[0], 'SOLO_LIVE_' + action, 'event', key[1], {
        matchKey: id,
        version: cmd.version + 1,
      });
    });
    return this.read(scope, id);
  }
  async upload(scope: Scope, id: string, body: unknown) {
    const result = await this.transaction(async (c) => {
      const { key, data, actor } = await this.load(c, scope, id, true);
      const update = await this.media.apply(c, key, data.video, body);
      if (update.audit)
        await this.audit(c, actor, key[0], 'SOLO_VIDEO_' + update.audit, 'event', key[1], {
          matchKey: id,
        });
      return update;
    });
    result.after?.();
    return result.video;
  }
  async download(scope: Scope, id: string, vid: string) {
    const { data } = await this.transaction((c) => this.load(c, scope, id));
    if (!data.video || data.video.id !== vid || data.video.status !== 'READY') throw notFound();
    return this.media.open(vid);
  }
}
