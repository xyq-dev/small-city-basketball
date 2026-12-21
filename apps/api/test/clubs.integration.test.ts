import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import sharp from 'sharp';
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

  describe('club member avatar consent', () => {
    type Directory = {
      club: Club;
      avatarSharing: { enabled: boolean; revision: number; membershipId: string | null };
      members: {
        memberName: string;
        role: string;
        isSelf: boolean;
        membershipId: string | null;
        avatar: string | null;
      }[];
    };
    const profilePath = '/v1/me/display-profile';
    const consent = (membershipId: string | null, expectedRevision = 0, profileVersion = 1) => ({
      membershipId,
      visible: true,
      expectedRevision,
      profileVersion,
    });
    const hide = (membershipId: string | null, expectedRevision: number) => ({
      membershipId,
      visible: false,
      expectedRevision,
      profileVersion: null,
    });
    async function profile(user: Actor, nickname: string, background: string, version = 0) {
      const image = await sharp({ create: { width: 160, height: 160, channels: 3, background } })
        .png()
        .toBuffer();
      return data<{ avatar: string; version: number }>(
        await post(user, profilePath, {
          nickname,
          avatar: 'data:image/png;base64,' + image.toString('base64'),
          version,
        }),
      );
    }
    async function setupClub(
      leader: Actor,
      member: Actor,
      creation: { name: string; clientRequestId: string; avatarProfileVersion?: number } = {
        name,
        clientRequestId: randomUUID(),
      },
    ) {
      const c = data<Club>(await post(leader, '/v1/clubs', creation), 201);
      const path = clubPath(c.id);
      const { token } = data<Invitation>(
        await post(leader, path + '/invite', { version: c.version }),
      );
      const request = async () => data<Application>(await post(member, apply, join(token))).id;
      const approve = async (id: string) =>
        data(await post(leader, command(id, 'review'), { decision: 'APPROVE' }));
      const list = async (viewer: Actor) => data<Directory>(await get(viewer, path + '/members'));
      return { path, token, request, approve, list, share: path + '/member-avatar' };
    }

    test('inline choices are scoped to the new membership and retries cannot undo hiding', async () => {
      const leader = await participant(api, 'inline-cap');
      const member = await participant(api, 'inline-player');
      await profile(leader, '队长', '#ff8800');
      await profile(member, '队员', '#224499');
      const creation = { name, clientRequestId: randomUUID() };
      const chosen = { avatarProfileVersion: 1 };
      const first = await setupClub(leader, member, { ...creation, ...chosen });
      const body = join(first.token);
      const pending = data<Application>(await post(member, apply, { ...body, ...chosen }));
      expect(pending.status).toBe('PENDING');
      error(await post(member, apply, join(first.token)), 409);
      expect(
        data(await post(member, apply, { ...body, ...chosen, clientRequestId: randomUUID() })),
      ).toEqual(pending);
      expect((await first.list(leader)).members).toHaveLength(1);
      error(await get(member, first.path + '/members'), 404);
      expect(JSON.stringify(data(await get(leader, first.path)))).not.toMatch(/avatar|data:image/i);
      await first.approve(pending.id);
      const shared = await first.list(member);
      expect(shared.avatarSharing).toEqual({
        enabled: true,
        revision: 1,
        membershipId: pending.id,
      });
      expect(shared.members.map((m) => m.avatar)).toEqual([
        expect.stringMatching(/^data:image\/jpeg/),
        expect.stringMatching(/^data:image\/jpeg/),
      ]);
      const second = await setupClub(leader, member);
      await second.approve(await second.request());
      expect((await second.list(member)).members.map((m) => m.avatar)).toEqual([null, null]);

      data(await post(leader, first.share, hide(null, 1)));
      data(await post(member, first.share, hide(pending.id, 1)));
      data(await post(leader, '/v1/clubs', { ...creation, ...chosen }), 201);
      data(await post(member, apply, { ...body, ...chosen }));
      error(await post(leader, '/v1/clubs', creation), 409);
      error(await post(member, apply, body), 409);
      expect((await first.list(leader)).members.map((m) => m.avatar)).toEqual([null, null]);
    });

    test('invalid, missing or stale profile choices leave no club or application behind', async () => {
      const leader = await participant(api, 'inline-stale');
      const member = await participant(api, 'inline-empty');
      await profile(leader, '队长', '#885533');
      const creation = { name, clientRequestId: randomUUID() };
      error(await post(leader, '/v1/clubs', { ...creation, avatarProfileVersion: 0 }), 422);
      error(await post(leader, '/v1/clubs', { ...creation, avatarProfileVersion: 2 }), 409);
      expect(data(await get(leader, '/v1/me/clubs'))).toMatchObject({ clubs: [] });
      const { token, path, approve, list } = await setupClub(leader, member, creation);
      const body = join(token);
      error(await post(member, apply, { ...body, avatarProfileVersion: '1' }), 422);
      error(await post(member, apply, { ...body, avatarProfileVersion: 1 }), 409);
      expect(data<Detail>(await get(leader, path)).applications).toEqual([]);
      await approve(data<Application>(await post(member, apply, body)).id);
      expect((await list(member)).avatarSharing).toMatchObject({ enabled: false, revision: 0 });
    });

    test('approval never substitutes an avatar changed while the application was pending', async () => {
      const leader = await participant(api, 'inline-wait');
      const member = await participant(api, 'inline-replace');
      await profile(member, '原头像', '#111155');
      const first = await setupClub(leader, member);
      const body = { ...join(first.token), avatarProfileVersion: 1 };
      const { id } = data<Application>(await post(member, apply, body));
      await profile(member, '新头像', '#dd5566', 1);
      const second = await setupClub(leader, member);
      const next = { ...join(second.token), avatarProfileVersion: 2 };
      await second.approve(data<Application>(await post(member, apply, next)).id);
      await first.approve(id);
      expect((await second.list(leader)).members[1]!.avatar).toBeTruthy();
      expect((await first.list(leader)).members[1]!.avatar).toBeNull();
    });

    test('only approved members see explicitly shared thumbnails, never original images or account IDs', async () => {
      const leader = await participant(api, 'avatar-cap');
      const member = await participant(api, 'avatar-player');
      const { path, token, request, approve, list, share } = await setupClub(leader, member);
      const leaderProfile = await profile(leader, '合成队长', '#ff8800');
      const memberProfile = await profile(member, '个人昵称', '#224499');
      const id = await request();
      error(await call(api, 'get', path + '/members'), 401);
      error(await call(api, 'post', share, { body: consent(null) }), 401);
      error(await get(member, path + '/members'), 404);
      error(await post(member, share, consent(id)), 404);
      await approve(id);
      const initial = await list(member);
      expect(initial.avatarSharing).toEqual({ enabled: false, revision: 0, membershipId: id });
      expect(initial.members).toEqual([
        {
          memberName: '合成队长',
          role: 'CAPTAIN',
          isSelf: false,
          membershipId: null,
          avatar: null,
        },
        { memberName: '阿杰', role: 'MEMBER', isSelf: true, membershipId: null, avatar: null },
      ]);
      error(await post(member, share, { ...consent(id), userId: leader.id }), 422);
      error(await post(leader, share, consent(id)), 409);
      error(await post(member, share, consent(null)), 409);
      expect(data(await post(leader, share, consent(null)))).toEqual({
        enabled: true,
        revision: 1,
        membershipId: null,
      });
      const leaderOnly = await list(member);
      expect(leaderOnly.members[0]!.avatar).toMatch(/^data:image\/jpeg;base64,\/9j\//);
      expect(leaderOnly.members[1]!.avatar).toBeNull();
      expect(data(await post(member, share, consent(id)))).toEqual({
        enabled: true,
        revision: 1,
        membershipId: id,
      });
      const shared = await list(leader);
      expect(shared.members[1]).toMatchObject({ membershipId: id, memberName: '阿杰' });
      for (const row of shared.members) {
        expect(row.avatar).toMatch(/^data:image\/jpeg;base64,\/9j\//);
        const jpeg = Buffer.from(row.avatar!.split(',')[1]!, 'base64');
        expect(jpeg.length).toBeLessThanOrEqual(8192);
        expect((await sharp(jpeg).metadata()).width).toBeLessThan(256);
      }
      expect(shared.members[0]!.avatar).not.toBe(shared.members[1]!.avatar);
      const combined = JSON.stringify([shared, await list(member)]);
      for (const value of [
        member.id,
        leader.id,
        leaderProfile.avatar,
        memberProfile.avatar,
        '个人昵称',
      ])
        expect(combined).not.toContain(value);
      for (const legacy of [
        data(await get(leader, path)),
        data(await get(member, '/v1/me/clubs')),
        data(await post(other, resolve, { token })),
      ])
        expect(JSON.stringify(legacy)).not.toContain('data:image/');
      data(await post(leader, share, hide(null, 1)));
      expect((await list(member)).members[0]!.avatar).toBeNull();
      expect((await list(leader)).members[1]!.avatar).toEqual(shared.members[1]!.avatar);
    });

    test('consent is version-bound and stale writes cannot undo a withdrawal or share a replacement', async () => {
      const leader = await participant(api, 'revoke-cap');
      const member = await participant(api, 'revoke-player');
      const { request, approve, list, share } = await setupClub(leader, member);
      const id = await request();
      await approve(id);
      error(await post(member, share, consent(id)), 409);
      await profile(member, '队友', '#334466');
      const attempts = await Promise.all([
        post(member, share, consent(id)),
        post(member, share, consent(id)),
      ]);
      expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(data(await post(member, share, hide(id, 1)))).toEqual({
        enabled: false,
        revision: 2,
        membershipId: id,
      });
      error(await post(member, share, consent(id)), 409);
      expect((await list(leader)).members[1]!.avatar).toBeNull();
      data(await post(member, share, consent(id, 2)));
      expect((await list(leader)).members[1]!.avatar).toBeTruthy();
      const replacement = await profile(member, '队友', '#ccaacc', 1);
      expect((await list(leader)).members[1]!.avatar).toBeNull();
      const { avatarSharing } = await list(member);
      expect(avatarSharing.enabled).toBe(false);
      error(await post(member, share, consent(id, avatarSharing.revision, 1)), 409);
      data(await post(member, share, consent(id, avatarSharing.revision, replacement.version)));
      expect((await list(leader)).members[1]!.avatar).toBeTruthy();
      data(
        await post(member, profilePath, {
          version: replacement.version,
          avatar: null,
          nickname: null,
        }),
      );
      expect((await list(leader)).members[1]!.avatar).toBeNull();
    });

    test('consent does not cross teams or survive removal and re-entry', async () => {
      const leader = await participant(api, 'rejoin-cap');
      const member = await participant(api, 'rejoin-player');
      const first = await setupClub(leader, member);
      const second = await setupClub(leader, member);
      const id = await first.request();
      await first.approve(id);
      await second.approve(await second.request());
      await profile(member, '队员', '#334488');
      await profile(leader, '队长', '#ee8844');
      data(await post(leader, first.share, consent(null)));
      data(await post(member, first.share, consent(id)));
      expect((await first.list(leader)).members.every((m) => m.avatar)).toBe(true);
      expect((await second.list(member)).members.map((m) => m.avatar)).toEqual([null, null]);
      error(await post(member, second.share, consent(id)), 409);
      data(await post(leader, first.path + '/members/' + id + '/remove', {}));
      error(await get(member, first.path + '/members'), 404);
      error(await post(member, first.share, hide(id, 1)), 404);
      const newId = await first.request();
      await first.approve(newId);
      expect((await first.list(member)).avatarSharing).toEqual({
        enabled: false,
        revision: 0,
        membershipId: newId,
      });
      error(await post(member, first.share, consent(id)), 409);
      expect((await first.list(leader)).members[1]!.avatar).toBeNull();
    });
  });
});
