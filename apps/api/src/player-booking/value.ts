import { ApplicationService } from '../service.js';
import { performanceProjection } from './performance-domain.js';
import { readAuthorizedSamples } from './performance-service.js';

type Snapshot = Awaited<ReturnType<typeof readAuthorizedSamples>>[number];
type ServiceSummary = {
  id: string;
  completed: number;
  ended: number;
  recent: number;
  rating: number | null;
  ratingCount: number;
};

// Match C06's visible directory. A published review must still belong to the
// active buyer of this completed appearance, and not be under investigation.
// No negotiation data, private prices, or membership histories are queried.
const SERVICE_SUMMARY = `
WITH RECURSIVE unsettled AS (
 SELECT id,org_id,parent_case_id,source_kind,source_id
 FROM governance_cases WHERE status IN ('OPEN','ASSIGNED')
 UNION
 SELECT parent.id,parent.org_id,parent.parent_case_id,parent.source_kind,parent.source_id
 FROM unsettled appeal JOIN governance_cases parent
   ON parent.id=appeal.parent_case_id AND parent.org_id=appeal.org_id
), catalog AS MATERIALIZED (
 SELECT p.id FROM booking_profiles p JOIN users u ON u.id=p.user_id AND u.status='ACTIVE'
 WHERE p.status='APPROVED' ORDER BY p.updated_at DESC,p.id LIMIT 200
), ended AS (
 SELECT a.profile_id, a.status, a.end_at, r.score
 FROM booking_appearances a
 JOIN catalog p ON p.id=a.profile_id
 JOIN booking_orders o ON o.id=a.order_id
 JOIN organizations org ON org.id=o.org_id AND org.status='ACTIVE'
 JOIN users buyer ON buyer.id=o.buyer_user_id AND buyer.status='ACTIVE'
 LEFT JOIN governance_reviews r ON r.org_id=o.org_id AND r.source_kind='PLAYER_BOOKING'
  AND r.source_id=a.id AND r.author_id=o.buyer_user_id AND r.target_user_id=a.player_user_id
  AND r.status='PUBLISHED' AND a.status='COMPLETED'
 WHERE a.accepted_at IS NOT NULL AND a.end_at<=statement_timestamp()
  AND a.player_user_id<>o.buyer_user_id AND a.status IN ('ACCEPTED','ARRIVED','COMPLETED')
  AND NOT EXISTS (
    SELECT 1 FROM unsettled g
    WHERE g.org_id=o.org_id AND g.source_kind='PLAYER_BOOKING' AND lower(g.source_id)=a.id::text
  )
)
SELECT p.id, count(e.status)::int AS ended,
 count(*) FILTER (WHERE e.status='COMPLETED')::int AS completed,
 count(*) FILTER (WHERE e.status='COMPLETED' AND e.end_at>=statement_timestamp()-interval '30 days')::int AS recent,
 round(avg(e.score),1)::float8 AS rating, count(e.score)::int AS "ratingCount"
 FROM catalog p LEFT JOIN ended e ON e.profile_id=p.id GROUP BY p.id ORDER BY p.id`;

const oneDecimal = (n: number) => Number(n.toFixed(1));
const sum = (values: number[]) => values.reduce((total, n) => total + n, 0);

/** Latest first. No public competition tier exists; reserve its 20 points
 * instead of guessing the strength of an event from a name or a format. */
export function marketReference(service: ServiceSummary, points: number[]) {
  const matches = points.length;
  const average = matches ? sum(points) / matches : null;
  const previous = matches >= 6 ? sum(points.slice(3, 6)) : 0;
  const growthPercent = previous
    ? oneDecimal((sum(points.slice(0, 3)) / previous - 1) * 100)
    : null;
  const { completed, ended, rating, ratingCount, recent } = service;
  const completion = ended ? completed / ended : null;
  const hasPerformance = matches >= 3;
  const hasService = ended >= 3;
  const hasReviews = rating !== null && ratingCount >= 3;
  const coverage =
    (hasPerformance ? 35 : 0) + (hasService ? 25 : 0) + (hasReviews ? 15 : 0) + (ended ? 5 : 0);
  const score =
    hasPerformance && hasService && average !== null && completion !== null
      ? Math.round(
          (100 *
            (35 * Math.min(average / 30, 1) +
              25 * completion +
              (hasReviews ? (15 * rating) / 5 : 0) +
              5 * Math.min(recent / 5, 1))) /
            coverage,
        )
      : null;
  return {
    profileId: service.id,
    level:
      score === null
        ? null
        : score >= 90
          ? 5
          : score >= 75
            ? 4
            : score >= 60
              ? 3
              : score >= 40
                ? 2
                : 1,
    score,
    coverage,
    rating,
    ratingCount,
    completed,
    completionRate: completion === null ? null : oneDecimal(100 * completion),
    pointsPerGame: average === null ? null : oneDecimal(average),
    matches,
    growthPercent,
  };
}

// Keep the co-occurrence key internal. A private team booking is never evidence
// of playing together; both players must have an authorized, verified record.
export function verifiedGames(snapshot: Snapshot) {
  const games = new Map<string, number>();
  for (const sample of snapshot.samples) {
    const [record] = performanceProjection({ ...snapshot, samples: [sample] }).recentRecords;
    if (record?.attributionComplete === true && record.points !== null) {
      games.set(sample.proof.id + '/' + sample.teamId, record.points);
    }
  }
  return games;
}

export function commonGames(games: Map<string, Set<string>>) {
  const counts = new Map<string, { profileIds: [string, string]; completed: number }>();
  for (const group of games.values()) {
    const ids = [...group].sort();
    for (const [index, left] of ids.entries()) {
      for (const right of ids.slice(index + 1)) {
        const key = left + '/' + right;
        const pair = counts.get(key);
        if (pair) pair.completed++;
        else counts.set(key, { profileIds: [left, right], completed: 1 });
      }
    }
  }
  return [...counts.values()]
    .sort(
      (a, b) =>
        b.completed - a.completed ||
        a.profileIds[0].localeCompare(b.profileIds[0]) ||
        a.profileIds[1].localeCompare(b.profileIds[1]),
    )
    .slice(0, 100);
}

export class PlayerValueService extends ApplicationService {
  async workspace(cookie: string | undefined) {
    // Do not hold a pooled connection while acquiring the shared read limiter.
    const viewer = await this.transaction(async (c) => (await this.lockActor(c, cookie)).user.id);
    await this.rateLimit('player-value:' + viewer, 120, 3600);
    return this.transaction(async (c) => {
      await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const actor = await this.lockActor(c, cookie);
      const rows = (await c.query<ServiceSummary>(SERVICE_SUMMARY)).rows;
      const profiles = new Map(rows.map((r) => [r.id, r]));
      const games = new Map<string, Set<string>>();
      const players: ReturnType<typeof marketReference>[] = [];
      // Bound memory even for large rosters. Each query loads at most 20x20 proofs.
      for (let i = 0; i < rows.length; i += 20) {
        const snapshots = await readAuthorizedSamples(
          c,
          rows.slice(i, i + 20).map((row) => row.id),
          'MARKET',
        );
        for (const snapshot of snapshots) {
          const stats = verifiedGames(snapshot);
          for (const key of stats.keys()) {
            const group = games.get(key) ?? new Set<string>();
            group.add(snapshot.profileId);
            games.set(key, group);
          }
          players.push(marketReference(profiles.get(snapshot.profileId)!, [...stats.values()]));
        }
      }
      await this.ensureFreshSession(c, actor);
      return { viewerUserId: actor.user.id, players, pairs: commonGames(games) };
    });
  }
}
