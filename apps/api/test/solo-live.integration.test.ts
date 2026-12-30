import { soloPage } from './solo-page-support.js';
import { beforeAll, afterAll, describe, test, expect } from 'vitest';
import { call, data, error } from './support.js';
import {
  createScoringHarness,
  closeHarness,
  published,
  savePublishRules,
  enable,
  disable,
  publicSchedulePath,
  publicMatchPath,
  anonymous,
  liveMatch,
  act,
  confirmMatch,
  type Harness,
} from './p05b-support.js';

describe('SOLOLIVE01 | private editorial scores, public match projection and official desk', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createScoringHarness();
  }, 90000);
  afterAll(async () => {
    if (h) await closeHarness(h);
  });
  async function setup(startDate?: string) {
    const fixture = await published(h, h.teams.slice(0, 2), {}, startDate ? { startDate } : {});
    const event = fixture.event.event.id;
    await savePublishRules(h, event);
    const pub = (await enable(h, event)).publication!.publicEventId;
    const match = fixture.matches[0]!.id;
    const org = '/v1/orgs/' + h.owner.orgId + '/events/' + event;
    const url = org + '/organizer/solo/' + match;
    const read = () =>
      call(h.api, 'get', url, { cookie: h.owner.cookie }).then((r) => data<any>(r));
    const post = (body: object, cookie = h.owner.cookie) =>
      call(h.api, 'post', url, { cookie, body });
    const first = data<any[]>(await anonymous(h, publicSchedulePath(pub)))[0];
    const publicPath = publicMatchPath(pub, first.publicMatchId);
    const viewer = () => anonymous(h, publicPath + '?solo=1').then((r) => data<any>(r));
    return { fixture, event, match, url, org, read, post, publicPath, viewer };
  }
  const save = { action: 'SAVE', mode: 'MANUAL', expectedVersion: 0 };
  const report = {
    action: 'REPORT',
    checked: true,
    homeScore: 78,
    awayScore: 72,
    expectedVersion: 1,
  };
  test('a future match allows preparation but no premature score or accidental publication', async () => {
    const g = await setup();
    error(await call(h.api, 'get', g.url), 401);
    error(await g.post(save, h.otherOwner.cookie), 404);
    error(await g.post({ ...save, finderUserName: 'sph0000' }), 422);
    data(await g.post(save));
    error(await g.post(report), 422);
    const first = data<any>(await g.post({ action: 'OPENING', expectedVersion: 1 }));
    expect(first.opening).toContain(first.home);
    const next = data<any>(await g.post({ action: 'OPENING', expectedVersion: 2 }));
    expect(next.opening).not.toEqual(first.opening);
    expect((await g.viewer()).solo).toEqual({ mode: 'MANUAL', report: null });
    expect((await g.viewer()).opening).toBeUndefined();
  });
  test('approved supplemental report never records official points and yields to actual live scoring', async () => {
    const g = await setup('2025-01-06');
    const confirm = { action: 'PUBLISH', expectedVersion: 2, reviewed: true };
    const profile = {
      name: '合成号 A',
      finderUserName: 'sphTest0001',
      enabled: true,
      expectedVersion: 0,
    };
    const setProfile = (body: object) =>
      call(h.api, 'post', g.org + '/channel-profile', { cookie: h.owner.cookie, body });
    data(await setProfile(profile));
    expect((await g.viewer()).channelProfile).toBeUndefined();
    const attempts = await Promise.all([g.post(save), g.post(save)]);
    expect(attempts.map((v) => v.status).sort()).toEqual([200, 409]);
    error(await g.post({ ...report, checked: false }), 422);
    error(await g.post({ ...report, homeScore: 1000 }), 422);
    error(await g.post({ ...report, expectedVersion: 0 }), 409);
    const draft = data<any>(await g.post(report));
    expect(draft.report).toMatchObject({ published: false, homeScore: 78, awayScore: 72 });
    expect(draft.report.body).toContain('78 比 72');
    expect((await g.viewer()).solo.report).toBeNull();
    error(await g.post({ ...confirm, reviewed: false }), 422);
    data(await g.post(confirm));
    error(await g.post({ ...report, expectedVersion: 3 }), 409);
    const visible = await g.viewer();
    expect(visible).toMatchObject({
      score: null,
      solo: { mode: 'MANUAL', report: { homeScore: 78, awayScore: 72 } },
      channelProfile: { name: profile.name, finderUserName: profile.finderUserName },
    });
    expect(visible.solo.report.method).toBeUndefined();
    expect(visible.status).not.toBe('LIVE');
    expect(data(await anonymous(h, g.publicPath))).not.toHaveProperty('solo');
    expect(
      (await h.api.pool.query('SELECT * FROM scoring_states WHERE match_id=$1', [g.match]))
        .rowCount,
    ).toBe(0);
    data(await g.post({ action: 'WITHDRAW', expectedVersion: 3 }));
    expect((await g.viewer()).solo.report).toBeNull();
    data(await g.post({ ...confirm, expectedVersion: 4 }));
    data(await setProfile({ ...profile, expectedVersion: 1, enabled: false }));
    expect((await g.viewer()).channelProfile).toBeUndefined();
    const live = await liveMatch(h, g.fixture);
    await act(
      h,
      g.match,
      h.otherOwner,
      { type: 'RECORD_STAT', payload: { kind: 'SCORE', side: 'HOME', value: 3 } },
      live.lease,
    );
    expect(await g.read()).toMatchObject({
      mode: 'SYNC',
      score: { home: 3, away: 0 },
      syncAvailable: true,
      canManual: false,
      report: null,
      period: 1,
    });
    expect(await g.viewer()).toMatchObject({
      score: { home: 3, away: 0 },
      solo: { mode: 'SYNC', report: null },
    });
    await act(
      h,
      g.match,
      h.otherOwner,
      { type: 'RECORD_STAT', payload: { kind: 'SCORE', side: 'AWAY', value: 2 } },
      live.lease,
    );
    expect((await g.viewer()).solo.plays).toEqual([
      { side: 'AWAY', value: 2, period: 1, home: 3, away: 2 },
      { side: 'HOME', value: 3, period: 1, home: 3, away: 0 },
    ]);
    error(await g.post({ ...report, expectedVersion: 5 }), 409);
    await disable(h, g.event);
    error(await anonymous(h, g.publicPath + '?solo=1'), 404);
  });
  test('native organizer Page reads the real API and submits exactly one reviewed score', async () => {
    const g = await setup('2025-01-18');
    const app = await soloPage(h.api, h.owner, g.event);
    const tap = (dataset: object) => ({ currentTarget: { dataset } });
    const page = app.page;
    try {
      await page.choose(tap({ id: g.match }));
      expect(page.data.game.opening).toContain(page.data.game.home);
      page.setup();
      page.selectMode(tap({ mode: 'MANUAL' }));
      await page.save();
      page.tab(tap({ tab: 2 }));
      page.fill();
      for (const [side, value] of [
        ['home', '72'],
        ['away', '78'],
      ])
        page.points({ ...tap({ side }), detail: { value } });
      page.check();
      await page.report();
      expect(page.data.screen).toBe('review');
      expect((await g.viewer()).solo.report).toBeNull();
      page.check();
      await page.publish();
      expect((await g.viewer()).solo.report).toMatchObject({ homeScore: 72, awayScore: 78 });
    } finally {
      app.unload();
    }
  });
  test('normal desk uses independent final confirmation and its existing private report', async () => {
    const g = await setup();
    data(await g.post({ ...save, mode: 'SYNC' }));
    await confirmMatch(h, g.fixture, 0, 6, 3);
    expect(await g.read()).toMatchObject({
      canReport: true,
      score: { home: 6, away: 3 },
      mode: 'SYNC',
      report: null,
    });
    const reportUrl = g.org + '/organizer/reports/' + g.match;
    const draft = data<any>(await call(h.api, 'get', reportUrl, { cookie: h.owner.cookie }));
    expect(draft.body).toContain('6 比 3');
    expect((await g.viewer()).report).toBeUndefined();
    data(
      await call(h.api, 'post', reportUrl, {
        cookie: h.owner.cookie,
        body: {
          action: 'PUBLISH',
          expectedVersion: draft.version,
          confirmationId: draft.confirmationId,
          reviewed: true,
        },
      }),
    );
    expect((await g.viewer()).report.body).toBe(draft.body);
  });
});
