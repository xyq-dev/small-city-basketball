import type { Pool, PoolClient } from 'pg';
import { StandingsService } from './standings-service.js';
import { confirmedResult } from './standings-domain.js';
import { administrativeResult } from './match-exception-domain.js';
import { ApiError, forbidden, notFound } from './errors.js';
import { invalid, objectInput, resourceId, text } from './validation.js';
import { expectedVersion } from './registration-validation.js';
import { organizerAI } from './organizer-ai.js';
import { renderPoster, POSTER_RENDERER_VERSION } from './poster-domain.js';

type Period = { period: number; home: number; away: number };
type Facts = {
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  periods: Period[];
  courtName: string;
  startsAt: string;
  eventName: string;
  roundNo: number;
  regulation: number;
};
type Scope = { cookie: string | undefined; org: string; event: string };
type Ids = [string, string, string, string];
function facts(m: Record<string, any>, eventName: string): Facts {
  const cf = m.confirmation;
  return {
    home: m.home_team_name,
    away: m.away_team_name,
    homeScore: cf.home_score,
    awayScore: cf.away_score,
    periods: cf.period_stats.map((p: any) => ({
      period: p.period,
      home: p.home.score,
      away: p.away.score,
    })),
    courtName: m.court_name,
    startsAt: new Date(m.starts_at).toISOString(),
    eventName,
    roundNo: m.round_no,
    regulation: m.scoring_rules.regulation_periods,
  };
}
const periodName = (p: number, n: number) => (p > n ? '加时' + (p - n) : '第' + p + '节');
// Model chooses the narrative and emphasis. All published score literals are composed locally.
export async function writeReport(f: Facts) {
  const { periods, home, away, homeScore: h, awayScore: a } = f;
  const lead = h - a,
    winner = lead > 0 ? home : away,
    loser = lead > 0 ? away : home;
  const end = periods[periods.length - 1]!;
  const before = lead - (end.home - end.away);
  const close = lead !== 0 && lead * before <= 0;
  const decisive = periodName(end.period, f.regulation);
  const result = lead
    ? winner + '以 ' + Math.max(h, a) + ' 比 ' + Math.min(h, a) + ' 战胜' + loser + '。'
    : home + '与' + away + '以 ' + h + ' 比 ' + a + ' 战平。';
  const titles = lead
    ? [
        winner + '以 ' + Math.abs(lead) + ' 分优势取胜',
        winner + ' ' + Math.max(h, a) + ' 比 ' + Math.min(h, a) + ' 击败' + loser,
      ]
    : [home + '与' + away + '握手言和'];
  if (close)
    titles.push(
      winner +
        (end.period > f.regulation ? '加时' : '末节') +
        (before === 0 ? '发力' : '逆转') +
        '，' +
        Math.abs(lead) +
        ' 分取胜',
    );
  const detail = periods.map(
    (p) =>
      periodName(p.period, f.regulation) +
      '，' +
      home +
      '单节拿下 ' +
      p.home +
      ' 分，' +
      away +
      '得到 ' +
      p.away +
      ' 分。',
  );
  const finish =
    end.period > 1
      ? before === 0
        ? '双方在' + decisive + '开始前战成 ' + (h - end.home) + ' 平。'
        : decisive + '开始前，' + (before > 0 ? home : away) + '领先 ' + Math.abs(before) + ' 分。'
      : '';
  const pick = await organizerAI(
    '根据匿名的各节比分，选择战报标题 0 分差、1 比分、2 最后一节打破平局或反超，返回 titleIndex 和最值得描写的节次 highlight（从1开始）。只能选可用的标题编号。',
    { periods, titleCount: titles.length, regulation: f.regulation },
    3500,
  );
  const ai =
    typeof pick?.titleIndex === 'number' &&
    !!titles[pick.titleIndex] &&
    typeof pick.highlight === 'number' &&
    !!detail[pick.highlight - 1];
  const i = ai ? Number(pick!.highlight) - 1 : periods.length - 1;
  const body =
    (i === periods.length - 1 ? finish + detail[i] : detail[i] + finish) + '全场结束，' + result;
  return {
    title: titles[ai ? Number(pick!.titleIndex) : close ? 2 : 0]!.slice(0, 200),
    body,
    method: ai ? 'AI' : 'RULES',
  };
}
async function insertDraft(pool: Pool, key: Ids, f: Facts) {
  const [copy, png] = await Promise.all([
    writeReport(f),
    renderPoster({
      rendererVersion: POSTER_RENDERER_VERSION,
      kind: 'RESULT',
      eventName: f.eventName,
      dateLabel:
        new Date(Date.parse(f.startsAt) + 28800000).toISOString().slice(0, 16).replace('T', ' ') +
        ' · 北京时间',
      venueName: f.courtName,
      headline: '全场结束',
      subtitle: '第 ' + f.roundNo + ' 轮',
      teams: [f.home, f.away],
      score: f.homeScore + ' : ' + f.awayScore,
      lines: f.periods
        .slice(-4)
        .map((p) => periodName(p.period, f.regulation) + '    ' + p.home + ' : ' + p.away),
      players: [],
      omittedPlayerCount: 0,
      publicationId: key[3],
      proof: {},
    }),
  ]);
  await pool.query(
    `INSERT INTO match_reports(org_id,event_id,match_id,confirmation_id,title,body,method,poster_png)
 SELECT s.org_id,s.event_id,s.match_id,s.latest_confirmation_id,$5,$6,$7,$8 FROM scoring_states s
 WHERE s.org_id=$1 AND s.event_id=$2 AND s.match_id=$3 AND s.latest_confirmation_id=$4 AND NOT s.requires_reconfirmation
 ON CONFLICT DO NOTHING`,
    [...key, copy.title, copy.body, copy.method, png],
  );
}
// The official score has already committed. Report work never holds the scorer's locks.
export async function afterConfirmation(pool: Pool, key: Ids) {
  const r = await pool.query(
    `SELECT m.*,e.name AS event_name,to_jsonb(cf) AS confirmation,to_jsonb(sr) AS scoring_rules
 FROM published_matches m JOIN events e ON e.org_id=m.org_id AND e.id=m.event_id
 JOIN result_confirmations cf ON cf.org_id=m.org_id AND cf.event_id=m.event_id AND cf.match_id=m.id
 JOIN scoring_rulesets sr ON sr.org_id=m.org_id AND sr.event_id=m.event_id AND sr.id=cf.ruleset_id
 WHERE m.org_id=$1 AND m.event_id=$2 AND m.id=$3 AND cf.id=$4 AND m.status='FINAL' AND EXISTS (SELECT 1 FROM scoring_states s WHERE s.org_id=m.org_id AND s.match_id=m.id AND s.latest_confirmation_id=cf.id AND s.source_version=m.version AND NOT s.requires_reconfirmation)
 AND NOT EXISTS(SELECT 1 FROM match_reports WHERE org_id=$1 AND event_id=$2 AND match_id=$3 AND confirmation_id=$4)`,
    key,
  );
  if (r.rows[0]) await insertDraft(pool, key, facts(r.rows[0], r.rows[0].event_name));
}
const changed = () => new ApiError(409, 'REPORT_STALE', '赛果或战报已更新，请重新加载后核对');
export class MatchReportService extends StandingsService {
  private async current(c: PoolClient, scope: Scope, id: string, write = false) {
    const ctx = await this.context(c, scope.cookie, scope.org);
    const a = await this.event(c, ctx, scope.event, write);
    if (!a.manager) throw forbidden();
    const mid = resourceId(id);
    const m = (await this.matches(c, ctx.orgId, a.event.id)).find((x) => x.id === mid);
    if (!m) throw notFound();
    const result = administrativeResult(m) ? null : confirmedResult(m);
    if (!result) throw new ApiError(409, 'CONFIRM_FIRST', '请先独立确认正式赛果');
    const key: Ids = [ctx.orgId, a.event.id, mid, result.confirmationId];
    const row = (
      await c.query(
        'SELECT title,body,method,version,published_at,poster_png FROM match_reports WHERE org_id=$1 AND event_id=$2 AND match_id=$3 AND confirmation_id=$4',
        key,
      )
    ).rows[0];
    return { key, actor: ctx.user.id, row, game: facts(m, a.event.name) };
  }
  async read(scope: Scope, id: string) {
    let data = await this.transaction((c) => this.current(c, scope, id));
    if (!data.row) {
      await insertDraft(this.pool, data.key, data.game);
      data = await this.transaction((c) => this.current(c, scope, id));
    }
    const { row, key, game } = data;
    if (!row) throw changed();
    return {
      ...game,
      matchId: key[2],
      eventId: key[1],
      confirmationId: key[3],
      version: row.version,
      title: row.title,
      body: row.body,
      method: row.method,
      published: !!row.published_at,
      posterBase64: row.poster_png.toString('base64'),
    };
  }
  async change(scope: Scope, id: string, raw: unknown) {
    const input = objectInput(raw, [
      'action',
      'expectedVersion',
      'confirmationId',
      'reviewed',
      'title',
      'body',
    ]);
    const version = expectedVersion(input.expectedVersion),
      cf = resourceId(text(input.confirmationId, 'confirmationId', 36, 36));
    const action = input.action;
    if (
      action !== 'SAVE' &&
      action !== 'REGENERATE' &&
      action !== 'PUBLISH' &&
      action !== 'UNPUBLISH'
    )
      invalid('未知战报操作');
    const verify = ({ key, row }: { key: Ids; row: any }) => {
      if (
        !row ||
        key[3] !== cf ||
        row.version !== version ||
        !!row.published_at !== (action === 'UNPUBLISH')
      )
        throw changed();
    };
    let next: { title: string; body: string; method: string } | undefined;
    if (action === 'REGENERATE') {
      const data = await this.transaction((c) => this.current(c, scope, id));
      verify(data);
      await this.rateLimit('report:' + data.actor, 12, 60);
      next = await writeReport(data.game);
    } else if (action === 'SAVE')
      next = {
        title: text(input.title, 'title', 1, 200),
        body: text(input.body, 'body', 1, 1200),
        method: 'EDITOR',
      };
    else if (action === 'PUBLISH' && input.reviewed !== true)
      invalid('请审核正文与比分海报后再发布');
    return this.transaction(async (c) => {
      const data = await this.current(c, scope, id, true);
      verify(data);
      const { key, row, actor } = data,
        copy = next ?? row;
      const published = action === 'PUBLISH';
      const updated = await c.query(
        `UPDATE match_reports SET version=version+1,title=$6,body=$7,method=$8,reviewed_by=$9,published_at=CASE WHEN $9::uuid IS NOT NULL THEN clock_timestamp() ELSE NULL END
  WHERE org_id=$1 AND event_id=$2 AND match_id=$3 AND confirmation_id=$4 AND version=$5 RETURNING version`,
        [...key, version, copy.title, copy.body, copy.method, published ? actor : null],
      );
      if (!updated.rowCount) throw changed();
      await this.audit(c, actor, key[0], 'MATCH_REPORT_' + action, 'match', key[2], {
        eventId: key[1],
        confirmationId: cf,
        version: version + 1,
      });
      return { version: version + 1, published };
    });
  }
}
