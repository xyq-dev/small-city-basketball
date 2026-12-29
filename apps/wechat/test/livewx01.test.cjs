const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const api = require('../utils/api');
const { board, profileFor } = require('../pages/watch/live-board');

const root = path.resolve(__dirname, '..');
const route = 'pages/watch/index';
const cup = { publicEventId: 'e'.repeat(43), name: '合成第三届渔网杯', venueName: '合成球馆' };
const other = { publicEventId: 'o'.repeat(43), name: '合成篮球赛' };
const profile = { name: '合成视频号', finderUserName: 'sphSynthetic123' };
const second = { name: '另一赛事', finderUserName: 'sphAnother456' };
const game = {
  publicMatchId: 'm'.repeat(43),
  status: 'LIVE',
  startsAt: '2026-12-31T11:00:00Z',
  home: { teamName: '甲队' },
  away: { teamName: '乙队' },
  roundNo: 1,
  regulationPeriods: 4,
  score: { home: 48, away: 42 },
  clock: { period: 3, running: false, remainingMs: 388000 },
  periodScores: [
    { period: 1, home: 20, away: 16 },
    { period: 2, home: 18, away: 17 },
    { period: 3, home: 10, away: 9 },
  ],
  channelProfile: profile,
};
const tap = (event = cup, owner = profile, id = game.publicMatchId) => ({
  currentTarget: {
    dataset: { event: event.publicEventId, match: id, profileId: owner.finderUserName },
  },
});
function setup(read = () => [game], query = {}, globals = {}) {
  const wx = createWx();
  const opened = [];
  wx.openChannelsUserProfile = (options) => opened.push(options);
  const harness = loadPage({
    root,
    route,
    wx,
    globals,
    modules: {
      '../../utils/api': {
        ...api,
        getClient: () => ({}),
        allSchedule: (_, event, view) => {
          assert.equal(view, 'live');
          return read(event);
        },
      },
    },
  });
  harness.page.onLoad({ mode: 'live', ...query });
  harness.page.setData({ 'dir.items': [cup, other] });
  return { ...harness, opened };
}

test('LIVEWX01 restricts the homepage to a valid public LIVE profile; ignores unapproved fields', () => {
  assert.deepEqual(
    profileFor({ ...game, channelProfile: { ...profile, publishKey: 'private' } }),
    profile,
  );
  for (const channelProfile of [
    null,
    {},
    { ...profile, finderUserName: 'sph1' },
    { ...profile, finderUserName: 'https://example.invalid' },
    { ...profile, finderUserName: 'sph' + 'a'.repeat(65) },
    { ...profile, name: ' 账号' },
    { ...profile, name: '账号\n' },
    { ...profile, name: '-----' },
    { ...profile, name: '测'.repeat(41) },
  ]) {
    assert.equal(profileFor({ ...game, channelProfile }), null);
  }
  for (const status of ['READY', 'SCHEDULED', 'FINAL', 'IN_PROGRESS', 'FINISHED'])
    assert.equal(profileFor({ ...game, status }), null);
  assert.equal(profileFor({ ...game, adjudication: { kind: 'CANCELLED' } }), null);
  const view = board(
    cup,
    [{ ...game, channelProfile: { ...profile, publishKey: 'private' } }],
    '',
    api.publicTime,
  ).view;
  assert.equal(view.hasHost, true);
  assert.ok(!JSON.stringify(view).includes('private'));
  assert.equal(view.current[0].platformLabel, '');
});

test('LIVEWX01 public card, phone widths, details, venue and native share stay scoped to public event and match', async () => {
  const { page, opened, wx } = setup(undefined, {
    event: cup.publicEventId,
    match: game.publicMatchId,
  });
  await page.loadLiveBoard([cup, other]);
  assert.equal(page.data.channelNote, '');
  assert.equal(page.data.liveBoard.eventCaption, '合成渔网杯');
  assert.equal(opened.length, 0);
  for (const width of [320, 390, 430]) {
    const body = buildPreview({ root, route, width, data: page.data }).phone.split('<body>')[1];
    for (const label of [
      '比赛中',
      '第1轮',
      '合成视频号',
      '去视频号主页',
      '第3节',
      '06:28',
      '各节比分',
      '比赛详情',
      '合成球馆',
      '48 – 42',
      '筛选',
    ])
      assert.ok(body.includes(label), label);
    assert.doesNotMatch(body, /已核验平台|观看直播/);
  }
  const share = page.onShareAppMessage({ target: tap().currentTarget });
  assert.equal(
    share.path,
    '/pages/watch/index?mode=live&event=' + cup.publicEventId + '&match=' + game.publicMatchId,
  );
  assert.doesNotMatch(JSON.stringify(share), /sph|合成视频号/);
  page.openReplay(tap());
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/match/index?event=' + cup.publicEventId + '&match=' + game.publicMatchId,
  );
  page.openDirectory({ currentTarget: { dataset: { id: cup.publicEventId } } });
  assert.ok(wx.calls.at(-1).url.includes(cup.publicEventId));
  page.onHide();
  assert.equal(
    page.onShareAppMessage({ target: tap().currentTarget }).path,
    '/pages/watch/index?mode=live',
  );
});

test('LIVEWX01 uses desk quarters, includes overtime and future placeholders, and never reconstructs missing points', () => {
  const project = (patch) =>
    board(cup, [{ ...game, ...patch }], '', api.publicTime).view.current[0].hostScore;
  const initial = project({});
  assert.deepEqual(
    initial.columns.map((p) => p.home),
    [20, 18, 10, '—'],
  );
  assert.deepEqual(
    initial.columns.map((p) => p.active),
    [false, false, true, false],
  );
  const overtime = project({ regulationPeriods: 2 });
  assert.equal(overtime.columns.at(-1).title, '加时1');
  assert.equal(project({ score: null }).total, 'VS');
  for (const patch of [
    { periodScores: null },
    { periodScores: game.periodScores.slice(0, 2) },
    { score: { home: 0, away: 0 } },
    { clock: null },
    { periodScores: game.periodScores.slice().reverse() },
    { regulationPeriods: null },
  ]) {
    assert.deepEqual(project(patch).columns, []);
  }
  const zero = project({
    score: { home: 0, away: 0 },
    periodScores: [{ period: 1, home: 0, away: 0 }],
    clock: { ...game.clock, period: 1 },
  });
  assert.equal(zero.columns[0].home, 0);
});

test('LIVEWX01 only an explicit tap launches the current account; failure falls back without auto-opening or copying', async () => {
  const { page, opened, wx } = setup();
  await page.loadLiveBoard([cup]);
  for (const invalid of [tap(other), tap(cup, second), tap(cup, profile, 'x'.repeat(43))])
    page.openHostProfile(invalid);
  assert.equal(opened.length, 0);
  page.openHostProfile(tap());
  assert.equal(opened[0].finderUserName, profile.finderUserName);
  opened[0].fail({ errMsg: 'user cancel' });
  assert.equal(wx.calls.filter((c) => c.type === 'showModal').length, 0);
  opened[0].fail({ errMsg: 'not supported' });
  assert.match(wx.calls.at(-1).content, /合成视频号/);
  delete wx.openChannelsUserProfile;
  page.openHostProfile(tap());
  wx.openChannelsUserProfile = () => {
    throw new Error('unsupported');
  };
  page.openHostProfile(tap());
  assert.equal(wx.calls.filter((c) => c.type === 'showModal').length, 3);
  assert.equal(
    wx.calls.some((c) => ['request', 'setClipboardData', 'navigateTo'].includes(c.type)),
    false,
  );
});

test('LIVEWX01 stale button refreshes without navigation; replacement, withdrawal, failure and revocation drop obsolete profiles', async () => {
  let rows = [game];
  let status;
  const { page, opened } = setup(() => {
    if (status) throw { status };
    return rows;
  });
  await page.loadLiveBoard([cup]);
  rows = [{ ...game, channelProfile: second }];
  page._boardReceivedAt = Date.now() - 11000;
  await page.openHostProfile(tap());
  page.openHostProfile(tap());
  assert.equal(opened.length, 0);
  page.openHostProfile(tap(cup, second));
  assert.equal(opened[0].finderUserName, second.finderUserName);
  rows = [{ ...game, channelProfile: undefined }];
  await page.refreshLiveBoard('');
  assert.equal(page.data.liveBoard.hasHost, false);
  page.openHostProfile(tap(cup, second));
  rows = [game];
  await page.refreshLiveBoard('');
  status = 500;
  await page.refreshLiveBoard('');
  assert.equal(page.data.liveBoard.hasHost, false);
  assert.ok(!JSON.stringify(page.data).includes(profile.finderUserName));
  page.openHostProfile(tap());
  status = 404;
  await page.refreshLiveBoard('');
  assert.equal(page.data.liveBoard.current.length, 0);
  assert.equal(opened.length, 1);
});

test('LIVEWX01 delayed schedule and native callback cannot cross events or return after hide', async () => {
  let finish;
  let wait = false;
  const { page, wx, opened } = setup((id) =>
    wait
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : [{ ...game, channelProfile: id === cup.publicEventId ? profile : second }],
  );
  await page.loadLiveBoard([cup]);
  page.openHostProfile(tap());
  wait = true;
  const old = page.refreshLiveBoard('');
  wait = false;
  await page.switchLiveEvent({ detail: { value: 1 } });
  finish([game]);
  await old;
  assert.deepEqual(page.data.liveBoard.current[0].channelProfile, second);
  opened[0].fail();
  assert.ok(!wx.calls.some((c) => c.type === 'showModal'));
  page.openHostProfile(tap());
  page.openHostProfile(tap(other, second));
  assert.deepEqual(
    opened.map((o) => o.finderUserName),
    [profile.finderUserName, second.finderUserName],
  );
  wait = true;
  const late = page.refreshLiveBoard('');
  page.onHide();
  finish([game]);
  await late;
  page.openHostProfile(tap(other, second));
  assert.equal(opened.length, 2);
  assert.equal(page.data.liveBoard.current.length, 0);
});

test('LIVEWX01 two-second public poll reflects corrections and undo, clears on final, and stops offscreen', async () => {
  let timer,
    reads = 0;
  let rows = [game];
  const { page, flush } = setup(
    () => {
      reads++;
      return rows;
    },
    {},
    {
      setInterval(fn, ms) {
        timer = { fn, ms };
        return 1;
      },
      clearInterval(id) {
        if (id === 1) timer = null;
      },
    },
  );
  page.loadDirectory = () => page.loadLiveBoard([cup]);
  page.onShow();
  await flush();
  assert.equal(timer.ms, 2000);
  const corrected = {
    ...game,
    score: { home: 47, away: 42 },
    periodScores: [{ period: 1, home: 19, away: 16 }, ...game.periodScores.slice(1)],
  };
  for (const row of [corrected, game]) {
    rows = [row];
    timer.fn();
    await flush();
    const score = page.data.liveBoard.current[0].hostScore;
    assert.equal(score.home, row.score.home);
    assert.equal(score.columns[0].home, row.periodScores[0].home);
  }
  rows = [{ ...game, status: 'FINAL', hasPublicVideo: false }];
  timer.fn();
  await flush();
  assert.equal(page.data.liveBoard.hasHost, false);
  assert.equal(reads, 4);
  for (let i = 0; i < 6; i++) timer.fn();
  await flush();
  assert.equal(reads, 4, 'finished matches use the slower schedule cadence');
  timer.fn();
  await flush();
  assert.equal(reads, 5);
  page.onHide();
  assert.equal(timer, null);
});

test('LIVEWX01 homepage leads to spectator view without asserting that the organizer is broadcasting', async () => {
  const wx = createWx({
    request: ({ url }) => ({
      statusCode: 200,
      data: {
        data: url.endsWith('/media') ? { media: [] } : [game],
        meta: { nextCursor: null, requestId: 'synthetic' },
      },
    }),
  });
  const { page } = loadPage({ root, route: 'pages/home/index', wx });
  page.onLoad();
  await page.loadSchedule(cup.publicEventId);
  assert.equal(page.data.featuredMatch.watchLabel, '去看台');
  assert.equal(page.data.featuredMatch.liveVideo, false);
  assert.ok(!JSON.stringify(page.data).includes(profile.finderUserName));
  page.openFeaturedMatch();
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/watch/index?mode=live&event=' + cup.publicEventId + '&match=' + game.publicMatchId,
  );
});
