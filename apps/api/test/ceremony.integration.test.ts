import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, test, expect, vi } from 'vitest';
import {
  call,
  createEvent,
  data,
  error,
  eventInput,
  eventPath,
  membership,
  staff,
} from './support.js';
import {
  anonymous,
  closeHarness,
  createScoringHarness,
  disable,
  enable,
  liveMatch,
  published,
  savePublishRules,
  publicEventPath,
  type Harness,
} from './p05b-support.js';
import { CeremonyNotices } from '../src/ceremony-notices.js';

describe('OPENLIVE01 event-scoped ceremony', () => {
  let h: Harness;
  const profile = { name: '开幕式合成号', finderUserName: 'sphOpentest01' };
  const show = { enabled: true, expectedVersion: 1 };
  const confirm = { ...show, openingOnly: true, expectedEventVersion: 1 };
  const off = { enabled: false, expiresAt: null };
  const path = (event: string, org = h.owner.orgId) => eventPath(org, event);
  const save = (id: string, expectedVersion = 0, enabled = true) =>
    call(h.api, 'post', path(id) + '/channel-profile', {
      cookie: h.owner.cookie,
      body: { ...profile, enabled, expectedVersion },
    });
  const read = (id: string, cookie = h.owner.cookie) =>
    call(h.api, 'get', path(id) + '/ceremony', { cookie });
  const update = (id: string, body: object, cookie = h.owner.cookie) =>
    call(h.api, 'post', path(id) + '/ceremony', { cookie, body });
  const list = async () =>
    data<{ publicEventId: string }[]>(await anonymous(h, '/v1/public/ceremonies'));
  beforeAll(async () => {
    h = await createScoringHarness(2);
  }, 90000);
  afterAll(async () => {
    if (h) await closeHarness(h);
  });

  test('rehearses before publication with four scoped invitations and loses control on role revocation', async () => {
    const { api, owner, otherOwner } = h;
    const event = await createEvent(api, owner, '合成开幕式');
    const another = await createEvent(api, owner, '另届合成赛事');
    const directorId = randomUUID();
    const body = { type: 'POLL', directorId };
    const url = path(event.id) + '/ceremony-director';
    const direct = (extra: object = {}, cookie = otherOwner.cookie) =>
      call(api, 'post', url, { body: { ...body, ...extra }, cookie });
    error(await direct({}, ''), 401);
    error(await direct(), 404);
    error(await call(api, 'post', url, { body, cookie: owner.cookie, origin: null }), 403);
    await staff(api, owner, event, otherOwner, 'STREAMER');
    error(await direct(), 404);
    await staff(api, owner, event, otherOwner, 'EVENT_MANAGER');
    error(
      await call(api, 'post', path(another.id) + '/ceremony-director', {
        body,
        cookie: otherOwner.cookie,
      }),
      404,
    );
    expect(data(await direct())).toEqual({ peers: [] });
    error(await direct({}, owner.cookie), 409);
    const inspect = (token: string) =>
      call(api, 'post', '/v1/director/camera', { body: { type: 'INSPECT', token } });
    const tokens = [];
    for (const slot of [1, 2, 3, 4]) {
      const { invite } = data<{ invite: { token: string } }>(
        await direct({ type: 'INVITE', slot }),
      );
      tokens.push(invite.token);
      expect(data<{ match: object }>(await inspect(invite.token)).match).toEqual({
        eventName: event.name,
        homeTeamName: '开幕式',
        awayTeamName: '现场',
        courtName: event.venueName,
      });
    }
    await staff(api, owner, event, otherOwner, 'EVENT_MANAGER', 'DISABLED');
    error(await direct(), 404);
    for (const token of tokens) error(await inspect(token), 410);
    expect(await list()).toEqual([]);
    expect(data(await read(event.id))).toEqual(off);
    for (const table of ['published_matches', 'scoring_states', 'public_event_publications'])
      expect(
        (await api.pool.query('SELECT 1 FROM ' + table + ' WHERE event_id=$1', [event.id]))
          .rowCount,
      ).toBe(0);
  });
  test('only an administrator can confirm a versioned draft, with an unrelated public id and no public schedule', async () => {
    const { api, owner, otherOwner } = h;
    const event = await createEvent(api, owner, '独立开幕式'),
      id = event.id;
    error(await read(id, ''), 401);
    error(await read(id, otherOwner.cookie), 404);
    error(
      await call(api, 'post', path(id, otherOwner.orgId) + '/ceremony', {
        body: confirm,
        cookie: otherOwner.cookie,
      }),
      404,
    );
    error(
      await call(api, 'post', path(id) + '/ceremony', {
        body: confirm,
        cookie: owner.cookie,
        origin: null,
      }),
      403,
    );
    data(await save(id));
    await staff(api, owner, event, otherOwner, 'EVENT_MANAGER');
    error(await update(id, confirm, otherOwner.cookie), 403);
    for (const body of [
      { ...show, openingOnly: true },
      { ...show, enabled: 'yes' },
      { ...confirm, matchId: id },
      { ...show, expectedVersion: 0 },
    ])
      error(await update(id, body), 422);
    error(await update(id, { ...confirm, expectedEventVersion: 2 }), 409);
    error(await update(id, { ...confirm, expectedVersion: 2 }), 409);
    const challenge = await update(id, show);
    error(challenge, 409);
    expect(challenge.body.error.code).toBe('CEREMONY_DRAFT_CONFIRM');
    expect(await list()).toEqual([]);
    const now = Date.now();
    const state = data<{ enabled: boolean; expiresAt: string }>(await update(id, confirm));
    expect(state.enabled).toBe(true);
    expect(Date.parse(state.expiresAt) - now).toBeGreaterThanOrEqual(8 * 3600000);
    expect(Date.parse(state.expiresAt) - Date.now()).toBeLessThanOrEqual(8 * 3600000);
    expect(data(await read(id))).toEqual(state);
    const res = await anonymous(h, '/v1/public/ceremonies');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(data(res)).toEqual([
      {
        ...profile,
        eventName: event.name,
        publicEventId: expect.stringMatching(/^[\w-]{43}$/),
        expiresAt: state.expiresAt,
      },
    ]);
    const key = res.body.data[0].publicEventId;
    error(await anonymous(h, publicEventPath(key)), 404);
    error(await anonymous(h, '/v1/public/ceremonies?orgId=' + owner.orgId), 422);
    expect(await new CeremonyNotices().list(api.pool, '127.0.0.1')).toEqual([]);
    expect(data(await update(id, { ...show, enabled: false }))).toEqual(off);
    expect(await list()).toEqual([]);
    data(await update(id, confirm));
    expect((await list())[0]!.publicEventId).not.toBe(key);
    data(
      await call(api, 'patch', path(id), {
        cookie: owner.cookie,
        body: { ...eventInput('草稿已改名'), expectedVersion: event.version },
      }),
    );
    expect(await list()).toEqual([]);
    error(await update(id, confirm), 409);
    expect(data(await read(id))).toEqual(off);
  });

  test('a revoked administrator cannot revive the original draft notice by regaining the role', async () => {
    const { api, owner, otherOwner } = h;
    const { id } = await createEvent(api, owner, '管理员授权测试');
    data(await save(id));
    await membership(api, owner, otherOwner, 'ORG_ADMIN');
    data(await update(id, confirm, otherOwner.cookie));
    expect(await list()).toHaveLength(1);
    await membership(api, owner, otherOwner, 'EVENT_MANAGER');
    await membership(api, owner, otherOwner, 'ORG_ADMIN');
    expect(await list()).toEqual([]);
    await membership(api, owner, otherOwner, 'EVENT_MANAGER');
  });

  test('expires at eight hours and never follows a changed or disabled profile', async () => {
    const { id } = await createEvent(h.api, h.owner, '临时开幕式');
    data(await save(id));
    const state = data<{ expiresAt: string }>(await update(id, confirm));
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(state.expiresAt));
    try {
      expect(await list()).toEqual([]);
    } finally {
      clock.mockRestore();
    }
    expect(data(await read(id))).toEqual(off);
    data(await update(id, confirm));
    data(await save(id, 1));
    expect(await list()).toEqual([]);
    data(await update(id, { ...confirm, expectedVersion: 2 }));
    data(await save(id, 2, false));
    expect(await list()).toEqual([]);
    error(await update(id, { ...confirm, expectedVersion: 3 }), 409);
  });

  test('only a listed LIVE publication is eligible, re-list and republish both require a new notice', async () => {
    const fixture = await published(h, h.teams);
    const id = fixture.event.event.id;
    const { cookie } = h.owner;
    const directory = async (type: 'LIST' | 'UNLIST') => {
      const { event } = data<{ event: { version: number } }>(
        await call(h.api, 'get', path(id) + '/directory', { cookie }),
      );
      data(
        await call(h.api, 'post', path(id) + '/directory-commands', {
          cookie,
          body: { type, expectedEventVersion: event.version, reason: '合成目录调整' },
        }),
      );
    };
    data(await save(id));
    error(await update(id, show), 409);
    error(await update(id, confirm), 409);
    await savePublishRules(h, id);
    const key = (await enable(h, id)).publication!.publicEventId;
    error(await update(id, show), 409);
    await directory('LIST');
    expect(await list()).toEqual([]);
    error(await update(id, confirm), 409);
    data(await update(id, show));
    expect((await list())[0]?.publicEventId).toBe(key);
    await directory('UNLIST');
    await directory('LIST');
    expect(await list()).toEqual([]);
    data(await update(id, show));
    await liveMatch(h, fixture);
    expect((await list())[0]?.publicEventId).toBe(key);
    await disable(h, id);
    expect(await list()).toEqual([]);
    expect(data(await read(id))).toEqual(off);
    await enable(h, id);
    await directory('LIST');
    expect(await list()).toEqual([]);
  });
});
