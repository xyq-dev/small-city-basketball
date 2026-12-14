import { createHash, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Pool } from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { call, createEvent, data, error, membership, ORIGIN, register } from './support.js';
import type { Api, User } from './support.js';
import { grant, participant, registrationDatabaseUrl, team } from './p03-support.js';
import type { Actor } from './p03-support.js';

const databaseUrl = registrationDatabaseUrl();

describe('season roster on isolated PostgreSQL', () => {
  let api: Api;
  let owner: User;
  let reviewer: Actor;
  let captain: Actor;
  let player: Actor;
  let teammate: Actor;
  let outsider: User;
  let eventId: string;
  let teamId: string;
  let rosterTeam: Awaited<ReturnType<typeof team>>;

  beforeAll(async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      await migrate(pool);
    } finally {
      await pool.end();
    }
    api = await createApi({ databaseUrl, appOrigin: ORIGIN });
    owner = await register(api, 'roster-owner');
    outsider = await register(api, 'roster-outsider');
    reviewer = await participant(api, 'roster-reviewer');
    captain = await participant(api, 'roster-captain');
    player = await participant(api, 'roster-player');
    teammate = await participant(api, 'roster-teammate');
    await membership(
      api,
      owner,
      { ...reviewer, orgId: owner.orgId, email: reviewer.email },
      'ORG_ADMIN',
    );
    rosterTeam = await team(api, owner, 'roster', captain);
    teamId = rosterTeam.id;
    eventId = (await createEvent(api, owner, '合成本届')).id;
  }, 90000);

  afterAll(async () => {
    await api?.app.close();
    await api?.pool.end();
  });

  const roster = (suffix: string) =>
    `/v1/orgs/${owner.orgId}/teams/${teamId}/events/${eventId}${suffix}`;

  test('invite, review, foreign cap, lock and album', async () => {
    const denied = await call(
      api,
      'post',
      `/v1/orgs/${owner.orgId}/events/${eventId}/roster-rule`,
      {
        cookie: captain.cookie,
        body: { maxForeignPlayers: 1 },
      },
    );
    error(denied, 403);

    const issued = data<{ token: string; inviteId: string }>(
      await call(api, 'post', roster('/roster-invites'), {
        cookie: captain.cookie,
        body: { maxUses: 2, expiresInHours: 24 },
      }),
      201,
    );
    const summary = data<{ teamName: string; open: boolean; application: null }>(
      await call(api, 'post', '/v1/roster-invites/resolve', {
        cookie: player.cookie,
        body: { token: issued.token },
      }),
    );
    expect(summary.open).toBe(true);
    expect(summary.application).toBeNull();
    expect(JSON.stringify(summary)).not.toMatch(/phone|avatar|jersey/i);

    const requestId = randomUUID();
    const applied = data<{ application: { id: string; status: string } }>(
      await call(api, 'post', '/v1/roster-applications', {
        cookie: player.cookie,
        body: { token: issued.token, displayName: '合成球员', clientRequestId: requestId },
      }),
      201,
    );
    const replay = data<{ created: boolean }>(
      await call(api, 'post', '/v1/roster-applications', {
        cookie: player.cookie,
        body: { token: issued.token, displayName: '合成球员', clientRequestId: requestId },
      }),
      201,
    );
    expect(replay.created).toBe(false);
    const pendingOwn = data<{ status: string; entryId: string | null }>(
      await call(api, 'get', `/v1/me/roster-applications/${applied.application.id}`, {
        cookie: player.cookie,
      }),
    );
    expect(pendingOwn).toEqual({
      id: applied.application.id,
      status: 'PENDING',
      reviewReason: null,
      entryId: null,
      albumConsent: null,
    });
    error(
      await call(api, 'get', `/v1/me/roster-applications/${applied.application.id}`, {
        cookie: teammate.cookie,
      }),
      404,
    );
    data(
      await call(api, 'post', roster(`/roster-applications/${applied.application.id}/review`), {
        cookie: captain.cookie,
        body: { decision: 'APPROVED', reason: '确认是本队球员', expectedVersion: 1 },
      }),
    );

    const early = await call(api, 'post', '/v1/me/roster-profile', {
      cookie: player.cookie,
      body: profile(applied.application.id, '7', 'FOREIGN'),
    });
    expect(early.status).toBe(200);
    const entryId = data<{ id: string }>(early).id;
    const approvedOwn = data<{ status: string }>(
      await call(api, 'get', `/v1/me/roster-applications/${applied.application.id}`, {
        cookie: player.cookie,
      }),
    );
    expect(approvedOwn.status).toBe('APPROVED');
    const garbage = Buffer.alloc(64, 7).toString('base64');
    error(
      await call(api, 'post', `/v1/me/roster-entries/${entryId}/avatar`, {
        body: { imageBase64: garbage },
      }),
      401,
    );
    error(
      await call(api, 'post', `/v1/me/roster-entries/${entryId}/avatar`, {
        cookie: teammate.cookie,
        body: { imageBase64: garbage },
      }),
      404,
    );
    const portrait = await sharp({
      create: { width: 30, height: 40, channels: 3, background: '#224466' },
    })
      .jpeg()
      .toBuffer();
    const strangerPhoto = await call(api, 'post', `/v1/me/roster-entries/${entryId}/avatar`, {
      cookie: teammate.cookie,
      body: { imageBase64: portrait.toString('base64') },
    });
    error(strangerPhoto, 404);
    data(
      await call(api, 'post', `/v1/me/roster-entries/${entryId}/avatar`, {
        cookie: player.cookie,
        body: { imageBase64: portrait.toString('base64') },
      }),
    );
    const unset = await call(api, 'post', `/v1/me/roster-entries/${entryId}/submit`, {
      cookie: player.cookie,
    });
    error(unset, 422);
    expect(unset.body.error.code).toBe('FOREIGN_LIMIT_UNSET');

    data(
      await call(api, 'post', `/v1/orgs/${owner.orgId}/events/${eventId}/roster-rule`, {
        cookie: owner.cookie,
        body: { maxForeignPlayers: 1 },
      }),
    );
    data(
      await call(api, 'post', `/v1/me/roster-entries/${entryId}/submit`, { cookie: player.cookie }),
    );

    const secondRequest = randomUUID();
    const second = data<{ application: { id: string } }>(
      await call(api, 'post', '/v1/roster-applications', {
        cookie: teammate.cookie,
        body: { token: issued.token, displayName: '队友', clientRequestId: secondRequest },
      }),
      201,
    );
    data(
      await call(api, 'post', roster(`/roster-applications/${second.application.id}/review`), {
        cookie: captain.cookie,
        body: { decision: 'APPROVED', reason: '确认是本队球员', expectedVersion: 1 },
      }),
    );
    const mate = data<{ id: string }>(
      await call(api, 'post', '/v1/me/roster-profile', {
        cookie: teammate.cookie,
        body: profile(second.application.id, '00', 'FOREIGN'),
      }),
    );
    const over = await call(api, 'post', `/v1/me/roster-entries/${mate.id}/submit`, {
      cookie: teammate.cookie,
    });
    error(over, 422);
    expect(over.body.error.code).toBe('FOREIGN_LIMIT');
    const taken = await call(api, 'post', '/v1/me/roster-profile', {
      cookie: teammate.cookie,
      body: profile(second.application.id, '7', 'REGULAR'),
    });
    error(taken, 409);
    data(
      await call(api, 'post', '/v1/me/roster-profile', {
        cookie: teammate.cookie,
        body: profile(second.application.id, '00', 'REGULAR'),
      }),
    );
    data(
      await call(api, 'post', `/v1/me/roster-entries/${mate.id}/submit`, {
        cookie: teammate.cookie,
      }),
    );

    data(
      await call(api, 'post', roster(`/roster-entries/${entryId}/kind`), {
        cookie: captain.cookie,
        body: { kind: 'FOREIGN', reason: '核定为本届外援' },
      }),
    );
    data(
      await call(api, 'post', roster(`/roster-entries/${mate.id}/kind`), {
        cookie: captain.cookie,
        body: { kind: 'REGULAR', reason: '核定为普通球员' },
      }),
    );
    data(
      await call(api, 'post', roster('/roster-sheet'), {
        cookie: captain.cookie,
        body: {
          unitName: '合成单位',
          leaderName: '领队甲',
          coachName: '教练乙',
          liaisonName: '联络丙',
          liaisonPhone: '13800000000',
        },
      }),
    );
    data(await call(api, 'post', roster('/roster-sheet/submit'), { cookie: captain.cookie }));
    const selfLock = await call(api, 'post', roster('/roster-sheet/lock'), {
      cookie: captain.cookie,
    });
    error(selfLock, 403);
    data(
      await call(api, 'post', roster('/roster-sheet/return'), {
        cookie: reviewer.cookie,
        body: { reason: '请核对号码' },
      }),
    );
    data(
      await call(api, 'post', '/v1/me/roster-profile', {
        cookie: player.cookie,
        body: profile(applied.application.id, '8', 'FOREIGN'),
      }),
    );
    data(
      await call(api, 'post', `/v1/me/roster-entries/${entryId}/submit`, { cookie: player.cookie }),
    );
    data(await call(api, 'post', roster('/roster-sheet/submit'), { cookie: captain.cookie }));
    const locked = data<{ status: string }>(
      await call(api, 'post', roster('/roster-sheet/lock'), { cookie: reviewer.cookie }),
    );
    expect(locked.status).toBe('LOCKED');

    const album = data<{ token: string; pageCount: number }>(
      await call(api, 'post', roster('/roster-album'), { cookie: captain.cookie }),
    );
    expect(album.pageCount).toBe(1);
    const page = data<{ pngBase64: string }>(
      await call(api, 'post', '/v1/roster-exports/download', {
        cookie: captain.cookie,
        body: { token: album.token, page: 0 },
      }),
    );
    const png = Buffer.from(page.pngBase64, 'base64');
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    const meta = await sharp(png).metadata();
    expect(meta.width).toBe(2480);
    expect(meta.height).toBe(3508);
    const again = data<{ token: string }>(
      await call(api, 'post', roster('/roster-album'), { cookie: reviewer.cookie }),
    );
    const stale = await call(api, 'post', '/v1/roster-exports/download', {
      cookie: captain.cookie,
      body: { token: album.token, page: 0 },
    });
    error(stale, 404);
    data(
      await call(api, 'post', '/v1/roster-exports/download', {
        cookie: reviewer.cookie,
        body: { token: again.token, page: 0 },
      }),
    );
    const raced = await Promise.all([
      call(api, 'post', roster('/roster-album'), { cookie: captain.cookie }),
      call(api, 'post', roster('/roster-album'), { cookie: reviewer.cookie }),
    ]);
    const versions = raced
      .map((response) => data<{ version: number }>(response).version)
      .sort((left, right) => left - right);
    expect(new Set(versions).size).toBe(2);
    const hidden = await call(api, 'get', roster('/roster'), { cookie: outsider.cookie });
    error(hidden, 404);
    data(
      await call(api, 'post', roster(`/roster-invites/${issued.inviteId}/revoke`), {
        cookie: captain.cookie,
      }),
    );
    const closed = await call(api, 'post', '/v1/roster-applications', {
      cookie: outsider.cookie,
      body: { token: issued.token, displayName: '外人', clientRequestId: randomUUID() },
    });
    error(closed, 404);
  }, 180000);

  test('the last seat cannot be approved twice', async () => {
    const other = await team(api, owner, 'seats', captain);
    const issued = data<{ token: string }>(
      await call(
        api,
        'post',
        `/v1/orgs/${owner.orgId}/teams/${other.id}/events/${eventId}/roster-invites`,
        {
          cookie: captain.cookie,
          body: { maxUses: 1, expiresInHours: 2 },
        },
      ),
      201,
    );
    const first = await participant(api, 'seat-a');
    const second = await participant(api, 'seat-b');
    const one = data<{ application: { id: string } }>(
      await call(api, 'post', '/v1/roster-applications', {
        cookie: first.cookie,
        body: { token: issued.token, displayName: '甲', clientRequestId: randomUUID() },
      }),
      201,
    );
    const two = data<{ application: { id: string } }>(
      await call(api, 'post', '/v1/roster-applications', {
        cookie: second.cookie,
        body: { token: issued.token, displayName: '乙', clientRequestId: randomUUID() },
      }),
      201,
    );
    const reviews = await Promise.all(
      [one, two].map((item) =>
        call(
          api,
          'post',
          `/v1/orgs/${owner.orgId}/teams/${other.id}/events/${eventId}/roster-applications/${item.application.id}/review`,
          {
            cookie: captain.cookie,
            body: { decision: 'APPROVED', reason: '名额内通过', expectedVersion: 1 },
          },
        ),
      ),
    );
    const statuses = reviews.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409]);
  }, 60000);

  test('rejection, withheld consent and replaced invites are enforced', async () => {
    const squad = await team(api, owner, 'consent', captain);
    const event = (await createEvent(api, owner, '合成授权届')).id;
    const path = (suffix: string) =>
      `/v1/orgs/${owner.orgId}/teams/${squad.id}/events/${event}${suffix}`;
    const issued = data<{ token: string; inviteId: string }>(
      await call(api, 'post', path('/roster-invites'), {
        cookie: captain.cookie,
        body: { maxUses: 2, expiresInHours: 12 },
      }),
      201,
    );
    const applied = data<{ application: { id: string } }>(
      await call(api, 'post', '/v1/roster-applications', {
        cookie: player.cookie,
        body: { token: issued.token, displayName: '合成拒绝', clientRequestId: randomUUID() },
      }),
      201,
    );
    const rejected = data<{ status: string }>(
      await call(api, 'post', path(`/roster-applications/${applied.application.id}/review`), {
        cookie: captain.cookie,
        body: { decision: 'REJECTED', reason: '不是本队球员', expectedVersion: 1 },
      }),
    );
    expect(rejected.status).toBe('REJECTED');
    const own = data<{ status: string; reviewReason: string }>(
      await call(api, 'get', `/v1/me/roster-applications/${applied.application.id}`, {
        cookie: player.cookie,
      }),
    );
    expect(own).toMatchObject({ status: 'REJECTED', reviewReason: '不是本队球员' });
    const listed = data<Array<{ id: string; status: string; reviewReason: string }>>(
      await call(api, 'get', '/v1/me/roster-applications', { cookie: player.cookie }),
    );
    expect(
      listed.some(
        (row) =>
          row.id === applied.application.id &&
          row.status === 'REJECTED' &&
          row.reviewReason === '不是本队球员',
      ),
    ).toBe(true);
    const captainListed = data<Array<{ id: string }>>(
      await call(api, 'get', '/v1/me/roster-applications', { cookie: captain.cookie }),
    );
    expect(captainListed.some((row) => row.id === applied.application.id)).toBe(false);
    const restored = data<{
      open: boolean;
      application: { id: string; status: string; reviewReason: string } | null;
    }>(
      await call(api, 'post', '/v1/roster-invites/resolve', {
        cookie: player.cookie,
        body: { token: issued.token },
      }),
    );
    expect(restored.application).toMatchObject({
      id: applied.application.id,
      status: 'REJECTED',
      reviewReason: '不是本队球员',
    });
    const hidden = data<{ application: { id: string } | null }>(
      await call(api, 'post', '/v1/roster-invites/resolve', {
        cookie: captain.cookie,
        body: { token: issued.token },
      }),
    );
    expect(hidden.application).toBeNull();
    error(
      await call(api, 'post', '/v1/me/roster-profile', {
        cookie: player.cookie,
        body: { ...profile(applied.application.id, '11', 'REGULAR'), albumConsent: false },
      }),
      404,
    );
    const playerBoard = data<{ role: string; invites: unknown[] }>(
      await call(api, 'get', path('/roster'), { cookie: player.cookie }),
    );
    expect(playerBoard.role).toBe('PLAYER');
    expect(playerBoard.invites).toEqual([]);
    error(
      await call(api, 'post', path(`/roster-applications/${applied.application.id}/review`), {
        cookie: player.cookie,
        body: { decision: 'APPROVED', reason: '自己通过', expectedVersion: 2 },
      }),
      404,
    );
    const mateApplied = data<{ application: { id: string } }>(
      await call(api, 'post', '/v1/roster-applications', {
        cookie: teammate.cookie,
        body: { token: issued.token, displayName: '合成同意', clientRequestId: randomUUID() },
      }),
      201,
    );
    data(
      await call(api, 'post', path(`/roster-applications/${mateApplied.application.id}/review`), {
        cookie: captain.cookie,
        body: { decision: 'APPROVED', reason: '确认是本队球员', expectedVersion: 1 },
      }),
    );
    const saved = data<{ id: string }>(
      await call(api, 'post', '/v1/me/roster-profile', {
        cookie: teammate.cookie,
        body: { ...profile(mateApplied.application.id, '15', 'REGULAR'), albumConsent: false },
      }),
    );
    const portrait = await sharp({
      create: { width: 30, height: 40, channels: 3, background: '#224466' },
    })
      .jpeg()
      .toBuffer();
    const blocked = await call(api, 'post', `/v1/me/roster-entries/${saved.id}/avatar`, {
      cookie: teammate.cookie,
      body: { imageBase64: portrait.toString('base64') },
    });
    error(blocked, 422);
    expect(blocked.body.error.code).toBe('AVATAR_CONSENT');
    const replaced = data<{ token: string }>(
      await call(api, 'post', path('/roster-invites'), {
        cookie: captain.cookie,
        body: { maxUses: 2, expiresInHours: 12, revokeInviteId: issued.inviteId },
      }),
      201,
    );
    const stale = data<{ open: boolean }>(
      await call(api, 'post', '/v1/roster-invites/resolve', {
        cookie: outsider.cookie,
        body: { token: issued.token },
      }),
    );
    expect(stale.open).toBe(false);
    const opened = data<{ open: boolean }>(
      await call(api, 'post', '/v1/roster-invites/resolve', {
        cookie: outsider.cookie,
        body: { token: replaced.token },
      }),
    );
    expect(opened.open).toBe(true);
    const board = data<{ invites: Array<{ revoked_at: string | null }> }>(
      await call(api, 'get', path('/roster'), { cookie: captain.cookie }),
    );
    expect(board.invites.some((row) => row.revoked_at)).toBe(true);
    expect(JSON.stringify(board.invites)).not.toMatch(/token_hash|invite-token/i);
  }, 60000);

  test('twelve synthetic players including three foreign players export one hd roster page', async () => {
    const sheetEventId = (await createEvent(api, owner, '合成十二人名单')).id;
    const sheet = (suffix: string) =>
      `/v1/orgs/${owner.orgId}/teams/${teamId}/events/${sheetEventId}${suffix}`;
    data(
      await call(api, 'post', `/v1/orgs/${owner.orgId}/events/${sheetEventId}/roster-rule`, {
        cookie: owner.cookie,
        body: { maxForeignPlayers: 3 },
      }),
    );
    const issued = data<{ token: string }>(
      await call(api, 'post', sheet('/roster-invites'), {
        cookie: captain.cookie,
        body: { maxUses: 12, expiresInHours: 24 },
      }),
      201,
    );
    const positions = ['PG', 'SG', 'SF', 'PF', 'C'];
    const portraits = new Set<string>();
    for (let index = 0; index < 12; index += 1) {
      const actor = await participant(api, `sheet-${index}`);
      const foreign = index < 3;
      const jersey = String(index + 1);
      const applied = data<{ application: { id: string } }>(
        await call(api, 'post', '/v1/roster-applications', {
          cookie: actor.cookie,
          body: {
            token: issued.token,
            displayName: `合成球员${jersey}`,
            clientRequestId: randomUUID(),
          },
        }),
        201,
      );
      data(
        await call(api, 'post', sheet(`/roster-applications/${applied.application.id}/review`), {
          cookie: captain.cookie,
          body: { decision: 'APPROVED', reason: '确认是本队球员', expectedVersion: 1 },
        }),
      );
      const entry = data<{ id: string }>(
        await call(api, 'post', '/v1/me/roster-profile', {
          cookie: actor.cookie,
          body: {
            ...profile(applied.application.id, jersey, foreign ? 'FOREIGN' : 'REGULAR'),
            playerName: `合成球员${jersey}`,
            position: positions[index % positions.length],
            heightCm: 176 + index,
            weightKg: 70 + index,
          },
        }),
      );
      const portrait = await portraitJpeg(index);
      portraits.add(createHash('sha256').update(portrait).digest('hex'));
      data(
        await call(api, 'post', `/v1/me/roster-entries/${entry.id}/avatar`, {
          cookie: actor.cookie,
          body: { imageBase64: portrait.toString('base64') },
        }),
      );
      data(
        await call(api, 'post', `/v1/me/roster-entries/${entry.id}/submit`, {
          cookie: actor.cookie,
        }),
      );
      data(
        await call(api, 'post', sheet(`/roster-entries/${entry.id}/kind`), {
          cookie: captain.cookie,
          body: {
            kind: foreign ? 'FOREIGN' : 'REGULAR',
            reason: foreign ? '核定为本届外援' : '核定为本队球员',
          },
        }),
      );
    }
    expect(portraits.size).toBe(12);
    const phone = '13800001234';
    data(
      await call(api, 'post', sheet('/roster-sheet'), {
        cookie: captain.cookie,
        body: {
          unitName: '合成高州队',
          leaderName: '合成领队',
          coachName: '合成教练',
          liaisonName: '合成联络',
          liaisonPhone: phone,
        },
      }),
    );
    data(await call(api, 'post', sheet('/roster-sheet/submit'), { cookie: captain.cookie }));
    const locked = data<{ players: number }>(
      await call(api, 'post', sheet('/roster-sheet/lock'), { cookie: reviewer.cookie }),
    );
    expect(locked.players).toBe(12);
    const album = data<{ token: string; pageCount: number }>(
      await call(api, 'post', sheet('/roster-album'), { cookie: captain.cookie }),
    );
    expect(album.pageCount).toBe(1);
    const page = data<{ pngBase64: string }>(
      await call(api, 'post', '/v1/roster-exports/download', {
        cookie: captain.cookie,
        body: { token: album.token, page: 0 },
      }),
    );
    const png = Buffer.from(page.pngBase64, 'base64');
    const meta = await sharp(png).metadata();
    expect(meta.width).toBe(2480);
    expect(meta.height).toBe(3508);
    expect(png.includes(Buffer.from(phone))).toBe(false);
    const hidden = await call(api, 'post', '/v1/roster-exports/download', {
      cookie: outsider.cookie,
      body: { token: album.token, page: 0 },
    });
    error(hidden, 404);
    if (process.env.FULLACC_ROSTER_OUT) writeFileSync(process.env.FULLACC_ROSTER_OUT, png);
  }, 180000);

  test('a disabled captain grant cannot keep using an old invite', async () => {
    await grant(api, owner, rosterTeam, captain, 'DISABLED');
    const blocked = await call(api, 'post', roster('/roster-invites'), {
      cookie: captain.cookie,
      body: { maxUses: 1, expiresInHours: 2 },
    });
    error(blocked, 404);
  });
});

async function portraitJpeg(index: number) {
  const skins = ['#f3c7a6', '#e2aa78', '#c47d4e', '#8d5524', '#f6d3b4', '#d89a6a'];
  const hairs = ['#1a1a1a', '#4a2c17', '#c4a35a', '#2b2118', '#111827', '#6b3a2a'];
  const shirts = ['#1d4e89', '#c4161c', '#087e4a', '#132c49', '#ff5a18', '#5c4b8a'];
  const skin = skins[index % skins.length]!;
  const hair = hairs[Math.floor(index / 2) % hairs.length]!;
  const shirt = shirts[index % shirts.length]!;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="240">
  <rect width="180" height="240" fill="#d7e2f0"/>
  <ellipse cx="90" cy="196" rx="74" ry="50" fill="${shirt}"/>
  <circle cx="90" cy="96" r="50" fill="${skin}"/>
  <path d="M40 92 Q90 ${18 + (index % 4) * 10} 140 92 Q122 40 90 36 Q58 40 40 92" fill="${hair}"/>
  <circle cx="72" cy="98" r="5" fill="#1b1b1b"/>
  <circle cx="108" cy="98" r="5" fill="#1b1b1b"/>
  <path d="M76 ${120 + (index % 3) * 2} Q90 ${132 + (index % 4)} 104 ${120 + (index % 3) * 2}" stroke="#7a3b2e" fill="none" stroke-width="3"/>
  <text x="90" y="214" text-anchor="middle" font-size="28" fill="#ffffff">${index + 1}</text>
</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

function profile(applicationId: string, jersey: string, kind: 'REGULAR' | 'FOREIGN') {
  return {
    applicationId,
    playerName: '合成球员' + jersey,
    jerseyNumber: jersey,
    position: 'PG',
    heightCm: 188,
    weightKg: 80,
    kind,
    albumConsent: true,
  };
}
