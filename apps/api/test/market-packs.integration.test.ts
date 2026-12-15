import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { expect, test } from 'vitest';
import { PlayerPackService } from '../src/player-booking/packs.js';
import { hashToken, newSessionToken } from '../src/security.js';
import { migrate } from '../src/database/migrate.js';
import { maintainPlatformOperator } from '../src/commerce/platform-operator.js';
import { ORIGIN, testDatabaseUrl } from './support.js';

test('PM01 packs bind each approved participant to immutable current terms before publication', async () => {
  const databaseUrl = testDatabaseUrl();
  const pool = new Pool({ connectionString: databaseUrl, max: 3 });
  const service = new PlayerPackService(pool, { databaseUrl, appOrigin: ORIGIN });
  async function actor() {
    const id = randomUUID(),
      email = id + '@example.test',
      token = newSessionToken();
    await pool.query(
      "INSERT INTO users(id,email,password_hash,display_name) VALUES($1,$2,repeat('x',100),'套餐样本')",
      [id, email],
    );
    await pool.query(
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(gen_random_uuid(),$1,$2,now()+interval '30 min')",
      [id, hashToken(token)],
    );
    return { id, email, cookie: 'scb.sid=' + token };
  }
  try {
    await migrate(pool);
    const reviewer = await actor(),
      viewer = await actor();
    await maintainPlatformOperator(pool, {
      email: reviewer.email,
      status: 'ACTIVE',
      reason: '合成套餐审核',
    });
    async function player() {
      const user = await actor(),
        profileId = randomUUID();
      await pool.query(
        `INSERT INTO booking_profiles(id,user_id,display_name,position,height_cm,city,bio,price_fen,status,reviewed_by,reviewed_at)
      VALUES($1,$2,'套餐控卫','PG',180,'样本城市','',15000,'APPROVED',$3,now())`,
        [profileId, user.id, reviewer.id],
      );
      return { ...user, offer: { profileId, profileVersion: 1, serviceFen: 12500 } };
    }
    const a = await player(),
      b = await player(),
      d = await player();
    const members = [a.offer, b.offer, d.offer];
    const create = { action: 'CREATE', members, commandId: randomUUID() };
    await expect(service.workspace(undefined)).rejects.toMatchObject({ status: 401 });
    await expect(service.command(viewer.cookie, create)).rejects.toMatchObject({ status: 403 });
    for (const invalid of [
      [a.offer],
      [a.offer, a.offer],
      [a.offer, { ...b.offer, approved: true }],
      [a.offer, { ...b.offer, serviceFen: 0 }],
      [a.offer, { ...b.offer, serviceFen: 15001 }],
      [a.offer, { ...b.offer, serviceFen: 1.5 }],
      [...members, ...members],
    ]) {
      await expect(
        service.command(a.cookie, { ...create, members: invalid }),
      ).rejects.toMatchObject({ status: 422 });
    }
    const [first, replay] = await Promise.all([
      service.command(a.cookie, create),
      service.command(a.cookie, create),
    ]);
    expect(replay).toEqual(first);
    const { packId } = first;
    await expect(
      service.command(a.cookie, { ...create, members: members.slice(0, 2) }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(
      service.command(b.cookie, {
        ...create,
        members: [...members].reverse(),
        commandId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'PACK_EXISTS' });
    const read = async (cookie: string, id = packId) =>
      (await service.workspace(cookie)).packs.find((p) => p.id === id);
    expect(await read(a.cookie)).toEqual({
      id: packId,
      status: 'OPEN',
      version: 1,
      owner: true,
      members: members.map((m, i) => ({ ...m, approved: i === 0 })),
    });
    expect(await read(b.cookie)).toMatchObject({ status: 'OPEN', owner: false });
    expect(await read(viewer.cookie)).toBeUndefined();
    const action = (expectedVersion: number, action = 'ACCEPT', id = packId) => ({
      packId: id,
      action,
      expectedVersion,
      commandId: randomUUID(),
    });
    await expect(service.command(viewer.cookie, action(1))).rejects.toMatchObject({ status: 404 });
    await expect(service.command(viewer.cookie, action(1, 'CANCEL'))).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.command(a.cookie, action(1))).rejects.toMatchObject({
      code: 'PACK_ALREADY_ACCEPTED',
    });
    await expect(
      pool.query(
        `UPDATE player_market_packs SET version=version+1,members=jsonb_set(members,'{0,serviceFen}','2') WHERE id=$1`,
        [packId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(`UPDATE player_market_packs SET version=version+1,status='ACTIVE' WHERE id=$1`, [
        packId,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    const race = await Promise.allSettled([
      service.command(b.cookie, action(1)),
      service.command(d.cookie, action(1)),
    ]);
    expect(race.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(race.find((x) => x.status === 'rejected')?.reason).toMatchObject({
      code: 'PACK_CHANGED',
    });
    expect(await read(viewer.cookie)).toBeUndefined();
    const last = race[0]?.status === 'fulfilled' ? d : b;
    const accept = action(2);
    expect(await service.command(last.cookie, accept)).toEqual(first);
    expect(await service.command(last.cookie, accept)).toEqual(first);
    expect(await read(viewer.cookie)).toEqual({
      id: packId,
      status: 'ACTIVE',
      version: 3,
      owner: false,
      members: members.map((m) => ({ ...m, approved: true })),
    });
    await service.command(b.cookie, action(3, 'CANCEL'));
    expect(await read(viewer.cookie)).toBeUndefined();
    await expect(service.command(a.cookie, action(4))).rejects.toMatchObject({
      code: 'PACK_CHANGED',
    });
    // Re-creating the same pair in either order must serialize on the shared players.
    const pair = { ...create, members: members.slice(0, 2), commandId: randomUUID() };
    const duplicate = await Promise.allSettled([
      service.command(a.cookie, pair),
      service.command(b.cookie, {
        ...pair,
        members: [...pair.members].reverse(),
        commandId: randomUUID(),
      }),
    ]);
    const created = duplicate.find((x) => x.status === 'fulfilled')!.value.packId;
    expect(duplicate.find((x) => x.status === 'rejected')?.reason).toMatchObject({
      code: 'PACK_EXISTS',
    });
    const pending = (
      await service.command(a.cookie, {
        ...pair,
        members: [a.offer, d.offer],
        commandId: randomUUID(),
      })
    ).packId;
    await service.command(
      duplicate[0]?.status === 'fulfilled' ? b.cookie : a.cookie,
      action(1, 'ACCEPT', created),
    );
    expect(await read(viewer.cookie, created)).toMatchObject({ status: 'ACTIVE' });
    await pool.query('UPDATE booking_profiles SET version=version+1,price_fen=14000 WHERE id=$1', [
      a.offer.profileId,
    ]);
    expect(await read(viewer.cookie, created)).toBeUndefined();
    expect(await read(a.cookie, pending)).toBeUndefined();
    await expect(service.command(d.cookie, action(1, 'ACCEPT', pending))).rejects.toMatchObject({
      code: 'MARKET_QUOTE_CHANGED',
    });
    await service.command(d.cookie, action(1, 'CANCEL', pending));
    await service.command(b.cookie, action(2, 'CANCEL', created));
    const revised = (
      await service.command(a.cookie, {
        ...pair,
        members: [{ ...a.offer, profileVersion: 2 }, b.offer],
        commandId: randomUUID(),
      })
    ).packId;
    await service.command(b.cookie, action(1, 'ACCEPT', revised));
    await pool.query(
      "UPDATE booking_profiles SET version=version+1,status='DISABLED' WHERE id=$1",
      [b.offer.profileId],
    );
    expect(await read(viewer.cookie, revised)).toBeUndefined();
    await service.command(b.cookie, action(2, 'CANCEL', revised));

    // The owner may propose at most ten simultaneous groups, including a full five.
    const lineup = [await player(), await player(), await player(), await player()];
    const propose = (bits: number) =>
      service.command(d.cookie, {
        ...create,
        commandId: randomUUID(),
        members: [d.offer, ...lineup.filter((_, i) => bits & (1 << i)).map((p) => p.offer)],
      });
    const full = await propose(15);
    for (const [i, member] of lineup.entries()) {
      expect(await read(viewer.cookie, full.packId)).toBeUndefined();
      await service.command(member.cookie, action(i + 1, 'ACCEPT', full.packId));
    }
    expect(await read(viewer.cookie, full.packId)).toMatchObject({ status: 'ACTIVE', version: 5 });
    for (let bits = 1; bits <= 9; bits++) await propose(bits);
    await expect(propose(10)).rejects.toMatchObject({ code: 'PACK_LIMIT' });
    await service.command(d.cookie, action(5, 'CANCEL', full.packId));
    await expect(propose(10)).resolves.toMatchObject({ packId: expect.any(String) });
  } finally {
    await pool.end();
  }
}, 90000);
