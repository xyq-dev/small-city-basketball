import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { forbidden, notFound } from '../errors.js';
import { expectedVersion } from '../registration-validation.js';
import { ApplicationService } from '../service.js';
import { invalid, objectInput } from '../validation.js';
import { bookingFail, bookingHash, id, integer } from './domain.js';

type Offer = { profileId: string; profileVersion: number; serviceFen: number };
type Member = Offer & { approved: boolean };
type Pack = {
  id: string;
  version: number;
  status: 'OPEN' | 'ACTIVE' | 'CANCELLED';
  members: Member[];
};
type Update = {
  action: 'ACCEPT' | 'CANCEL';
  packId: string;
  expectedVersion: number;
  commandId: string;
};

function parse(raw: unknown): Update | { action: 'CREATE'; commandId: string; members: Offer[] } {
  const { action } = objectInput(raw, [
    'action',
    'commandId',
    'members',
    'packId',
    'expectedVersion',
  ]);
  if (action === 'CREATE') {
    const v = objectInput(raw, ['action', 'commandId', 'members']);
    if (!Array.isArray(v.members) || v.members.length < 2 || v.members.length > 5)
      invalid('固定搭档套餐需要 2 至 5 名球员');
    const members = v.members.map((item) => {
      const offer = objectInput(item, ['profileId', 'profileVersion', 'serviceFen']);
      return {
        profileId: id(offer.profileId),
        profileVersion: expectedVersion(offer.profileVersion),
        serviceFen: integer(offer.serviceFen, 'serviceFen', 1, 10_000_000),
      };
    });
    if (new Set(members.map((m) => m.profileId)).size !== members.length)
      invalid('同一个套餐不能重复邀请球员');
    return { action, commandId: id(v.commandId), members };
  }
  if (action !== 'ACCEPT' && action !== 'CANCEL') invalid('请选择有效的套餐操作');
  const v = objectInput(raw, ['action', 'commandId', 'packId', 'expectedVersion']);
  return {
    action,
    commandId: id(v.commandId),
    packId: id(v.packId),
    expectedVersion: expectedVersion(v.expectedVersion),
  };
}

// Profile updates invalidate a pack immediately, without copying old public
// biographies or treating historical consent as consent to revised terms.
const current = `p.status IN ('OPEN','ACTIVE') AND NOT EXISTS (
  SELECT 1 FROM jsonb_array_elements(p.members) m
  LEFT JOIN booking_profiles b ON b.id=(m->>'profileId')::uuid
    AND b.status='APPROVED' AND b.version=(m->>'profileVersion')::int
    AND b.price_fen>=(m->>'serviceFen')::int
  LEFT JOIN users u ON u.id=b.user_id AND u.status='ACTIVE'
  WHERE u.id IS NULL OR (p.status='ACTIVE' AND m->'approved' IS DISTINCT FROM 'true'::jsonb)
)`;
const memberView = `p.members @> jsonb_build_array(jsonb_build_object('profileId',
  (SELECT b.id FROM booking_profiles b WHERE b.user_id=$1)))`;

async function checkedMembers(c: PoolClient, offers: Offer[], userId: string) {
  const rows = (
    await c.query<{ id: string; user_id: string; version: number; price_fen: number }>(
      `SELECT b.id,b.user_id,b.version,b.price_fen FROM booking_profiles b JOIN users u ON u.id=b.user_id
     WHERE b.id=ANY($1::uuid[]) AND b.status='APPROVED' AND u.status='ACTIVE'
     ORDER BY b.id FOR SHARE OF b,u`,
      [offers.map((m) => m.profileId)],
    )
  ).rows;
  const own = rows.find((r) => r.user_id === userId);
  if (!own) throw forbidden();
  for (const offer of offers) {
    const player = rows.find((r) => r.id === offer.profileId);
    if (!player || player.version !== offer.profileVersion)
      bookingFail('MARKET_QUOTE_CHANGED', '球员资料已变化，请重新选择搭档');
    if (offer.serviceFen > player.price_fen) invalid('套餐单人价不能超过本人挂牌价');
  }
  return own.id;
}

async function create(c: PoolClient, userId: string, offers: Offer[]) {
  const self = await checkedMembers(c, offers, userId);
  // Serialize overlapping combinations in canonical order, including two
  // participants concurrently proposing the same group in different orders.
  const ids = offers.map((m) => m.profileId).sort();
  for (const profileId of ids)
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'pm01-pack:' + profileId,
    ]);
  const live = (
    await c.query<{ owned: number; duplicate: boolean }>(
      `SELECT count(*) FILTER(WHERE p.owner_id=$1)::int AS owned,
       bool_or(jsonb_array_length(p.members)=$2 AND p.members @> $3::jsonb) AS duplicate
       FROM player_market_packs p WHERE (p.owner_id=$1 OR p.members @> $3::jsonb) AND ${current}`,
      [userId, ids.length, JSON.stringify(ids.map((profileId) => ({ profileId })))],
    )
  ).rows[0]!;
  if (live.duplicate) bookingFail('PACK_EXISTS', '该组合已有有效套餐，请先处理原套餐');
  if (live.owned >= 10) bookingFail('PACK_LIMIT', '最多同时发起 10 个套餐，请先撤销旧套餐');
  const packId = randomUUID();
  const members = offers.map((m) => ({ ...m, approved: m.profileId === self }));
  await c.query('INSERT INTO player_market_packs(id,owner_id,members) VALUES($1,$2,$3::jsonb)', [
    packId,
    userId,
    JSON.stringify(members),
  ]);
  return packId;
}

async function update(c: PoolClient, userId: string, v: Update) {
  const pack = (
    await c.query<Pack>(
      `SELECT p.id,p.members,p.version,p.status FROM player_market_packs p
     WHERE p.id=$2 AND ${memberView} FOR UPDATE OF p`,
      [userId, v.packId],
    )
  ).rows[0];
  if (!pack) throw notFound();
  if (pack.version !== v.expectedVersion || pack.status === 'CANCELLED')
    bookingFail('PACK_CHANGED', '套餐已更新或撤销，请刷新后重试');
  if (v.action === 'CANCEL') {
    // Withdrawal remains possible even after profile edits or suspension.
    await c.query(
      "UPDATE player_market_packs SET status='CANCELLED',version=version+1,updated_at=clock_timestamp() WHERE id=$1",
      [pack.id],
    );
  } else {
    const self = await checkedMembers(c, pack.members, userId);
    const own = pack.members.find((m) => m.profileId === self)!;
    if (own.approved) bookingFail('PACK_ALREADY_ACCEPTED', '你已同意当前套餐');
    own.approved = true;
    await c.query(
      'UPDATE player_market_packs SET status=$2,members=$3::jsonb,version=version+1,updated_at=clock_timestamp() WHERE id=$1',
      [
        pack.id,
        pack.members.every((m) => m.approved) ? 'ACTIVE' : 'OPEN',
        JSON.stringify(pack.members),
      ],
    );
  }
  return pack.id;
}

/** Consent applies only to the published offer. Every booking still requires
 * a distinct market invitation, availability checks and individual approval. */
export class PlayerPackService extends ApplicationService {
  async workspace(cookie?: string) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const viewerUserId = actor.user.id;
      const rows = (
        await c.query<Pack & { owner: boolean }>(
          `SELECT p.id,p.version,p.status,p.owner_id=$1 AS owner,p.members FROM player_market_packs p
         WHERE (p.status='ACTIVE' OR ${memberView}) AND ${current}
         ORDER BY (${memberView}) DESC,p.updated_at DESC,p.id LIMIT 200`,
          [viewerUserId],
        )
      ).rows;
      await this.ensureFreshSession(c, actor);
      return { viewerUserId, packs: rows };
    });
  }
  async command(cookie: string | undefined, body: unknown) {
    const v = parse(body);
    const { userId, replay } = await this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const old = await c.query(
        'SELECT 1 FROM booking_operations WHERE actor_id=$1 AND command_id=$2 AND result IS NOT NULL',
        [actor.user.id, v.commandId],
      );
      return { userId: actor.user.id, replay: Boolean(old.rowCount) };
    });
    if (!replay && v.action !== 'CANCEL')
      await this.rateLimit('pm01-pack-write:' + userId, 40, 3600);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      if (actor.user.id !== userId) throw forbidden();
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `scb-booking-operation:${userId}:${v.commandId}`,
      ]);
      const hash = bookingHash({ op: 'market-pack', input: v });
      const prior = (
        await c.query(
          'SELECT request_hash,result FROM booking_operations WHERE actor_id=$1 AND command_id=$2',
          [userId, v.commandId],
        )
      ).rows[0];
      if (prior) {
        if (prior.request_hash !== hash || !prior.result?.packId)
          bookingFail('IDEMPOTENCY_CONFLICT', '操作编号已被使用');
        await this.ensureFreshSession(c, actor);
        return { packId: prior.result.packId as string };
      }
      const packId =
        v.action === 'CREATE' ? await create(c, userId, v.members) : await update(c, userId, v);
      await c.query(
        'INSERT INTO booking_operations(actor_id,command_id,request_hash,result) VALUES($1,$2,$3,$4::jsonb)',
        [userId, v.commandId, hash, JSON.stringify({ packId })],
      );
      await this.audit(c, userId, null, `PLAYER_PACK_${v.action}`, 'player_market_pack', packId, {
        commandId: v.commandId,
      });
      await this.ensureFreshSession(c, actor);
      return { packId };
    });
  }
}
