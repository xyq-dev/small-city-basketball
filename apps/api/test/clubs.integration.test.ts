import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { hashToken } from '../src/security.js';
import { ORIGIN, call, data, error, register } from './support.js';
import type { Api, User } from './support.js';
import { grant, participant, registrationDatabaseUrl, team } from './p03-support.js';
import type { Actor } from './p03-support.js';

type Club = { id: string; name: string; version: number; memberCount: number; official: unknown };
type Invitation = { token: string; expiresAt: string; version: number };
type Application = { id: string; status: string; memberName: string };
type Detail = {
  club: Club;
  applications: Application[];
  members: { memberName: string; isSelf: boolean }[];
};
const databaseUrl = registrationDatabaseUrl();
const resolve = '/v1/club-invitations/resolve';
const apply = '/v1/club-invitations/apply';
const clubPath = (id: string) => '/v1/clubs/' + id;
const command = (id: string, action: string) => '/v1/club-applications/' + id + '/' + action;
const name = '石鼓镇黄坡队';
describe('free clubs · isolated PostgreSQL', () => {
  let api: Api, owner: User, captain: Actor, player: Actor, other: Actor;
  beforeAll(async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      expect((await pool.query('SELECT current_database() AS name')).rows[0].name).toMatch(
        /^scb_test_[A-Za-z0-9_]+$/,
      );
      await migrate(pool);
    } finally {
      await pool.end();
    }
    api = await createApi({ databaseUrl, appOrigin: ORIGIN });
    owner = await register(api, 'club-owner');
    captain = await participant(api, 'club-cap');
    player = await participant(api, 'club-guest');
    other = await participant(api, 'club-other');
  });
  afterAll(async () => {
    if (api) {
      await api.app.close();
      await api.pool.end();
    }
  });
  const get = (user: Actor, path: string) => call(api, 'get', path, { cookie: user.cookie });
  const post = (user: Actor, path: string, body: object) =>
    call(api, 'post', path, { cookie: user.cookie, body });
  const create = async () =>
    data<Club>(await post(captain, '/v1/clubs', { name, clientRequestId: randomUUID() }), 201);
  const invite = async (club: Club) =>
    data<Invitation>(await post(captain, clubPath(club.id) + '/invite', { version: club.version }));
  const join = (token: string) => ({ token, memberName: '阿杰', clientRequestId: randomUUID() });
  test('concurrent creation grants no organizer privileges and never trusts owner id', async () => {
    const body = { name, clientRequestId: randomUUID() };
    error(await call(api, 'post', '/v1/clubs', { body }), 401);
    error(await post(captain, '/v1/clubs', { ...body, ownerId: other.id }), 422);
    const result = await Promise.all([
      post(captain, '/v1/clubs', body),
      post(captain, '/v1/clubs', body),
    ]);
    const first = data<Club>(result[0], 201);
    expect(first).toMatchObject({
      name,
      official: null,
      version: 1,
      memberCount: 1,
      pendingCount: 0,
      role: 'CAPTAIN',
      captainName: '篮球爱好者',
    });
    expect(data(result[1], 201)).toEqual(first);
    error(await post(captain, '/v1/clubs', { ...body, name: '另一队' }), 409);
    expect(
      (
        await api.pool.query('SELECT id FROM audit_logs WHERE action=$1 AND resource_id=$2', [
          'club.create',
          first.id,
        ])
      ).rowCount,
    ).toBe(1);
    expect(
      (await api.pool.query('SELECT 1 FROM team_access_grants WHERE user_id=$1', [captain.id]))
        .rowCount,
    ).toBe(0);
    error(await get(owner, clubPath(first.id)), 404);
    error(await post(player, clubPath(first.id) + '/settings', { version: 1, name }), 404);
    const updated = data<Club>(
      await post(captain, clubPath(first.id) + '/settings', {
        version: 1,
        name: '新黄坡队',
        region: '石鼓镇',
        tone: 'red',
      }),
    );
    expect(updated).toMatchObject({ version: 2, name: '新黄坡队', region: '石鼓镇', tone: 'red' });
    error(await post(captain, clubPath(first.id) + '/settings', { version: 1, name }), 409);
  });
  test('one active team code, seven days, no plaintext readback, old and expired codes blocked', async () => {
    const c = await create(),
      path = clubPath(c.id);
    error(await post(other, path + '/invite', { version: 1 }), 404);
    const a = await invite(c);
    const row = (
      await api.pool.query(
        'SELECT invite_hash,extract(epoch FROM invite_expires_at-updated_at)::int AS ttl FROM clubs WHERE id=$1',
        [c.id],
      )
    ).rows[0];
    expect(row.invite_hash).toBe(hashToken(a.token));
    expect(row.ttl).toBe(7 * 86400);
    expect(data(await post(player, resolve, { token: a.token }))).toMatchObject({
      name,
      memberCount: 1,
      role: null,
      application: null,
    });
    const detail = data<Detail>(await get(captain, path));
    expect(detail.club).toMatchObject({ activeInviteUntil: a.expiresAt });
    expect(JSON.stringify(detail)).not.toContain(a.token);
    expect(JSON.stringify(detail)).not.toContain(row.invite_hash);
    const b = await invite(detail.club);
    expect(a.token).not.toBe(b.token);
    error(await post(captain, path + '/invite', { version: detail.club.version }), 409);
    error(await post(player, resolve, { token: a.token }), 404);
    error(await post(player, apply, join(a.token)), 404);
    await api.pool.query(
      "UPDATE clubs SET invite_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
      [c.id],
    );
    error(await post(player, resolve, { token: b.token }), 404);
    error(await post(player, apply, join(b.token)), 404);
  });
  test('application is private, both approval and replay grant exactly one informal membership', async () => {
    const c = await create(),
      path = clubPath(c.id);
    const inv = await invite(c),
      body = join(inv.token);
    error(await post(captain, apply, join(inv.token)), 409);
    const [a, b] = await Promise.all([post(player, apply, body), post(player, apply, body)]);
    const submitted = data<Application>(a);
    expect(data(b)).toEqual(submitted);
    expect(submitted.status).toBe('PENDING');
    expect(data(await post(player, apply, join(inv.token)))).toEqual(submitted);
    error(await post(player, apply, { ...body, memberName: '另一个称呼' }), 409);
    error(await get(player, path), 404);
    expect(data<Detail>(await get(captain, path)).applications).toEqual([submitted]);
    const endpoint = command(submitted.id, 'review');
    const decision = { decision: 'APPROVE' };
    error(await post(other, endpoint, decision), 404);
    error(await post(player, endpoint, decision), 404);
    error(await post(captain, command(submitted.id, 'withdraw'), {}), 404);
    const approved = data<Application>(await post(captain, endpoint, decision));
    expect(approved.status).toBe('APPROVED');
    expect(data(await post(captain, endpoint, decision))).toEqual(approved);
    expect(data(await post(player, apply, body))).toEqual(approved);
    error(await post(player, command(submitted.id, 'withdraw'), {}), 409);
    const pending = data<Application>(await post(other, apply, join(inv.token)));
    const detail = data<Detail>(await get(player, path));
    expect(detail.club).toMatchObject({
      role: 'MEMBER',
      pendingCount: 0,
      official: null,
      activeInviteUntil: null,
      memberCount: 2,
    });
    expect(detail.applications).toEqual([]);
    expect(detail.members[1]).toEqual({
      memberName: '阿杰',
      role: 'MEMBER',
      isSelf: true,
      membershipId: null,
    });
    expect(JSON.stringify(detail)).not.toContain(pending.id);
    expect(JSON.stringify(detail)).not.toContain(captain.id);
    expect(
      data<{ applications: Application[] }>(await get(player, '/v1/me/clubs')).applications,
    ).toContainEqual(approved);
    expect(
      (await api.pool.query('SELECT 1 FROM team_access_grants WHERE user_id=$1', [player.id]))
        .rowCount,
    ).toBe(0);
    expect(
      (await api.pool.query('SELECT 1 FROM roster_entries WHERE user_id=$1', [player.id])).rowCount,
    ).toBe(0);
    expect(
      (await api.pool.query('SELECT 1 FROM team_member_bindings WHERE user_id=$1', [player.id]))
        .rowCount,
    ).toBe(0);
  });
  test('only the captain can remove the specified current member, and a later rejoin is distinct', async () => {
    const c = await create(),
      path = clubPath(c.id),
      inv = await invite(c),
      body = join(inv.token);
    const a = data<Application>(await post(other, apply, body));
    const remove = '/members/' + a.id + '/remove';
    error(await post(captain, path + remove, {}), 409);
    await post(captain, command(a.id, 'review'), { decision: 'APPROVE' });
    expect(data<Detail>(await get(captain, path)).members[1]).toMatchObject({ membershipId: a.id });
    error(await post(captain, clubPath(randomUUID()) + remove, {}), 404);
    error(await post(other, path + remove, {}), 404);
    const outcome = data<Application>(await post(captain, path + remove, {}));
    expect(outcome.status).toBe('REMOVED');
    error(await get(other, path), 404);
    expect(data(await post(other, apply, body))).toEqual(outcome);
    const next = data<Application>(await post(other, apply, join(inv.token)));
    expect(next.id).not.toBe(a.id);
    expect(next.status).toBe('PENDING');
    expect(data(await post(captain, path + remove, {}))).toEqual(outcome);
    expect(data<Detail>(await get(captain, path)).applications).toEqual([next]);
  });
  test('withdrawal and decision serialize, superseded requests cannot reopen membership', async () => {
    const c = await create(),
      inv = await invite(c),
      body = join(inv.token);
    const a = data<Application>(await post(player, apply, body));
    const results = await Promise.all([
      post(player, command(a.id, 'withdraw'), {}),
      post(captain, command(a.id, 'review'), { decision: 'REJECT' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const old = data<Application>(await post(player, apply, body));
    expect(['WITHDRAWN', 'REJECTED']).toContain(old.status);
    const next = data<Application>(await post(player, apply, join(inv.token)));
    expect(next.id).not.toBe(a.id);
    expect(data(await post(player, apply, body))).toEqual(old);
    expect(data<Detail>(await get(captain, clubPath(c.id))).applications).toEqual([next]);
    expect(data<Application>(await post(player, command(next.id, 'withdraw'), {})).status).toEqual(
      'WITHDRAWN',
    );
    error(await post(captain, command(next.id, 'review'), { decision: 'APPROVE' }), 409);
  });
  test('official link requires a live matching grant and is hidden on revocation', async () => {
    const c = await create(),
      path = clubPath(c.id),
      official = await team(api, owner, '黄坡队');
    const link = { version: 1, orgId: owner.orgId, teamId: official.id };
    error(await post(captain, path + '/link', link), 404);
    await grant(api, owner, official, captain);
    error(await post(captain, path + '/link', { ...link, orgId: randomUUID() }), 404);
    const linked = data<Club>(await post(captain, path + '/link', link));
    expect(linked.official).toEqual({
      orgId: owner.orgId,
      teamId: official.id,
      teamName: official.name,
    });
    await grant(api, owner, official, captain, 'DISABLED');
    expect(data<Detail>(await get(captain, path)).club.official).toBeNull();
    error(await post(captain, path + '/link', { ...link, version: 2 }), 404);
  });
});
