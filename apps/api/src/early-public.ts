import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  PublicEventData,
  PublicGroupKnockoutData,
  PublicMatchSnapshotData,
  PublicScheduleMatchData,
  PublicStandingsRules,
  PublicTeamData,
} from '@small-city-basketball/contracts';
import type { ScheduleNotice } from './schedule-notice.js';
import { notFound } from './errors.js';
import { invalid } from './validation.js';

// Shared with the ceremony entrance. The notice is a single revocable snapshot.
// A formal publication (including a revoked one) must never fall back to it.
export const EARLY_PUBLIC_SQL = `
  e.status IN ('REGISTRATION_OPEN','REGISTRATION_CLOSED') AND e.format='GROUP_KNOCKOUT'
  AND e.locked_standings_ruleset_id IS NOT NULL
  AND os.schedule_notice IS NOT NULL
  AND os.schedule_notice->>'publicEventId' ~ '^[A-Za-z0-9_-]{43}$'
  AND NOT EXISTS (SELECT 1 FROM public_event_publications h
                  WHERE h.org_id=e.org_id AND h.event_id=e.id)`;

type Source = {
  org_id: string;
  event_id: string;
  notice: ScheduleNotice;
  name: string;
  start_date: string;
  end_date: string;
  timezone: string;
  venue_name: string | null;
  rules: PublicStandingsRules;
  now: Date;
};

type Early = {
  orgId: string;
  eventId: string;
  notice: ScheduleNotice;
  event: PublicEventData;
  rules: PublicStandingsRules;
  sourceHash: string;
};

// Resolve visibility, event and published rules in a single statement snapshot.
// The anonymous projection has no access to the roster, scoring or match tables.
export async function readEarlyPublic(c: PoolClient, id: string): Promise<Early | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  const { rows } = await c.query<Source>(
    `SELECT os.org_id,os.event_id,os.schedule_notice AS notice, e.name, e.start_date::text, e.end_date::text,
            e.timezone, e.venue_name, statement_timestamp() AS now,
            jsonb_build_object('version',r.version,'algorithmVersion',r.algorithm_version,
              'winPoints',r.win_points,'lossPoints',r.loss_points,'drawPoints',r.draw_points,
              'tiebreakers',r.tiebreakers) AS rules
     FROM organizer_settings os
     JOIN events e ON e.org_id=os.org_id AND e.id=os.event_id
     JOIN organizations o ON o.id=e.org_id AND o.status='ACTIVE'
     JOIN standings_rulesets r ON r.org_id=e.org_id AND r.event_id=e.id
       AND r.id=e.locked_standings_ruleset_id
     WHERE os.schedule_notice->>'publicEventId'=$1 AND ${EARLY_PUBLIC_SQL}
       AND NOT EXISTS (SELECT 1 FROM public_event_publications p WHERE p.public_event_id=$1)`,
    [id],
  );
  if (!rows.length) return null;
  if (rows.length !== 1) throw notFound();
  const s = rows[0]!;
  const { notice, rules } = s;
  if (
    notice.publicEventId !== id ||
    notice.teams.length !== 32 ||
    notice.rows.length !== 48 ||
    notice.slots.length !== 8 ||
    !/^[0-9a-f]{64}$/.test(notice.hash)
  )
    throw notFound();
  return {
    orgId: s.org_id,
    eventId: s.event_id,
    notice,
    rules,
    // Keep the organizer confirmation fingerprint out of public responses.
    sourceHash: createHash('sha256')
      .update(id + ':' + notice.hash)
      .digest('hex'),
    event: {
      publicEventId: id,
      name: s.name,
      startDate: s.start_date,
      endDate: s.end_date,
      timezone: s.timezone,
      venueName: s.venue_name,
      // Public display state only. The event itself remains open for roster review.
      status: 'SCHEDULED',
      format: 'GROUP_KNOCKOUT',
      rules,
      confirmedMatchCount: 0,
      totalMatchCount: notice.rows.length + notice.slots.length,
      isComplete: false,
      serverTime: s.now.toISOString(),
    },
  };
}

function publicTeam(t: ScheduleNotice['teams'][number] | undefined): PublicTeamData {
  if (!t || !/^[A-Za-z0-9_-]{22}$/.test(t.teamKey)) throw notFound();
  return { teamKey: t.teamKey, teamName: t.teamName };
}

export function earlyGroups({ notice, event, rules, sourceHash }: Early): PublicGroupKnockoutData {
  return {
    publicEventId: event.publicEventId,
    algorithmVersion: 'GK_BALANCED_V1',
    advancementMode: 'GROUP_PLAYIN_TOP16',
    sourceHash,
    asOf: event.serverTime,
    groupCount: 8,
    totalMatchCount: event.totalMatchCount,
    publishedMatchCount: notice.rows.length,
    confirmedMatchCount: 0,
    isComplete: false,
    rules,
    qualificationStatus: 'WAITING',
    groups: Array.from('ABCDEFGH', (groupKey) => ({
      groupKey,
      label: groupKey + '组',
      confirmedMatchCount: 0,
      totalMatchCount: notice.rows.filter((m) => m.group === groupKey).length,
      isComplete: false,
      rows: notice.teams
        .filter((t) => t.group === groupKey)
        .map((t) => ({
          ...publicTeam(t),
          rank: null,
          tied: false,
          played: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          scoreDifference: 0,
          leaguePoints: 0,
        })),
      qualified: [],
      tieBreakRequired: false,
      tieDrawApplied: false,
    })),
    bracket: null,
    playinSlots: notice.slots.map((s, i) => ({
      slotCode: s.slotCode,
      positionNo: i + 1,
      officialOrder: s.officialOrder,
      homeSourceLabel: s.homeGroupKey + '组第' + s.homeGroupRank + '名',
      awaySourceLabel: s.awayGroupKey + '组第' + s.awayGroupRank + '名',
      courtName: s.courtName,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      status: 'WAITING_GROUPS',
      publicMatchId: null,
      home: null,
      away: null,
      winner: null,
      score: null,
    })),
    roundOf16: { ready: false, directQualifiers: [], playinQualifiers: [], qualifiedTeams: [] },
    placements: [],
  };
}

function fixture(
  notice: ScheduleNotice,
  m: ScheduleNotice['rows'][number],
  liveView: boolean,
): PublicScheduleMatchData {
  const start = Date.parse(m.date + 'T' + m.time + ':00+08:00');
  const side = (name: string) =>
    publicTeam(notice.teams.find((t) => t.teamName === name && t.group === m.group));
  if (!/^[A-Za-z0-9_-]{43}$/.test(m.publicMatchId)) throw notFound();
  return {
    publicMatchId: m.publicMatchId,
    roundNo: m.roundNo,
    positionNo: m.positionNo,
    officialOrder: m.officialOrder,
    ...(liveView ? { groupKey: m.group } : {}),
    home: side(m.home),
    away: side(m.away),
    courtName: m.court,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + m.durationMinutes * 60000).toISOString(),
    status: 'SCHEDULED',
    version: 1,
    score: null,
    resultStatus: 'UNCONFIRMED',
  };
}

export function earlyMatch({ notice, event }: Early, id: string): PublicMatchSnapshotData {
  const m = notice.rows.find((row) => row.publicMatchId === id);
  if (!m) throw notFound();
  return {
    ...fixture(notice, m, false),
    publicEventId: event.publicEventId,
    eventName: event.name,
    totals: null,
    periods: null,
    rules: null,
    clock: null,
    collected: { teamScore: false, teamFouls: false, teamTimeouts: false, playerStatistics: false },
    serverTime: event.serverTime,
  };
}

export function earlySchedule(
  { notice, sourceHash }: Early,
  limit: number,
  status: string | undefined,
  liveView: boolean,
  baseScope: string,
  cursor: { scope: string; time: string; publicMatchId: string } | null,
) {
  // Retain the ordinary numeric cursor contract but invalidate cursors on promotion.
  const scope = baseScope + ':1' + BigInt('0x' + sourceHash.slice(0, 16)).toString();
  if (cursor && cursor.scope !== scope) invalid('赛程已改期，请从首页重新读取');
  const key = (v: { time: string; publicMatchId: string }) => v.time + ':' + v.publicMatchId;
  const rows = notice.rows
    .filter(() => !status || status === 'SCHEDULED')
    .map((m) => {
      const data = fixture(notice, m, liveView);
      return { data, time: data.startsAt.replace(/Z$/, '000Z'), publicMatchId: m.publicMatchId };
    })
    .filter((r) => !cursor || key(r) > key(cursor))
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    data: page.map((r) => r.data),
    nextCursor:
      rows.length > limit && last
        ? Buffer.from(
            JSON.stringify({ scope, time: last.time, publicMatchId: last.publicMatchId }),
          ).toString('base64url')
        : null,
  };
}
