import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { BookingPosition, BookingWindow } from '@small-city-basketball/contracts';
import type {
  MarketAmounts,
  MarketCommand,
  MarketCreate,
  MarketDeal,
  MarketEligibility,
  MarketResult,
  MarketTerms,
  MarketWorkspace,
} from '../../../../packages/contracts/player-market.js';
import { ApplicationService, isAdministrator } from '../service.js';
import type { Actor, ApiOptions } from '../service.js';
import { notFound, forbidden } from '../errors.js';
import { lockTradeSourceCalendar } from '../trade-source-hooks.js';
import { bookingFail, bookingHash, futureSchedule, id, insideAvailability } from './domain.js';
import { canonicalJson, decideEligibility } from './eligibility.js';
import type { EligibilityPlayerInput, LocalPolicy, RosterKind } from './eligibility.js';
import {
  parseEligibilityPreview,
  parseMarketCommand,
  marketTotals,
  validateLineup,
} from './market-domain.js';
import type { StoredBid } from './market-domain.js';
import type { PlayerBookingService } from './service.js';

interface DealRow {
  id: string;
  org_id: string;
  team_id: string;
  team_name: string;
  owner_id: string;
  mode: MarketDeal['mode'];
  status: 'OPEN' | 'BOOKED' | 'CANCELLED';
  terms: MarketTerms & { feeBps: number; settingsVersion: number; purpose?: 'FREE' | 'EVENT' };
  bids: StoredBid[];
  version: number;
  order_id: string | null;
  expired: boolean;
}
type Profile = {
  id: string;
  user_id: string;
  version: number;
  position: BookingPosition;
  travel_fen: number;
  accommodation_fen: number;
  availability: BookingWindow[];
};
type Update = Exclude<MarketCommand, MarketCreate>;
type Settings = { fee_bps: number; version: number };
const stale = () =>
  bookingFail('MARKET_QUOTE_CHANGED', '费率或球员资料已变更，请重新核对并发起邀请');
const accepted = (d: DealRow) => d.bids.filter((b) => b.status === 'ACCEPTED');
const approvedProfile = `SELECT p.id,p.user_id,p.version,p.position,p.travel_fen,p.accommodation_fen,p.availability FROM booking_profiles p JOIN users u ON u.id=p.user_id WHERE p.status='APPROVED' AND u.status='ACTIVE'`;
const visibleDeals = `SELECT d.*,t.name AS team_name,d.report_at<=statement_timestamp() AS expired
  FROM player_market_deals d JOIN teams t ON (t.org_id,t.id)=(d.org_id,d.team_id)
   JOIN organizations o ON o.id=d.org_id AND o.status='ACTIVE'
   JOIN users owner ON owner.id=d.owner_id AND owner.status='ACTIVE'
  WHERE (EXISTS (SELECT 1 FROM organization_memberships m WHERE m.org_id=d.org_id AND m.user_id=d.owner_id AND m.status='ACTIVE' AND m.role IN ('ORG_OWNER','ORG_ADMIN'))
       OR EXISTS (SELECT 1 FROM team_access_grants g WHERE g.org_id=d.org_id AND g.team_id=d.team_id AND g.user_id=d.owner_id AND g.status='ACTIVE'))
    AND (d.owner_id=$1 OR d.bids @> jsonb_build_array(jsonb_build_object('profileId',$2::text))
         OR (d.mode='PUBLIC' AND d.status='OPEN' AND d.report_at>statement_timestamp()))`;

function displayDeal(
  d: DealRow,
  userId: string,
  profileId: string | null,
  names: Map<string, string>,
  actual: MarketAmounts | undefined,
): MarketDeal {
  const owner = d.owner_id === userId;
  const visible = d.bids.filter((b) => owner || b.profileId === profileId);
  const { feeBps, settingsVersion: _, ...terms } = d.terms;
  return {
    id: d.id,
    orgId: d.org_id,
    teamId: d.team_id,
    teamName: d.team_name,
    version: d.version,
    owner,
    status: d.expired && d.status === 'OPEN' ? 'EXPIRED' : d.status,
    orderId: owner || visible.some((b) => b.status === 'ACCEPTED') ? d.order_id : null,
    mode: d.mode,
    ...terms,
    purpose: terms.purpose ?? 'FREE',
    eventId: terms.eventId ?? null,
    matchId: terms.matchId ?? null,
    budgetFen: owner || d.mode === 'PUBLIC' ? terms.budgetFen : null,
    bids: visible.map(({ profileVersion: _, ...b }) => ({
      ...b,
      displayName: names.get(b.profileId) ?? '档案不可用',
      mine: b.profileId === profileId,
    })),
    bidCount: d.bids.length,
    acceptedPositions: accepted(d).map((b) => b.position),
    ...(actual ??
      marketTotals(
        visible.filter((b) => b.status === 'ACCEPTED'),
        feeBps,
      )),
  };
}

function makeBid(
  p: Profile | undefined,
  profileVersion: number,
  serviceFen: number,
  terms: MarketTerms,
  status: 'INVITED' | 'OFFERED',
): StoredBid {
  if (!p) bookingFail('PLAYER_UNAVAILABLE', '需要审核通过的本人球员资料');
  if (p.version !== profileVersion) stale();
  if (!terms.positions.includes(p.position)) bookingFail('MARKET_POSITION', '本次不招募该位置');
  if (!insideAvailability(p.availability, terms.reportAt, terms.endAt))
    bookingFail('OUTSIDE_AVAILABILITY', '该场次不在球员公布的可约档期内');
  return {
    profileId: p.id,
    profileVersion,
    position: p.position,
    serviceFen,
    travelFen: p.travel_fen,
    accommodationFen: p.accommodation_fen,
    status,
  };
}

async function leaderOf(c: PoolClient, userId: string, orgId: string, teamId: string) {
  const team = await c.query(
    `SELECT t.id FROM teams t JOIN organizations o ON o.id=t.org_id AND o.status='ACTIVE' JOIN users u ON u.id=$3 AND u.status='ACTIVE' WHERE t.org_id=$1 AND t.id=$2 FOR SHARE OF t,o,u`,
    [orgId, teamId, userId],
  );
  if (!team.rowCount) return false;
  const member = (
    await c.query(
      "SELECT role FROM organization_memberships WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE' FOR SHARE",
      [orgId, userId],
    )
  ).rows[0];
  if (member && isAdministrator(member.role)) return true;
  const grant = await c.query(
    "SELECT user_id FROM team_access_grants WHERE org_id=$1 AND team_id=$2 AND user_id=$3 AND status='ACTIVE' FOR SHARE",
    [orgId, teamId, userId],
  );
  return Boolean(grant.rowCount);
}
async function requireLeader(c: PoolClient, userId: string, orgId: string, teamId: string) {
  if (!(await leaderOf(c, userId, orgId, teamId))) throw notFound();
}

function iso(value: Date | string | null | undefined) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

async function assertOfficialSlot(
  c: PoolClient,
  input: {
    orgId: string;
    teamId: string;
    eventId: string | null;
    matchId: string | null;
    startAt: string;
    endAt: string;
    venue: string;
  },
) {
  const match = (
    await c.query<{ starts_at: Date; ends_at: Date; court_name: string; status: string }>(
      `SELECT starts_at,ends_at,court_name,status FROM published_matches
       WHERE id=$1 AND org_id=$2 AND event_id=$3 AND ($4=home_team_id OR $4=away_team_id) FOR SHARE`,
      [input.matchId, input.orgId, input.eventId, input.teamId],
    )
  ).rows[0];
  if (!match) throw notFound();
  if (['CANCELLED', 'POSTPONED'].includes(match.status))
    bookingFail('MATCH_SCHEDULE_CHANGED', '正式比赛已取消或延期，请重新选择场次');
  if (
    iso(match.starts_at) !== input.startAt ||
    iso(match.ends_at) !== input.endAt ||
    match.court_name !== input.venue
  )
    bookingFail('MATCH_SCHEDULE_CHANGED', '请按正式赛程填写时间与地点');
}

async function getSettings(c: PoolClient) {
  return (
    await c.query<Settings>('SELECT version,fee_bps FROM booking_settings WHERE id FOR SHARE')
  ).rows[0]!;
}
async function ownProfile(c: PoolClient, userId: string): Promise<string | null> {
  return (
    (await c.query('SELECT id FROM booking_profiles WHERE user_id=$1', [userId])).rows[0]?.id ??
    null
  );
}

/** Market agreement does not reserve a place. Only BOOK invokes the pre-existing
 * scheduling, quote capture, approval and payment gates inside this transaction. */
export class PlayerMarketService extends ApplicationService {
  constructor(
    pool: Pool,
    options: ApiOptions,
    private readonly booking: PlayerBookingService,
  ) {
    super(pool, options);
  }
  async workspace(cookie?: string): Promise<MarketWorkspace> {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const viewerUserId = actor.user.id;
      const profileId = await ownProfile(c, viewerUserId);
      const settings = await getSettings(c);
      // Distribute 200 slots across active and closed items for both the
      // creator and participant, plus other open calls. Rank narrow rows first
      // to keep the bids JSON out of the sort and fill unused slots fairly.
      const rows = (
        await c.query<DealRow>(
          `WITH visible AS (${visibleDeals}), groups AS (
            SELECT id,team_name,updated_at,expired,status='OPEN' AND NOT expired AS live,
              CASE WHEN owner_id=$1 THEN 0
                   WHEN bids @> jsonb_build_array(jsonb_build_object('profileId',$2::text)) THEN 1
                   ELSE 2 END AS audience
            FROM visible
          ), ranked AS (
            SELECT *,row_number() OVER (PARTITION BY audience,live ORDER BY updated_at DESC,id) AS place
            FROM groups
          ), page AS (
            SELECT * FROM ranked ORDER BY place,live DESC,audience LIMIT 200
          )
          SELECT d.*,p.team_name,p.expired FROM page p JOIN player_market_deals d ON d.id=p.id
          ORDER BY p.live DESC,p.audience,d.updated_at DESC,d.id`,
          [viewerUserId, profileId],
        )
      ).rows;
      const ids = new Set(
        rows.flatMap((d) =>
          d.bids
            .filter((b) => b.profileId === profileId || d.owner_id === viewerUserId)
            .map((b) => b.profileId),
        ),
      );
      const names = new Map<string, string>();
      if (ids.size) {
        const result = await c.query(
          "SELECT p.id,p.display_name FROM booking_profiles p JOIN users u ON u.id=p.user_id AND u.status='ACTIVE' WHERE p.status='APPROVED' AND p.id=ANY($1::uuid[])",
          [[...ids]],
        );
        for (const r of result.rows) names.set(r.id, r.display_name);
      }
      // Use immutable per-appearance allocations after conversion so a player
      // sees only their share of a capped group order.
      const booked = rows.filter(
        (d) =>
          d.order_id &&
          (d.owner_id === viewerUserId ||
            d.bids.some((b) => b.profileId === profileId && b.status === 'ACCEPTED')),
      );
      const actual = new Map<string, MarketAmounts>();
      if (booked.length) {
        const invoices = await c.query<MarketAmounts & { orderId: string }>(
          `
          SELECT o.id AS "orderId",sum(a.service_fen)::int AS "serviceFen",
            sum(a.travel_fen)::int AS "travelFen",sum(a.accommodation_fen)::int AS "accommodationFen",
            sum(a.platform_fee_fen)::int AS "platformFeeFen",sum(a.total_fen)::int AS "totalFen"
          FROM booking_orders o JOIN booking_appearances a ON a.order_id=o.id
          WHERE o.id=ANY($1::uuid[]) AND (o.buyer_user_id=$2 OR a.player_user_id=$2)
          GROUP BY o.id`,
          [booked.map((d) => d.order_id), viewerUserId],
        );
        for (const { orderId, ...amounts } of invoices.rows) actual.set(orderId, amounts);
      }
      await this.ensureFreshSession(c, actor);
      return {
        viewerUserId,
        feeBps: settings.fee_bps,
        settingsVersion: settings.version,
        deals: rows.map((d) =>
          displayDeal(
            d,
            viewerUserId,
            profileId,
            names,
            d.order_id ? actual.get(d.order_id) : undefined,
          ),
        ),
      };
    });
  }

  private async createDeal(c: PoolClient, actor: Actor, v: MarketCreate): Promise<MarketResult> {
    await requireLeader(c, actor.user.id, v.orgId, v.teamId);
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `pm01-owner:${actor.user.id}`,
    ]);
    const open = await c.query(
      "SELECT count(*) FROM player_market_deals WHERE owner_id=$1 AND status='OPEN' AND report_at>clock_timestamp()",
      [actor.user.id],
    );
    if (Number(open.rows[0].count) >= 40)
      bookingFail('MARKET_LIMIT', '进行中招募过多，请先关闭旧需求');
    const profiles = (
      await c.query<Profile>(
        `${approvedProfile} AND p.id=ANY($1::uuid[]) ORDER BY p.id FOR SHARE OF p,u`,
        [v.offers.map((o) => o.profileId)],
      )
    ).rows;
    const settings = await getSettings(c);
    if (settings.version !== v.settingsVersion) stale();
    futureSchedule(
      v.reportAt,
      v.endAt,
      (await c.query('SELECT clock_timestamp() AS now')).rows[0].now,
    );
    if (v.purpose === 'EVENT') {
      const event = await c.query('SELECT id FROM events WHERE org_id=$1 AND id=$2 FOR SHARE', [
        v.orgId,
        v.eventId,
      ]);
      if (!event.rowCount) throw notFound();
      if (v.matchId) await assertOfficialSlot(c, v);
    }
    const terms = {
      title: v.title,
      venue: v.venue,
      positions: v.positions,
      reportAt: v.reportAt,
      startAt: v.startAt,
      endAt: v.endAt,
      budgetFen: v.budgetFen,
      requireAll: v.requireAll,
      settingsVersion: v.settingsVersion,
      feeBps: settings.fee_bps,
      purpose: v.purpose,
      eventId: v.eventId,
      matchId: v.matchId,
    };
    const bids = v.offers.map((o, i) => {
      const p = profiles.find((p) => p.id === o.profileId);
      if (p?.user_id === actor.user.id)
        bookingFail('SELF_BOOKING_NOT_ALLOWED', '不能预约自己的参赛服务');
      const bid = makeBid(p, o.profileVersion, o.serviceFen, terms, 'INVITED');
      if (bid.position !== terms.positions[i]) bookingFail('MARKET_POSITION', '所选球员与位置不符');
      return bid;
    });
    validateLineup(v.positions, bids, terms.feeBps, v.budgetFen);
    const dealId = randomUUID();
    await c.query(
      `INSERT INTO player_market_deals(id,org_id,team_id,owner_id,mode,report_at,terms,bids)
      VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)`,
      [
        dealId,
        v.orgId,
        v.teamId,
        actor.user.id,
        v.mode,
        v.reportAt,
        JSON.stringify(terms),
        JSON.stringify(bids),
      ],
    );
    return { dealId, orderId: null };
  }

  private async convert(c: PoolClient, actor: Actor, d: DealRow, v: Update): Promise<MarketResult> {
    if (v.action !== 'PREVIEW' && v.action !== 'BOOK') throw forbidden();
    const players = accepted(d).sort((a, b) => a.profileId.localeCompare(b.profileId));
    const t = d.terms;
    if (players.length === 0 || (t.requireAll && players.length !== t.positions.length))
      bookingFail('MARKET_INCOMPLETE', '请先确认所需球员的报价');
    validateLineup(t.positions, players, t.feeBps, t.budgetFen);
    if (v.action === 'BOOK') {
      if (v.settingsVersion !== t.settingsVersion) stale();
      if (
        Object.keys(v.acceptedTermsIds).length !== players.length ||
        players.some((b) => !v.acceptedTermsIds[b.profileId])
      )
        bookingFail('MARKET_PREVIEW_CHANGED', '请重新核对全部球员报价');
    }
    const purpose = t.purpose ?? 'FREE';
    let eligibility: MarketEligibility | undefined;
    if (purpose === 'EVENT') {
      eligibility = await this.recordEligibility(c, actor, {
        orgId: d.org_id,
        teamId: d.team_id,
        eventId: t.eventId ?? '',
        matchId: t.matchId ?? null,
        profileIds: players.map((b) => b.profileId),
        dealId: d.id,
        startAt: t.startAt,
        endAt: t.endAt,
        venue: t.venue,
        persist: v.action === 'PREVIEW',
      });
      if (v.action === 'BOOK') {
        if (!v.eligibilityCheckId)
          bookingFail('MARKET_ELIGIBILITY_REQUIRED', '请先核对名单后再转预约');
        const saved = (
          await c.query<{
            snapshot_hash: string;
            actor_id: string;
            event_id: string;
            team_id: string;
            match_id: string | null;
          }>(
            'SELECT snapshot_hash,actor_id,event_id,team_id,match_id FROM player_market_eligibility_checks WHERE id=$1 FOR SHARE',
            [v.eligibilityCheckId],
          )
        ).rows[0];
        if (
          !saved ||
          saved.actor_id !== actor.user.id ||
          saved.event_id !== t.eventId ||
          saved.team_id !== d.team_id ||
          saved.match_id !== (t.matchId ?? null) ||
          saved.snapshot_hash !== eligibility.snapshotHash
        )
          bookingFail('MARKET_ELIGIBILITY_STALE', '名单、赛程或资格已变化，请重新核对');
        if (!eligibility.canBook)
          bookingFail('MARKET_ELIGIBILITY_BLOCKED', eligibility.blockReason || '当前不能转预约');
      }
    }
    const raw = {
      commandId: randomUUID(),
      orgId: d.org_id,
      teamId: d.team_id,
      ...(purpose === 'EVENT' && t.eventId ? { eventId: t.eventId } : {}),
      eventName: t.title,
      scope: 'SINGLE',
      eligibilityConfirmed: true,
      reviewedSettingsVersion: t.settingsVersion,
      reviewedProfileVersions: Object.fromEntries(
        players.map((b) => [b.profileId, b.profileVersion]),
      ),
      appearances: players.map((b) => ({
        profileId: b.profileId,
        ...(purpose === 'EVENT' && t.matchId ? { matchId: t.matchId } : {}),
        label: t.title,
        venue: t.venue,
        reportAt: t.reportAt,
        startAt: t.startAt,
        endAt: t.endAt,
        conditional: false,
      })),
      ...(v.action === 'BOOK'
        ? { acceptedTermsIds: v.acceptedTermsIds, chargeConsent: v.chargeConsent }
        : {}),
    };
    const { preview, execute } = await this.booking.prepareMarketOrder(
      c,
      actor,
      raw,
      {
        dealId: d.id,
        services: Object.fromEntries(players.map((b) => [b.profileId, b.serviceFen])),
      },
      v.action === 'PREVIEW',
    );
    if (preview.quotes.reduce((sum, b) => sum + b.totalFen, 0) > t.budgetFen)
      bookingFail('MARKET_BUDGET_EXCEEDED', '最终含费总额超过预算');
    if (v.action === 'PREVIEW')
      return {
        dealId: d.id,
        orderId: null,
        preview: { ...preview, ...(eligibility ? { eligibility } : {}) },
      };
    const order = await execute();
    return { dealId: d.id, orderId: order.id };
  }

  private async respond(
    c: PoolClient,
    actor: Actor,
    d: DealRow,
    v: Update,
    profileId: string | null,
  ) {
    const owner = actor.user.id === d.owner_id;
    if (v.action === 'BID') {
      if (owner) throw forbidden();
      const p = (
        await c.query<Profile>(`${approvedProfile} AND p.user_id=$1 FOR SHARE OF p,u`, [
          actor.user.id,
        ])
      ).rows[0];
      const bid = makeBid(p, v.profileVersion, v.serviceFen, d.terms, 'OFFERED');
      const prior = d.bids.find((b) => b.profileId === bid.profileId);
      if (d.mode === 'DIRECT' && prior?.status !== 'INVITED')
        bookingFail('MARKET_BID_CLOSED', '当前邀请已处理');
      if (prior) {
        if (prior.status !== 'INVITED') bookingFail('MARKET_BID_CLOSED', '已提交报价或已结束');
        if (prior.profileVersion !== bid.profileVersion) stale();
        Object.assign(prior, bid);
      } else {
        if (d.bids.length >= 64) bookingFail('MARKET_LIMIT', '当前需求已收到足够报价');
        d.bids.push(bid);
      }
      validateLineup(d.terms.positions, [...accepted(d), bid], 0, 200_000_000);
      return;
    }
    if (v.action !== 'ACCEPT' && v.action !== 'DECLINE') throw forbidden();
    if (!owner && v.profileId !== profileId) throw forbidden();
    const bid = d.bids.find((b) => b.profileId === v.profileId);
    if (!bid) throw notFound();
    if (v.action === 'DECLINE') {
      if (bid.status === 'DECLINED') bookingFail('MARKET_BID_CLOSED', '该报价已撤回');
      bid.status = 'DECLINED';
      return;
    }
    if (owner ? bid.status !== 'OFFERED' : bid.status !== 'INVITED') throw forbidden();
    const p = (
      await c.query<Profile>(`${approvedProfile} AND p.id=$1 FOR SHARE OF p,u`, [bid.profileId])
    ).rows[0];
    if (!p || p.version !== bid.profileVersion) stale();
    bid.status = 'ACCEPTED';
    validateLineup(d.terms.positions, accepted(d), d.terms.feeBps, d.terms.budgetFen);
  }

  private async updateDeal(c: PoolClient, actor: Actor, v: Update) {
    const profileId = await ownProfile(c, actor.user.id);
    const args = [actor.user.id, profileId, v.dealId];
    const d = (await c.query<DealRow>(`${visibleDeals} AND d.id=$3 FOR UPDATE OF d`, args)).rows[0];
    if (!d) throw notFound();
    await requireLeader(c, d.owner_id, d.org_id, d.team_id);
    if (d.owner_id !== actor.user.id && ['BOOK', 'PREVIEW', 'CANCEL'].includes(v.action))
      throw forbidden();
    if (d.version !== v.expectedVersion)
      bookingFail('VERSION_CONFLICT', '招募信息已变化，请刷新后再操作');
    if (d.status !== 'OPEN' || d.expired) bookingFail('MARKET_CLOSED', '该招募已结束');
    if (
      !['CANCEL', 'DECLINE'].includes(v.action) &&
      d.terms.settingsVersion !== (await getSettings(c)).version
    )
      stale();
    let result: MarketResult = { dealId: d.id, orderId: null };
    if (v.action === 'CANCEL') d.status = 'CANCELLED';
    else if (v.action === 'BOOK' || v.action === 'PREVIEW') {
      result = await this.convert(c, actor, d, v);
      if (v.action === 'PREVIEW') return result;
      d.status = 'BOOKED';
    } else await this.respond(c, actor, d, v, profileId);
    const changed = await c.query(
      `UPDATE player_market_deals SET bids=$2::jsonb,status=$3,order_id=$4,version=version+1,updated_at=clock_timestamp()
       WHERE id=$1 AND status='OPEN' AND report_at>clock_timestamp()`,
      [d.id, JSON.stringify(d.bids), d.status, result.orderId],
    );
    if (!changed.rowCount) bookingFail('MARKET_CLOSED', '该招募已结束');
    return result;
  }

  async listLeaderEvents(cookie: string | undefined, orgId: string, teamId: string) {
    const org = id(orgId);
    const team = id(teamId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await requireLeader(c, actor.user.id, org, team);
      const rows = await c.query<{ id: string; name: string }>(
        `SELECT id,name FROM events WHERE org_id=$1 AND status NOT IN ('COMPLETED','ARCHIVED','CANCELLED')
         ORDER BY created_at DESC,id LIMIT 50`,
        [org],
      );
      return { events: rows.rows };
    });
  }

  async listLeaderMatches(
    cookie: string | undefined,
    orgId: string,
    teamId: string,
    eventId: string,
  ) {
    const org = id(orgId);
    const team = id(teamId);
    const event = id(eventId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await requireLeader(c, actor.user.id, org, team);
      const rows = await c.query<{
        id: string;
        home_team_name: string;
        away_team_name: string;
        starts_at: Date;
        ends_at: Date;
        court_name: string;
        status: string;
      }>(
        `SELECT id,home_team_name,away_team_name,starts_at,ends_at,court_name,status
         FROM published_matches WHERE org_id=$1 AND event_id=$2 AND ($3=home_team_id OR $3=away_team_id)
         ORDER BY starts_at,id LIMIT 50`,
        [org, event, team],
      );
      return {
        matches: rows.rows.map((row) => ({
          id: row.id,
          label: `${row.home_team_name} vs ${row.away_team_name}`,
          startAt: iso(row.starts_at),
          endAt: iso(row.ends_at),
          venue: row.court_name,
          status: row.status,
        })),
      };
    });
  }

  async previewEligibility(cookie: string | undefined, raw: unknown): Promise<MarketEligibility> {
    const input = parseEligibilityPreview(raw);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      return this.recordEligibility(c, actor, { ...input, persist: true });
    });
  }

  private async recordEligibility(
    c: PoolClient,
    actor: Actor,
    input: {
      orgId: string;
      teamId: string;
      eventId: string;
      matchId: string | null;
      profileIds: string[];
      dealId: string | null;
      startAt?: string;
      endAt?: string;
      venue?: string;
      persist: boolean;
    },
  ): Promise<MarketEligibility> {
    const leader = await leaderOf(c, actor.user.id, input.orgId, input.teamId);
    const mine = await ownProfile(c, actor.user.id);
    const profileIds = leader ? input.profileIds : input.profileIds.filter((id) => id === mine);
    if (!profileIds.length) throw notFound();
    const event = await c.query('SELECT id FROM events WHERE org_id=$1 AND id=$2 FOR SHARE', [
      input.orgId,
      input.eventId,
    ]);
    if (!event.rowCount) throw notFound();
    if (input.dealId) {
      const deal = (
        await c.query<{ org_id: string; team_id: string; owner_id: string; terms: MarketTerms }>(
          'SELECT org_id,team_id,owner_id,terms FROM player_market_deals WHERE id=$1 FOR SHARE',
          [input.dealId],
        )
      ).rows[0];
      if (
        !deal ||
        deal.org_id !== input.orgId ||
        deal.team_id !== input.teamId ||
        (deal.terms.eventId ?? null) !== input.eventId ||
        (deal.owner_id !== actor.user.id && !profileIds.every((id) => id === mine))
      )
        throw notFound();
    }
    const profiles = (
      await c.query<{ id: string; user_id: string }>(
        `SELECT id,user_id FROM booking_profiles WHERE id=ANY($1::uuid[]) AND status='APPROVED'`,
        [profileIds],
      )
    ).rows;
    const users = profiles.map((row) => row.user_id);
    const roster = users.length
      ? (
          await c.query<{
            user_id: string;
            binding_id: string | null;
            member_id: string | null;
            application_status: string | null;
            entry_id: string | null;
            entry_status: string | null;
            entry_version: number | null;
            kind_confirmed: RosterKind | null;
            sheet_status: string | null;
            sheet_version: number | null;
          }>(
            `SELECT p.user_id,b.id AS binding_id,b.member_id,a.status AS application_status,
              e.id AS entry_id,e.status AS entry_status,e.version AS entry_version,e.kind_confirmed,
              s.status AS sheet_status,s.version AS sheet_version
             FROM booking_profiles p
             LEFT JOIN team_member_bindings b
               ON b.org_id=$2 AND b.team_id=$3 AND b.user_id=p.user_id AND b.status='ACTIVE'
             LEFT JOIN roster_applications a
               ON a.org_id=$2 AND a.team_id=$3 AND a.event_id=$4 AND a.applicant_id=p.user_id
              AND a.status IN ('PENDING','APPROVED')
             LEFT JOIN roster_entries e ON e.application_id=a.id
             LEFT JOIN roster_sheets s
               ON (s.org_id,s.team_id,s.event_id)=(e.org_id,e.team_id,e.event_id)
             WHERE p.id=ANY($1::uuid[])`,
            [profileIds, input.orgId, input.teamId, input.eventId],
          )
        ).rows
      : [];
    const rule = (
      await c.query<{ max_foreign_players: number; local_policy: LocalPolicy | null }>(
        'SELECT max_foreign_players,local_policy FROM event_roster_rules WHERE org_id=$1 AND event_id=$2 FOR SHARE',
        [input.orgId, input.eventId],
      )
    ).rows[0];
    const lineup = (
      await c.query<{ on_court_foreign_max: number; on_court_local_min: number }>(
        'SELECT on_court_foreign_max,on_court_local_min FROM event_lineup_constraints WHERE org_id=$1 AND event_id=$2 FOR SHARE',
        [input.orgId, input.eventId],
      )
    ).rows[0];
    const counted = (
      await c.query<{
        user_id: string;
        kind: RosterKind;
        kind_confirmed: RosterKind | null;
        status: string;
      }>(
        `SELECT user_id,kind,kind_confirmed,status FROM roster_entries
         WHERE org_id=$1 AND team_id=$2 AND event_id=$3 AND status IN ('SUBMITTED','LOCKED') FOR SHARE`,
        [input.orgId, input.teamId, input.eventId],
      )
    ).rows;
    const foreignUsers = new Set(
      counted
        .filter((row) => (row.kind_confirmed ?? row.kind) === 'FOREIGN')
        .map((row) => row.user_id),
    );
    const cross = new Set(
      users.length
        ? (
            await c.query<{ user_id: string }>(
              `SELECT applicant_id AS user_id FROM roster_applications
               WHERE org_id=$1 AND event_id=$2 AND team_id<>$3 AND applicant_id=ANY($4::uuid[])
                 AND status IN ('PENDING','APPROVED')
               UNION
               SELECT user_id FROM roster_entries
               WHERE org_id=$1 AND event_id=$2 AND team_id<>$3 AND user_id=ANY($4::uuid[])
                 AND status<>'RETURNED'`,
              [input.orgId, input.eventId, input.teamId, users],
            )
          ).rows.map((row) => row.user_id)
        : [],
    );
    const locals = new Set(
      (
        await c.query<{ entry_id: string }>(
          `SELECT entry_id FROM roster_local_qualifications
           WHERE org_id=$1 AND event_id=$2 AND status='APPROVED'`,
          [input.orgId, input.eventId],
        )
      ).rows.map((row) => row.entry_id),
    );
    let match: {
      status: string;
      side: boolean;
      scheduleMatches: boolean;
      version: number;
      startsAt: string;
      endsAt: string;
      court: string;
      revisionId: string | null;
    } | null = null;
    const onRoster = new Set<string>();
    if (input.matchId) {
      const row = (
        await c.query<{
          status: string;
          version: number;
          starts_at: Date;
          ends_at: Date;
          court_name: string;
          home_team_id: string;
          away_team_id: string;
          home_roster_revision_id: string;
          away_roster_revision_id: string;
        }>(
          `SELECT status,version,starts_at,ends_at,court_name,home_team_id,away_team_id,
            home_roster_revision_id,away_roster_revision_id
           FROM published_matches WHERE id=$1 AND org_id=$2 AND event_id=$3 FOR SHARE`,
          [input.matchId, input.orgId, input.eventId],
        )
      ).rows[0];
      if (!row) throw notFound();
      const side = row.home_team_id === input.teamId || row.away_team_id === input.teamId;
      const revisionId =
        row.home_team_id === input.teamId
          ? row.home_roster_revision_id
          : row.away_team_id === input.teamId
            ? row.away_roster_revision_id
            : null;
      const startsAt = iso(row.starts_at);
      const endsAt = iso(row.ends_at);
      match = {
        status: row.status,
        side,
        scheduleMatches:
          !input.startAt ||
          (input.startAt === startsAt && input.endAt === endsAt && input.venue === row.court_name),
        version: row.version,
        startsAt,
        endsAt,
        court: row.court_name,
        revisionId,
      };
      if (revisionId) {
        const members = await c.query<{ member_id: string }>(
          'SELECT member_id FROM entry_roster_players WHERE org_id=$1 AND revision_id=$2',
          [input.orgId, revisionId],
        );
        for (const member of members.rows) onRoster.add(member.member_id);
      }
    }
    const byUser = new Map(roster.map((row) => [row.user_id, row]));
    const facts: EligibilityPlayerInput[] = profileIds.map((profileId) => {
      const profile = profiles.find((row) => row.id === profileId);
      const row = profile ? byUser.get(profile.user_id) : undefined;
      const kind = row?.kind_confirmed ?? null;
      return {
        profileId,
        bound: Boolean(row?.binding_id),
        application: (row?.application_status ?? 'NONE') as EligibilityPlayerInput['application'],
        entry: (row?.entry_status ?? 'NONE') as EligibilityPlayerInput['entry'],
        kindConfirmed: kind,
        sheet: (row?.sheet_status ?? 'NONE') as EligibilityPlayerInput['sheet'],
        crossTeam: profile ? cross.has(profile.user_id) : false,
        duplicate: false,
        foreignLimit: rule ? rule.max_foreign_players : null,
        foreignCount: foreignUsers.size,
        localPolicy:
          rule?.local_policy === 'NOT_REQUIRED' || rule?.local_policy === 'REQUIRED'
            ? rule.local_policy
            : 'UNSET',
        localRecord: row?.entry_id && locals.has(row.entry_id) ? 'APPROVED' : 'NONE',
        onMatchRoster: match ? Boolean(row?.member_id && onRoster.has(row.member_id)) : null,
      };
    });
    const decision = decideEligibility({
      players: facts,
      match: match
        ? { status: match.status, side: match.side, scheduleMatches: match.scheduleMatches }
        : null,
      lineup: lineup
        ? {
            onCourtForeignMax: lineup.on_court_foreign_max,
            onCourtLocalMin: lineup.on_court_local_min,
          }
        : null,
    });
    const snapshot = {
      eventId: input.eventId,
      matchId: input.matchId,
      match,
      foreignLimit: rule ? rule.max_foreign_players : null,
      localPolicy: rule?.local_policy ?? null,
      lineup: lineup ?? null,
      players: facts.map((fact, index) => ({ ...fact, code: decision.players[index]?.code })),
    };
    const snapshotHash = createHash('sha256').update(canonicalJson(snapshot)).digest('hex');
    let checkId: string | null = null;
    if (input.persist && leader) {
      checkId = randomUUID();
      await c.query(
        `INSERT INTO player_market_eligibility_checks
         (id,org_id,team_id,event_id,match_id,deal_id,actor_id,snapshot,snapshot_hash)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,
        [
          checkId,
          input.orgId,
          input.teamId,
          input.eventId,
          input.matchId,
          input.dealId,
          actor.user.id,
          JSON.stringify(snapshot),
          snapshotHash,
        ],
      );
    }
    const visible = leader
      ? decision.players
      : decision.players.filter((item) => item.profileId === mine);
    return {
      checkId,
      snapshotHash,
      canBook: leader ? decision.canBook : false,
      blockReason: decision.blockReason,
      lineupNote: decision.lineupNote,
      players: visible,
    };
  }

  async command(cookie: string | undefined, raw: unknown): Promise<MarketResult> {
    const v = parseMarketCommand(raw);
    const userId = await this.transaction(async (c) => (await this.lockActor(c, cookie)).user.id);
    await this.rateLimit(`pm01:${userId}`, 100, 60);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      if (actor.user.id !== userId) throw forbidden();
      // Match C06's calendar-before-receipt lock order, even if a client
      // deliberately reuses a booking command id on the market route.
      if (v.action === 'PREVIEW' || v.action === 'BOOK') {
        const ref = (
          await c.query('SELECT org_id FROM player_market_deals WHERE id=$1 AND owner_id=$2', [
            v.dealId,
            userId,
          ])
        ).rows[0];
        if (!ref) throw notFound();
        await lockTradeSourceCalendar(c, ref.org_id);
      }
      if (v.action === 'PREVIEW') {
        const preview = await this.updateDeal(c, actor, v);
        await this.ensureFreshSession(c, actor);
        return preview;
      }
      // Shared command namespace, no booking side effects escape this transaction.
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `scb-booking-operation:${userId}:${v.commandId}`,
      ]);
      const hash = bookingHash({ op: 'market', input: v });
      const old = (
        await c.query(
          'SELECT request_hash,result FROM booking_operations WHERE actor_id=$1 AND command_id=$2',
          [userId, v.commandId],
        )
      ).rows[0];
      if (old) {
        if (old.request_hash !== hash || !old.result)
          bookingFail('IDEMPOTENCY_CONFLICT', '该操作编号已使用');
        const prior = (
          await c.query<DealRow>(`${visibleDeals} AND d.id=$3`, [
            userId,
            await ownProfile(c, userId),
            old.result.dealId,
          ])
        ).rows[0];
        if (!prior) throw notFound();
        await requireLeader(c, prior.owner_id, prior.org_id, prior.team_id);
        await this.ensureFreshSession(c, actor);
        return old.result as MarketResult;
      }
      const result =
        v.action === 'CREATE'
          ? await this.createDeal(c, actor, v)
          : await this.updateDeal(c, actor, v);
      await c.query(
        'INSERT INTO booking_operations(actor_id,command_id,request_hash,result) VALUES($1,$2,$3,$4::jsonb)',
        [userId, v.commandId, hash, JSON.stringify(result)],
      );
      await this.audit(
        c,
        userId,
        null,
        `PLAYER_MARKET_${v.action}`,
        'player_market_deal',
        result.dealId,
        { commandId: v.commandId, orderId: result.orderId },
      );
      await this.ensureFreshSession(c, actor);
      return result;
    });
  }
}
