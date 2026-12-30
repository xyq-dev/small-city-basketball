import { randomBytes, randomUUID } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';
import { Pool } from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { readRuntimeExpectations } from '../src/readiness.js';
import {
  call,
  createEvent,
  data,
  error,
  ORIGIN,
  register,
  testDatabaseUrl,
  type Api,
} from './support.js';
import { grant, participant, team } from './p03-support.js';

function syntheticNumber() {
  const prefix = '99000019950917001';
  const sum = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2].reduce(
    (s, w, i) => s + Number(prefix[i]) * w,
    0,
  );
  return prefix + '10X98765432'[sum % 11];
}

describe('ROSTER03 · two seasons, independent encrypted profile, restricted Word export', () => {
  // A dedicated disposable DB avoids sharing another suite's data key or touching existing roles.
  const db = 'scb_test_word_' + randomUUID().replaceAll('-', '');
  const role = 'word_' + randomUUID().replaceAll('-', '');
  const rawKey = randomBytes(32).toString('base64');
  let owner: Awaited<ReturnType<typeof register>>;
  let admin: Pool,
    ownerPool: Pool,
    api: Api,
    created = false,
    roleCreated = false;
  beforeAll(async () => {
    const base = new URL(testDatabaseUrl());
    admin = new Pool({ connectionString: base.toString() });
    await admin.query(`CREATE DATABASE "${db}"`);
    created = true;
    base.pathname = '/' + db;
    ownerPool = new Pool({ connectionString: base.toString() });
    expect((await migrate(ownerPool)).slice(-14)).toEqual([
      '065_roster_personal_words.sql',
      '066_clubs.sql',
      '067_display_profiles.sql',
      '068_club_member_avatars.sql',
      '069_roster_club_displays.sql',
      '070_fan_media_projects.sql',
      '071_fan_media_trash.sql',
      '072_fan_media_archive.sql',
      '073_event_channel_profiles.sql',
      '074_cloud_director_tests.sql',
      '075_organizer_workbench.sql',
      '076_yuwang02_official_tournament.sql',
      '077_schedule_notice.sql',
      '078_solo_live.sql',
    ]);
    expect(await migrate(ownerPool)).toEqual([]);
    const password = randomBytes(18).toString('base64url');
    await admin.query(
      `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`,
    );
    roleCreated = true;
    const { manifest } = await readRuntimeExpectations();
    const grants = [`GRANT USAGE ON SCHEMA public TO "${role}"`];
    for (const [name, rule] of Object.entries(manifest.tables)) {
      const rights = [...(rule.privileges as string[])];
      if (rule.updateColumns.length) rights.push(`UPDATE (${rule.updateColumns.join(',')})`);
      if (rule.selectColumns?.length) rights.push(`SELECT (${rule.selectColumns.join(',')})`);
      if (rights.length)
        grants.push(`GRANT ${rights.join(',')} ON TABLE public."${name}" TO "${role}"`);
    }
    await ownerPool.query(grants.join(';'));
    base.username = role;
    base.password = password;
    api = await createApi({
      databaseUrl: base.toString(),
      participantDataKey: rawKey,
      appOrigin: ORIGIN,
    });
    owner = await register({ ...api, pool: ownerPool }, 'word-owner');
  }, 90000);
  afterAll(async () => {
    await api?.app.close();
    await api?.pool.end();
    await ownerPool?.end();
    // Let Postgres drain closing clients. Force-disconnect can race pool.end()
    // and emit an idle socket error after all business assertions have passed.
    if (created) await admin.query(`DROP DATABASE "${db}"`);
    if (roleCreated) await admin.query(`DROP ROLE "${role}"`);
    await admin?.end();
  }, 60000);

  test('runtime can manage its own display identity and club without altering personal or official records', async () => {
    const player = await participant(api, 'display'),
      other = await participant(api, 'outsider');
    const path = '/v1/me/display-profile';
    const read = (cookie?: string) => call(api, 'get', path, { cookie });
    const post = (url: string, body: object, cookie = player.cookie) =>
      call(api, 'post', url, { cookie, body });
    const save = (body: object) => post(path, body);
    error(await read(), 401);
    const empty = { version: 0, nickname: null, avatar: null };
    expect(data(await read(player.cookie))).toEqual(empty);
    const avatar =
      'data:image/png;base64,' +
      (
        await sharp({ create: { width: 70, height: 60, channels: 3, background: '#ffaacc' } })
          .png()
          .toBuffer()
      ).toString('base64');
    error(await save({ ...empty, userId: other.id }), 422);
    error(await save({ ...empty, nickname: 'a'.repeat(17) }), 422);
    error(await save({ ...empty, avatar: 'data:image/png;base64,' + 'a'.repeat(370000) }), 413);
    const saved = data<{ avatar: string }>(
      await save({ nickname: '黄坡队长', version: 0, avatar }),
    );
    expect(saved.avatar).toMatch(/^data:image\/jpeg;base64,/);
    expect(data(await read(player.cookie))).toEqual(saved);
    expect(data(await read(other.cookie))).toEqual(empty);
    error(await save(empty), 409);
    expect(data(await save({ version: 1, nickname: '队长' }))).toEqual({
      ...saved,
      version: 2,
      nickname: '队长',
    });
    const club = data<{ id: string }>(
      await post('/v1/clubs', { name: '石鼓镇黄坡队', clientRequestId: randomUUID() }),
      201,
    );
    expect(club).toMatchObject({ captainName: '队长', role: 'CAPTAIN', official: null });
    const invite = data<{ token: string }>(
      await post('/v1/clubs/' + club.id + '/invite', { version: 1 }),
    );
    const qr = '/v1/club-invitations/qrcode',
      request = { token: invite.token, envVersion: 'trial' };
    error(await post(qr, request, other.cookie), 403);
    error(await post(qr, request), 503);
    const result = await post(
      '/v1/club-invitations/apply',
      { token: invite.token, memberName: '测试队员', clientRequestId: randomUUID() },
      other.cookie,
    );
    const applied = data<{ id: string }>(result);
    data(await post('/v1/club-applications/' + applied.id + '/review', { decision: 'APPROVE' }));
    expect(data(await save({ ...empty, version: 2 }))).toEqual({ ...empty, version: 3 });
    expect(
      (
        await ownerPool.query('SELECT 1 FROM roster_personal_profiles WHERE user_id=$1', [
          player.id,
        ])
      ).rowCount,
    ).toBe(0);
  });

  test('TEAM04 scopes sealed roster names and portraits to a single current admission, independently of WeChat', async () => {
    const captain = await participant(api, 'team04-leader');
    const player = await participant(api, 'team04-player');
    const send = (url: string, cookie: string, body: object = {}) =>
      call(api, 'post', url, { cookie, body });
    const create = async (name: string) =>
      data<{ id: string }>(
        await send('/v1/clubs', captain.cookie, { name, clientRequestId: randomUUID() }),
        201,
      ).id;
    const first = await create('测试甲队'),
      second = await create('测试乙队');
    const path = '/v1/clubs/' + first;
    const list = (cookie: string, clubId = first) =>
      call(api, 'get', '/v1/clubs/' + clubId + '/roster-members', { cookie });
    const card = '/v1/me/roster-personal/card',
      share = '/v1/me/roster-personal/team-display';
    const portrait = async (background: string) =>
      (
        await sharp({ create: { width: 100, height: 130, channels: 3, background } })
          .png()
          .toBuffer()
      ).toString('base64');
    const form = {
      playerName: '档案甲',
      position: 'PG',
      heightCm: 183,
      weightKg: 70,
      registeredPlace: '私有户籍',
      ancestralPlace: '私有祖籍',
      workplace: '私有单位',
      hometownScope: 'OTHER',
      identityNumber: syntheticNumber(),
      imageBase64: await portrait('red'),
      profileConsent: true,
      profileVersion: 0,
    };
    const club = {
      clubId: first,
      membershipId: first,
      kind: 'REGULAR',
      jerseyNumber: '32',
      showInTeam: true,
    };
    data(await send(card, captain.cookie, { ...form, club }));
    data(
      await send(card, player.cookie, {
        ...form,
        playerName: '档案乙',
        imageBase64: await portrait('blue'),
      }),
    );
    const token = data<{ token: string }>(
      await send(path + '/invite', captain.cookie, { version: 1 }),
    ).token;
    data(
      await send('/v1/me/display-profile', player.cookie, {
        nickname: '微信代号',
        avatar: 'data:image/png;base64,' + form.imageBase64,
        version: 0,
      }),
    );
    const apply = async () =>
      data<{ id: string }>(
        await send('/v1/club-invitations/apply', player.cookie, {
          token,
          memberName: '入队称呼',
          avatarProfileVersion: 1,
          clientRequestId: randomUUID(),
        }),
      ).id;
    const approve = async (id: string) =>
      data(
        await send('/v1/club-applications/' + id + '/review', captain.cookie, {
          decision: 'APPROVE',
        }),
      );
    const id = await apply();
    const choice = { clubId: first, membershipId: id, profileVersion: 1, visible: true };
    error(await list(player.cookie), 404);
    error(await send(share, player.cookie, choice), 404);
    await approve(id);
    error(await list(owner.cookie), 404);
    error(await list(player.cookie, second), 404);
    error(await send(share, captain.cookie, choice), 404);
    error(await send(share, player.cookie, { ...choice, visible: 'yes' }), 422);
    error(await send(share, player.cookie, { ...choice, avatar: form.imageBase64 }), 422);
    const consent = async () =>
      (
        await ownerPool.query(
          'SELECT consent_at::text AS original FROM roster_personal_profiles WHERE user_id=$1',
          [player.id],
        )
      ).rows[0].original;
    const originalConsent = await consent();
    const oldList = async () =>
      (await call(api, 'get', path + '/members', { cookie: player.cookie })).body.data;
    expect((await oldList()).members[1].avatar).toBeTruthy();
    const before = (await list(player.cookie)).body.data;
    expect(before.members[1]).toMatchObject({ memberName: '入队称呼', avatar: null });
    expect(before.profileSharing).toEqual({
      membershipId: id,
      profileVersion: 1,
      hasProfile: true,
      enabled: false,
    });
    expect(data(await send(share, player.cookie, choice))).toEqual({
      enabled: true,
      profileVersion: 2,
    });
    error(await send(share, player.cookie, choice), 409);
    error(await send(share, player.cookie, { ...choice, profileVersion: 2 }), 409);
    expect(await consent()).toBe(originalConsent);
    expect((await oldList()).members[1].avatar).toBeNull();
    error(
      await send(path + '/member-avatar', player.cookie, {
        visible: true,
        profileVersion: 1,
        membershipId: id,
        expectedRevision: 1,
      }),
      409,
    );
    for (const cookie of [captain.cookie, player.cookie]) {
      const response = await list(cookie);
      expect(response.headers['cache-control']).toBe('no-store');
      const { members } = response.body.data;
      expect(members).toMatchObject([
        { role: 'CAPTAIN', memberName: '档案甲' },
        {
          role: 'MEMBER',
          memberName: '档案乙',
          membershipId: cookie === captain.cookie ? id : null,
        },
      ]);
      for (const [index, m] of members.entries()) {
        const thumb = Buffer.from(m.avatar.split(',')[1], 'base64');
        expect(thumb.length).toBeLessThanOrEqual(8192);
        expect(await sharp(thumb).metadata()).toMatchObject({
          width: 88,
          height: 88,
          format: 'jpeg',
        });
        expect((await sharp(thumb).stats()).dominant[index ? 'b' : 'r']).toBeGreaterThan(220);
      }
      for (const value of [
        form.identityNumber,
        form.workplace,
        form.registeredPlace,
        form.ancestralPlace,
        player.id,
        captain.id,
        '微信代号',
        'imageBase64',
        form.imageBase64,
      ])
        expect(JSON.stringify(response.body)).not.toContain(value);
    }
    for (const url of [path, path + '/members', '/v1/me/clubs'])
      expect(
        JSON.stringify((await call(api, 'get', url, { cookie: captain.cookie })).body),
      ).not.toContain('档案乙');
    const stored = async () =>
      (
        await ownerPool.query(
          'SELECT club_displays FROM roster_personal_profiles WHERE user_id=$1',
          [player.id],
        )
      ).rows[0].club_displays;
    const sealed = (await stored())[id];
    expect(sealed).toMatch(/^pm1\./);
    expect(sealed).not.toContain('档案乙');
    expect((await list(captain.cookie, second)).body.data.members[0].avatar).toBeNull();
    const another = { clubId: second, membershipId: second, visible: true, profileVersion: 1 };
    data(await send(share, captain.cookie, another));
    expect((await list(captain.cookie, second)).body.data.members[0].memberName).toBe('档案甲');
    const update = { ...form, imageBase64: '', identityNumber: '', club, profileVersion: 2 };
    data(await send(card, captain.cookie, update));
    expect((await list(captain.cookie, second)).body.data.members[0].memberName).toBe('档案甲');
    data(
      await send(card, captain.cookie, {
        ...update,
        profileVersion: 3,
        playerName: '新档案甲',
        imageBase64: await portrait('orange'),
      }),
    );
    expect((await list(player.cookie)).body.data.members[0].memberName).toBe('新档案甲');
    expect((await list(captain.cookie, second)).body.data.members[0].avatar).toBeNull();
    data(await send(share, player.cookie, { ...choice, visible: false, profileVersion: 2 }));
    expect(await stored()).toBeNull();
    expect(await consent()).toBe(originalConsent);
    expect((await list(captain.cookie)).body.data.members[1]).toMatchObject({
      memberName: '入队称呼',
      avatar: null,
    });
    data(await send(share, player.cookie, { ...choice, profileVersion: 3 }));
    data(await send(path + '/members/' + id + '/remove', captain.cookie));
    error(await list(player.cookie), 404);
    const next = await apply();
    await approve(next);
    expect((await list(captain.cookie)).body.data.members[1].avatar).toBeNull();
    error(await send(share, player.cookie, { ...choice, profileVersion: 4 }), 404);
    data(await send(share, player.cookie, { ...choice, membershipId: next, profileVersion: 4 }));
    data(await send('/v1/me/roster-personal/forget', player.cookie, { profileVersion: 5 }));
    expect(await stored()).toBeNull();
    expect((await list(captain.cookie)).body.data.members[1].avatar).toBeNull();
  }, 60000);

  test('ROSTER04 confirms a linked private card and preserves submitted players on a late header correction', async () => {
    const captain = await participant(api, 'intake-captain'),
      player = await participant(api, 'intake-team'),
      legacy = await participant(api, 'intake-legacy');
    const send = (url: string, cookie: string, body: object = {}) =>
      call(api, 'post', url, { cookie, body });
    const read = (url: string, cookie = player.cookie) => call(api, 'get', url, { cookie });
    const official = await team(api, owner, 'intake-team', captain);
    const club = data<{ id: string }>(
      await send('/v1/clubs', captain.cookie, { name: '合成社区', clientRequestId: randomUUID() }),
      201,
    );
    const clubPath = '/v1/clubs/' + club.id;
    const linked = data<{ version: number }>(
      await send(clubPath + '/link', captain.cookie, {
        version: 1,
        orgId: owner.orgId,
        teamId: official.id,
      }),
    );
    const invite = data<{ token: string }>(
      await send(clubPath + '/invite', captain.cookie, { version: linked.version }),
    );
    const applyClub = async () =>
      data<{ id: string }>(
        await send('/v1/club-invitations/apply', player.cookie, {
          token: invite.token,
          memberName: '球员代号',
          clientRequestId: randomUUID(),
        }),
      );
    const membership = await applyClub();
    const card = '/v1/me/roster-personal/card';
    error(await call(api, 'get', card, {}), 401);
    const imageBase64 = (
      await sharp({ create: { width: 90, height: 120, channels: 3, background: 'white' } })
        .png()
        .toBuffer()
    ).toString('base64');
    const form = {
      playerName: '合成球员',
      position: 'SF',
      heightCm: 178,
      weightKg: 71,
      registeredPlace: '合成户籍',
      ancestralPlace: '合成祖籍',
      workplace: '合成现居',
      hometownScope: 'OTHER',
    };
    const draft = {
      ...form,
      profileVersion: 0,
      profileConsent: true,
      identityNumber: syntheticNumber(),
      imageBase64,
      club: { clubId: club.id, membershipId: membership.id, kind: 'FOREIGN', jerseyNumber: '0' },
    };
    error(await send(card, player.cookie, draft), 409);
    const approveClub = async (id: string) =>
      data(
        await send('/v1/club-applications/' + id + '/review', captain.cookie, {
          decision: 'APPROVE',
        }),
      );
    await approveClub(membership.id);
    const saved = await send(card, player.cookie, draft);
    expect(data(saved)).toMatchObject({ profileSaved: true, profileVersion: 1 });
    const own = await read(card);
    expect(own.headers['cache-control']).toBe('no-store');
    expect(own.body.data.clubs).toMatchObject([
      { id: club.id, jerseyNumber: '0', kind: 'FOREIGN' },
    ]);
    expect(JSON.stringify(own.body)).not.toContain(draft.identityNumber);
    expect((await read(card, captain.cookie)).body.data).toMatchObject({
      hasProfile: false,
      imageBase64: '',
      playerName: '',
    });
    expect(JSON.stringify((await read(clubPath, captain.cookie)).body)).not.toContain(
      form.workplace,
    );
    error(await send(card, player.cookie, draft), 409);

    const eventId = (await createEvent(api, owner, '合成报名测试赛')).id;
    const base = '/v1/orgs/' + owner.orgId + '/teams/' + official.id + '/events/' + eventId;
    const sheet = base + '/roster-sheet';
    data(
      await send('/v1/orgs/' + owner.orgId + '/events/' + eventId + '/roster-rule', owner.cookie, {
        maxForeignPlayers: 2,
      }),
    );
    const { token } = data<{ token: string }>(
      await send(base + '/roster-invites', captain.cookie, { maxUses: 12, expiresInHours: 24 }),
      201,
    );
    const join = async (cookie: string) => {
      const { application } = data<{ application: { id: string } }>(
        await send('/v1/roster-applications', cookie, {
          token,
          displayName: '合成报名',
          clientRequestId: randomUUID(),
        }),
        201,
      );
      data(
        await send(base + '/roster-applications/' + application.id + '/review', captain.cookie, {
          decision: 'APPROVED',
          reason: '确认同队',
          expectedVersion: 1,
        }),
      );
      return application.id;
    };
    const app = await join(player.cookie);
    const personal = '/v1/me/roster-applications/' + app + '/personal';
    expect((await read(personal)).body.data).toMatchObject({
      source: 'PROFILE',
      jerseyNumber: '0',
      kind: 'FOREIGN',
    });
    error(await read(personal, captain.cookie), 404);
    const entry = data<{ id: string }>(
      await send(personal, player.cookie, {
        ...form,
        identityNumber: '',
        imageBase64: '',
        profileVersion: 1,
        version: 0,
        jerseyNumber: '0',
        kind: 'FOREIGN',
        registrationConsent: true,
        albumConsent: true,
        saveProfile: true,
      }),
    );
    const entryPath = base + '/roster-entries/' + entry.id;
    data(
      await send(entryPath + '/kind', captain.cookie, { kind: 'FOREIGN', reason: '资料已核对' }),
    );
    expect((await read(card)).body.data.clubs[0].jerseyNumber).toBe('0');

    const otherApp = await join(legacy.cookie);
    const old = data<{ id: string }>(
      await send('/v1/me/roster-profile', legacy.cookie, {
        applicationId: otherApp,
        playerName: '旧版队员',
        jerseyNumber: '32',
        position: 'PG',
        kind: 'REGULAR',
        heightCm: 182,
        weightKg: 80,
        albumConsent: true,
      }),
    );
    data(await send('/v1/me/roster-entries/' + old.id + '/avatar', legacy.cookie, { imageBase64 }));
    data(await send('/v1/me/roster-entries/' + old.id + '/submit', legacy.cookie));
    const header = {
      unitName: '合成参赛单位',
      leaderName: '甲队领队',
      leaderPhone: '00000000001',
      coachName: '甲队教练',
      assistantName: '甲队助教',
      liaisonName: '甲队联络员',
      liaisonPhone: '00000000002',
      jerseyColors: '白色 / 深蓝色',
      deadline: '2001-01-01',
    };
    data(await send(sheet, captain.cookie, header));
    expect((await read(personal)).body.data.deadlinePassed).toBe(true);
    for (const deadline of [null, '2099-12-31'])
      error(await send(sheet, captain.cookie, { ...header, deadline }), 409);
    error(await send(sheet + '/submit', captain.cookie), 422);
    error(await send(entryPath + '/return', captain.cookie), 409);
    data(await send(base + '/roster-entries/' + old.id + '/return', captain.cookie));
    error(await send('/v1/me/roster-entries/' + old.id + '/submit', legacy.cookie), 409);
    data(await send(base + '/roster-applications/' + otherApp + '/withdraw', captain.cookie));
    data(await send(sheet + '/submit', captain.cookie));
    data(await send(sheet + '/return', owner.cookie, { reason: '更正领队资料' }));
    expect((await read(personal)).body.data.status).toBe('SUBMITTED');
    data(await send(sheet, captain.cookie, { ...header, leaderName: '领队乙' }));
    data(await send(sheet + '/submit', captain.cookie));
    data(await send(sheet + '/lock', owner.cookie));
    const result = data<{ base64: string }>(
      await send(base + '/roster-words', captain.cookie, { format: 'bundle' }),
    );
    const bundle = unzipSync(Buffer.from(result.base64, 'base64'));
    const xml = strFromU8(unzipSync(bundle['球队报名表.docx']!)['word/document.xml']!);
    expect(xml).toContain('领队乙');
    expect(xml).toContain('合成球员#');
    expect(xml).not.toContain('旧版队员');

    data(await send(clubPath + '/members/' + membership.id + '/remove', captain.cookie));
    const rejoin = await applyClub();
    await approveClub(rejoin.id);
    expect((await read(card)).body.data.clubs[0]).toMatchObject({
      id: club.id,
      membershipId: rejoin.id,
      jerseyNumber: '',
    });
    error(
      await send(card, player.cookie, {
        ...draft,
        profileVersion: 2,
        identityNumber: '',
        imageBase64: '',
      }),
      409,
    );
    expect((await read(personal)).body.data).toMatchObject({ status: 'LOCKED', jerseyNumber: '0' });
  }, 60000);

  test('opt-in, return, re-use without re-upload, lock, revoke, erase and keep the original snapshot', async () => {
    const captain = await participant(api, 'word-captain'),
      p = await participant(api, 'word-player');
    const group = await team(api, owner, 'word-team', captain);
    const send = (path: string, cookie: string, body: object = {}) =>
      call(api, 'post', path, { cookie, body });
    const read = (path: string, cookie = p.cookie) => call(api, 'get', path, { cookie });
    const base = (id: string) => `/v1/orgs/${owner.orgId}/teams/${group.id}/events/${id}`;
    async function begin(title: string) {
      const ev = (await createEvent(api, owner, title)).id,
        path = base(ev);
      data(
        await send(`/v1/orgs/${owner.orgId}/events/${ev}/roster-rule`, owner.cookie, {
          maxForeignPlayers: 2,
        }),
      );
      const { token } = data<{ token: string }>(
        await send(path + '/roster-invites', captain.cookie, { maxUses: 12, expiresInHours: 24 }),
        201,
      );
      return { path, token };
    }
    async function join({ path, token }: { path: string; token: string }) {
      const { application } = data<{ application: { id: string } }>(
        await send('/v1/roster-applications', p.cookie, {
          token,
          displayName: '球员代号',
          clientRequestId: randomUUID(),
        }),
        201,
      );
      const personal = `/v1/me/roster-applications/${application.id}/personal`;
      error(await read(personal), 404);
      data(
        await send(path + '/roster-applications/' + application.id + '/review', captain.cookie, {
          decision: 'APPROVED',
          reason: '同队申请',
          expectedVersion: 1,
        }),
      );
      error(await read(personal, captain.cookie), 404);
      return personal;
    }
    const first = await begin('合成首届'),
      personal = await join(first);
    const id = syntheticNumber();
    const input = {
      version: 0,
      profileVersion: 0,
      identityNumber: id,
      kind: 'FOREIGN',
      position: 'SG',
      playerName: '测试本名',
      jerseyNumber: '0',
      heightCm: 183,
      weightKg: 70,
      registeredPlace: '合成户籍',
      ancestralPlace: '合成祖籍',
      workplace: '合成现居',
      remarks: '首届备注',
      hometownScope: 'MAOMING',
      registrationConsent: true,
      albumConsent: true,
      saveProfile: true,
      // Incompressible synthetic RGB keeps the PNG just below 2 MB, so this
      // exercises the full JSON upload and the larger re-use response.
      imageBase64: (
        await sharp(randomBytes(750 * 880 * 3), { raw: { width: 750, height: 880, channels: 3 } })
          .png()
          .toBuffer()
      ).toString('base64'),
    };
    const bytes = Buffer.from(input.imageBase64, 'base64').length;
    expect(bytes).toBeGreaterThan(1_970_000);
    expect(bytes).toBeLessThanOrEqual(2_000_000);
    const missing = '/v1/me/roster-applications/00000000-0000-4000-8000-000000000019/personal';
    error(await read(missing, owner.cookie), 404);
    error(await send(missing, owner.cookie, { imageBase64: 'A'.repeat(2_666_668) }), 404);
    expect((await read(personal)).body.data.source).toBe('NEW');
    error(await send(personal, p.cookie, { ...input, albumConsent: false }), 422);
    error(await send(personal, p.cookie, { ...input, jerseyNumber: '30' }), 422);
    expect((await read('/v1/me/roster-personal')).body.data.hasProfile).toBe(false);
    const entry = data<{ id: string }>(await send(personal, p.cookie, input));
    const detail = await read(personal);
    expect(detail.body.data).toMatchObject({
      source: 'ENTRY',
      profileVersion: 1,
      hasProfile: true,
    });
    expect(JSON.stringify(detail.body)).not.toContain(id);
    const info = await sharp(Buffer.from(detail.body.data.imageBase64, 'base64')).metadata();
    expect(info.width! * 4).toBe(info.height! * 3);
    expect(info.exif).toBeUndefined();
    const board = await read(first.path + '/roster', captain.cookie);
    expect(board.body.data.entries[0].marker).toBe('*');
    expect(JSON.stringify(board.body)).not.toContain(id);
    expect(JSON.stringify(board.body)).not.toContain(input.workplace);
    const word = first.path + '/roster-words',
      bundle = { format: 'bundle' };
    error(await send(word, captain.cookie, bundle), 409);
    const playerPath = first.path + '/roster-entries/' + entry.id;
    data(
      await send(playerPath + '/local-qualification', owner.cookie, {
        decision: 'APPROVED',
        basis: '测试核验',
      }),
    );
    data(await send(playerPath + '/return', captain.cookie));
    error(await send('/v1/me/roster-entries/' + entry.id + '/submit', p.cookie), 409);
    const returned = (await read(personal)).body.data;
    const reuse = {
      ...input,
      identityNumber: '',
      imageBase64: '',
      profileVersion: 1,
      saveProfile: false,
    };
    data(await send(personal, p.cookie, { ...reuse, version: returned.version }));
    expect(
      (
        await ownerPool.query('SELECT status FROM roster_local_qualifications WHERE entry_id=$1', [
          entry.id,
        ])
      ).rows,
    ).toEqual([{ status: 'REVOKED' }]);
    error(
      await send(playerPath + '/kind', captain.cookie, { kind: 'REGULAR', reason: '检查号段' }),
      422,
    );
    data(await send(playerPath + '/kind', captain.cookie, { kind: 'FOREIGN', reason: '已核定' }));
    const header = {
      unitName: '合成村民委员会',
      leaderName: '合成领队',
      leaderPhone: '00000000001',
      coachName: '合成教练',
      assistantName: '助教',
      liaisonName: '合成联络员',
      liaisonPhone: '00000000002',
      jerseyColors: '白色 / 蓝色',
      deadline: '2027-12-22',
    };
    const sheet = first.path + '/roster-sheet';
    data(await send(sheet, captain.cookie, header));
    data(await send(sheet + '/submit', captain.cookie));
    error(await send(playerPath + '/return', captain.cookie), 409);
    data(await send(sheet + '/lock', owner.cookie));
    error(await send(word, p.cookie, bundle), 404);
    error(await send(word, owner.cookie, bundle), 404);
    const download = async () => {
      const res = await send(word, captain.cookie, bundle);
      expect(res.headers['cache-control']).toBe('no-store');
      const output = data<{ base64: string }>(res);
      const pack = unzipSync(Buffer.from(output.base64, 'base64'));
      const signup = unzipSync(pack['球队报名表.docx']!),
        album = unzipSync(pack['运动员相册.docx']!);
      const xml = strFromU8(signup['word/document.xml']!),
        page = strFromU8(album['word/document.xml']!);
      expect(xml).toContain(id);
      expect(xml).toContain('首届备注');
      expect(xml).toContain('12月22日');
      expect(page).not.toContain(id);
      expect(page).not.toContain(header.leaderPhone);
      expect(page).toContain('测试本名*');
      expect(xml).toContain('测试本名*');
      expect(Object.keys(album).filter((k) => k.startsWith('word/media/'))).toHaveLength(1);
      return xml;
    };
    const initial = await download();
    const second = await begin('合成下届');
    const previous = (await read(second.path + '/roster', captain.cookie)).body.data
      .previousPlayers;
    expect(previous).toEqual([{ entryId: entry.id, displayName: '球员代号', selected: false }]);
    data(await send(second.path + '/roster-candidates', captain.cookie, { entryIds: [entry.id] }));
    const draft = (await read(second.path + '/roster', captain.cookie)).body.data;
    expect(draft.entries).toHaveLength(0);
    expect(draft.previousPlayers[0].selected).toBe(true);
    const personal2 = await join(second);
    const next = (await read(personal2)).body.data;
    expect(next).toMatchObject({
      source: 'PROFILE',
      imageBase64: detail.body.data.imageBase64,
      remarks: '',
      jerseyNumber: '',
      profileVersion: 1,
    });
    expect(JSON.stringify(next)).not.toContain(id);
    const entry2 = data<{ id: string }>(
      await send(personal2, p.cookie, {
        ...reuse,
        saveProfile: true,
        remarks: '本届备注',
        workplace: '新住址',
        kind: 'REGULAR',
        jerseyNumber: '32',
      }),
    );
    const forget = '/v1/me/roster-personal/forget';
    error(await send(forget, p.cookie, { profileVersion: 1 }), 409);
    data(await send(forget, p.cookie, { profileVersion: 2 }));
    expect((await read('/v1/me/roster-personal')).body.data.hasProfile).toBe(false);
    expect((await read(personal)).body.data.workplace).toBe(input.workplace);
    expect((await read(personal2)).body.data.workplace).toBe('新住址');
    expect(await download()).toBe(initial);
    expect(
      (
        await ownerPool.query(
          'SELECT payload_ciphertext FROM roster_personal_profiles WHERE user_id=$1',
          [p.id],
        )
      ).rows[0].payload_ciphertext,
    ).toBeNull();
    const removal = second.path + '/roster-applications/' + personal2.split('/')[4] + '/withdraw';
    error(await send(removal, captain.cookie), 409);
    data(await send(second.path + '/roster-entries/' + entry2.id + '/return', captain.cookie));
    error(await send(removal, p.cookie), 404);
    data(await send(removal, captain.cookie));
    error(await read(personal2), 404);
    expect((await read(second.path + '/roster', captain.cookie)).body.data.entries).toEqual([]);
    const reapply = await join(second);
    expect((await read(reapply)).body.data.source).toBe('NEW');
    data(await send(reapply, p.cookie, { ...input, saveProfile: false, profileVersion: 3 }));
    expect((await read('/v1/me/roster-personal')).body.data.hasProfile).toBe(false);
    const later = await participant(api, 'later-manager');
    await grant(api, owner, group, later);
    error(await read(first.path + '/roster', later.cookie), 404);
    error(await send(first.path + '/roster-album', later.cookie), 404);
    error(await send(word, later.cookie, bundle), 404);
    await grant(api, owner, group, captain, 'DISABLED');
    error(await send(word, captain.cookie, bundle), 404);
    await grant(api, owner, group, captain, 'ACTIVE');
    error(await read(first.path + '/roster', captain.cookie), 404);
    error(await send(word, captain.cookie, bundle), 404);
  }, 90000);
});
