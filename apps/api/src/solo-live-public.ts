import type { PoolClient } from 'pg';
import type { PublicMatchSnapshotData } from '@small-city-basketball/contracts';

// Called only after resolving an active public event and its exact visible match.
// Do not project the private recording, opening script or any internal IDs.
export async function publicSolo(
  c: PoolClient,
  org: string,
  event: string,
  key: string,
  official: boolean,
  live?: { seq: number; home: number; away: number },
): Promise<Pick<PublicMatchSnapshotData, 'solo' | 'channelProfile'>> {
  const {
    rows: [row],
  } = await c.query(
    `SELECT s.mode,p.name,p.finder_user_name,
 CASE WHEN NOT $4 AND s.mode='MANUAL' AND s.published_at IS NOT NULL
 THEN jsonb_build_object('title',s.report->>'title','body',s.report->>'body',
 'homeScore',s.report->'homeScore','awayScore',s.report->'awayScore') END AS report
 FROM solo_live_sessions s LEFT JOIN event_channel_profiles p ON p.org_id=s.org_id AND p.event_id=s.event_id AND p.enabled
 WHERE s.org_id=$1 AND s.event_id=$2 AND s.match_key=$3 AND s.mode IS NOT NULL`,
    [org, event, key, official],
  );
  if (!row) return {};
  const plays = live ? await recent(c, org, event, key, live) : [];
  return {
    solo: {
      mode: official ? 'SYNC' : row.mode,
      report: row.report,
      ...(plays.length ? { plays } : {}),
    },
    ...(row.finder_user_name
      ? { channelProfile: { name: row.name, finderUserName: row.finder_user_name } }
      : {}),
  };
}

// Read at the same scoring event sequence as the public total. Never expose
// player identities, officials, command bodies, timestamps or correction reasons.
async function recent(
  c: PoolClient,
  org: string,
  event: string,
  match: string,
  score: { seq: number; home: number; away: number },
) {
  const { rows } = await c.query(
    `SELECT a.payload->'period' AS period,a.payload->>'side' AS side,a.payload->'value' AS value
 FROM scoring_events a WHERE a.org_id=$1 AND a.event_id=$2 AND a.match_id=$3 AND a.seq<=$4
 AND a.type='STAT_RECORDED' AND a.payload->>'kind'='SCORE'
 AND NOT EXISTS (SELECT 1 FROM scoring_events u WHERE u.org_id=a.org_id AND u.match_id=a.match_id
 AND u.type='STAT_VOIDED' AND u.target_event_id=a.id AND u.seq<=$4)
 ORDER BY a.payload->'period' DESC, a.seq DESC LIMIT 2`,
    [org, event, match, score.seq],
  );
  const result = [];
  let { home, away } = score;
  for (const { period, side, value } of rows) {
    if (
      !Number.isSafeInteger(period) ||
      period < 1 ||
      !['HOME', 'AWAY'].includes(side) ||
      !Number.isSafeInteger(value) ||
      value <= 0
    )
      return [];
    result.push({ period, side, value, home, away });
    if (side === 'HOME') home -= value;
    else away -= value;
    if (home < 0 || away < 0) return [];
  }
  return result;
}
