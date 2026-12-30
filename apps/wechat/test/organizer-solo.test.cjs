const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const { pathAllowed } = require('../utils/api');
const root = path.resolve(__dirname, '..');
const route = 'pages/organizer/solo';
const uuid = (n) => '11111111-0000-4111-8111-' + String(n).padStart(12, '0');
const orgId = uuid(1),
  eventId = uuid(2),
  matchId = 'm'.repeat(43),
  publicEvent = 'e'.repeat(43);
const organizer = '/v1/orgs/' + orgId + '/events/' + eventId + '/organizer/solo';
const publicPath = '/v1/public/events/' + publicEvent + '/matches/' + matchId;
const tap = (dataset) => ({ currentTarget: { dataset } });
const score = (side, value) => ({ ...tap({ side }), detail: { value } });
const report = {
  title: '黄坡取胜',
  body: '渔网杯，黄坡以 78 比 72 战胜九罡。',
  homeScore: 78,
  awayScore: 72,
  method: 'AI',
  published: false,
};
function harness(t, opts = {}) {
  const state = {
    game: {
      matchId,
      eventId,
      eventName: '石鼓镇第三届渔网杯',
      home: '黄坡',
      away: '九罡',
      stage: '小组赛',
      courtName: '石鼓文化体育中心',
      startsAt: '2020-01-06T11:30:00Z',
      notice: true,
      version: 0,
      mode: null,
      score: null,
      period: null,
      canReport: false,
      canManual: true,
      syncAvailable: false,
      opening: '',
      openingMethod: null,
      report: null,
      video: null,
      ...opts,
    },
    posts: [],
    gets: [],
    revision: 1,
    timeout: null,
  };
  const wx = createWx({ modalAnswers: [true, true, true] });
  const h = loadPage({
    root,
    route,
    wx,
    globals: {
      setTimeout: (callback, ms) => {
        state.timeout = { callback, ms };
        return 10;
      },
      clearTimeout: () => {
        state.timeout = null;
      },
    },
  });
  t.after(() => h.unload());
  const api = h.requireLocal('utils/api.js');
  const client = {
    hasSession: () => !state.logout,
    sessionRevision: () => state.revision,
    onSessionChange(fn) {
      state.changed = fn;
      return () => {
        state.changed = null;
      };
    },
    async request(url, method = 'GET', body) {
      const g = state.game;
      if (!pathAllowed(url, method)) throw new Error('请求越界');
      if (method === 'GET') {
        state.gets.push(url);
        if (state.denied) throw { status: 403 };
        if (url === organizer) return { data: [structuredClone(g)] };
        return { data: structuredClone(g) };
      }
      state.posts.push(structuredClone(body));
      if (state.wait) await state.wait;
      if (url === organizer + '/' + g.matchId + '/video') return { data: state.upload(body) };
      if (url !== organizer + '/' + g.matchId || body.expectedVersion !== g.version)
        throw new Error('操作超出本场或版本冲突');
      if (body.action === 'OPENING') {
        g.opening = g.opening ? '黄坡对阵九罡，欢迎观赛！' : '渔网杯开赛啦！';
        g.openingMethod = 'AI';
      }
      if (body.action === 'SAVE') {
        g.mode = body.mode;
        if (body.mode === 'SYNC') g.report = null;
      }
      if (body.action === 'REPORT') g.report = { ...report };
      if (body.action === 'PUBLISH') g.report.published = true;
      if (body.action === 'WITHDRAW') g.report.published = false;
      g.version++;
      return { data: structuredClone(g) };
    },
  };
  api.getClient = () => client;
  const show = async (id = state.game.matchId) => {
    h.page.onLoad({ orgId, eventId, matchId: id || undefined });
    await h.page.onShow();
  };
  return { ...h, state, show, client };
}

test('单人模式仅开放赛事私有场次和公开详情查询，下载不能混用 JSON 通道', () => {
  for (const id of [matchId, uuid(3)]) {
    const url = organizer + '/' + id;
    assert.ok(pathAllowed(url, 'GET'));
    assert.ok(pathAllowed(url, 'POST'));
    assert.ok(pathAllowed(url + '/video', 'POST'));
    assert.ok(!pathAllowed(url + '/video', 'GET'));
    assert.ok(!pathAllowed(url + '/video/' + uuid(4), 'GET'));
    for (const suffix of ['?event=other', '/../video', '/video?upload=1', '/public'])
      assert.ok(!pathAllowed(url + suffix, 'POST'));
  }
  assert.ok(!pathAllowed(organizer, 'POST'));
  assert.ok(pathAllowed(publicPath + '?solo=1', 'GET'));
  assert.ok(!pathAllowed(publicPath + '?solo=1', 'POST'));
  assert.ok(!pathAllowed(publicPath + '?solo=1&solo=0', 'GET'));
});
test('渔网杯公告从比赛列表选场、生成开场白、换稿与保存，不驱动直播或触发记分', async (t) => {
  const { page, show, state, wx } = harness(t);
  await show('');
  assert.equal(page.data.choices[0].time, '1月6日 19:30 · 小组赛');
  assert.equal(state.posts.length, 0);
  await page.choose(tap({ id: 'x'.repeat(43) }));
  assert.equal(page.data.game, null);
  await page.choose(tap({ id: matchId }));
  assert.equal(page.data.mode, 'MANUAL');
  page.read();
  assert.equal(page.data.screen, 'read');
  page.goBack();
  let copied;
  wx.setClipboardData = ({ data }) => {
    copied = data;
  };
  await page.opening();
  page.copy();
  assert.equal(copied, state.game.opening);
  page.setup();
  page.selectMode(tap({ mode: 'SYNC' }));
  assert.equal(page.data.mode, 'MANUAL');
  await page.save();
  assert.deepEqual(state.posts, [
    { action: 'OPENING', expectedVersion: 0 },
    { action: 'OPENING', expectedVersion: 1 },
    { action: 'SAVE', expectedVersion: 2, mode: 'MANUAL' },
  ]);
  assert.deepEqual(state.gets, [organizer, organizer + '/' + matchId]);
});
test('补录只产生未公开战报草稿，修改分数后重新核对，通过二次审核发布及撤下', async (t) => {
  const { page, show, state } = harness(t, { opening: '欢迎观赛', mode: 'MANUAL' });
  await show();
  page.tab(tap({ tab: 2 }));
  page.fill();
  for (const pair of [
    ['-1', '72'],
    ['78', '1000'],
    ['2.5', ''],
    ['abc', '40'],
  ]) {
    page.points(score('home', pair[0]));
    page.points(score('away', pair[1]));
    page.check();
    await page.report();
    assert.equal(page.data.summary, '');
  }
  page.points(score('home', '72'));
  page.points(score('away', '72'));
  assert.match(page.data.summary, /战成72比72平/);
  page.check();
  page.points(score('home', '78'));
  assert.equal(page.data.checked, false);
  await page.report();
  assert.equal(state.posts.length, 0);
  page.check();
  await page.report();
  assert.equal(page.data.screen, 'review');
  assert.deepEqual(state.posts, [
    { action: 'REPORT', checked: true, expectedVersion: 0, homeScore: 78, awayScore: 72 },
  ]);
  await page.publish();
  assert.equal(page.data.game.report.published, false);
  page.check();
  await page.publish();
  assert.equal(page.data.game.report.published, true);
  page.fill();
  assert.equal(page.data.screen, '');
  page.review();
  await page.publish();
  assert.equal(page.data.game.report.published, false);
  assert.deepEqual(state.posts.slice(1), [
    { action: 'PUBLISH', expectedVersion: 1, reviewed: true },
    { action: 'WITHDRAW', expectedVersion: 2 },
  ]);
});
test('开赛前不可补分，正式记分同步后保护比分和原战报流程', async (t) => {
  const { page, state, show, wx } = harness(t, {
    matchId: uuid(3),
    notice: false,
    mode: 'MANUAL',
    opening: '直播',
    startsAt: '2099-01-01T01:00:00Z',
  });
  await show();
  page.fill();
  assert.equal(page.data.screen, '');
  page.setup();
  page.selectMode(tap({ mode: 'SYNC' }));
  await page.save();
  Object.assign(state.game, {
    syncAvailable: true,
    canManual: false,
    score: { home: 52, away: 48 },
    period: 3,
  });
  await state.timeout.callback();
  assert.equal(page.data.game.score.home, 52);
  assert.equal(state.timeout.ms, 2500);
  page.setup();
  page.selectMode(tap({ mode: 'MANUAL' }));
  assert.equal(page.data.mode, 'SYNC');
  page.goBack();
  page.fill();
  assert.equal(page.data.screen, '');
  state.game.canReport = true;
  await state.timeout.callback();
  page.review();
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/organizer/report?orgId=' + orgId + '&eventId=' + eventId + '&matchId=' + uuid(3),
  );
  assert.deepEqual(state.posts, [{ action: 'SAVE', expectedVersion: 0, mode: 'SYNC' }]);
});
test('跨赛事、无权限、身份改变及过期写响应均不保留私有内容', async (t) => {
  const { page, state, show } = harness(t, { eventId: uuid(7) });
  await show();
  assert.equal(page.data.game, null);
  assert.match(page.data.error, /不符/);
  state.game.eventId = eventId;
  state.denied = true;
  await page.load();
  assert.equal(page.data.game, null);
  assert.equal(state.posts.length, 0);
  state.denied = false;
  state.game.opening = '渔网杯';
  await page.load();
  let release;
  state.wait = new Promise((r) => {
    release = r;
  });
  const late = page.opening();
  state.revision++;
  state.changed();
  release();
  await late;
  assert.equal(page.data.game, null);
  assert.equal(page.data.film, '');
  assert.match(page.data.error, /身份已变化/);
});
test('补录草稿切换同步前需要二次确认，记分员接管时关闭未提交表单', async (t) => {
  const { page, state, show, wx } = harness(t, {
    matchId: uuid(3),
    notice: false,
    mode: 'MANUAL',
    opening: '开场白',
    report,
  });
  await show();
  page.setup();
  page.selectMode(tap({ mode: 'SYNC' }));
  wx.showModal = ({ success }) => success({ confirm: false });
  await page.save();
  assert.equal(state.posts.length, 0);
  assert.equal(page.data.game.report.homeScore, 78);
  page.goBack();
  page.fill();
  page.points(score('home', '82'));
  page.check();
  Object.assign(state.game, {
    mode: 'SYNC',
    canManual: false,
    report: null,
    score: { home: 2, away: 0 },
  });
  await state.timeout.callback();
  assert.equal(page.data.screen, '');
  assert.equal(page.data.home, '');
  await page.report();
  assert.equal(state.posts.length, 0);
});
test('比赛录像逐片读入，完成后轮询，授权下载只保存到本人相册，离页清除临时成片', async (t) => {
  const { page, state, show, wx, client } = harness(t, { mode: 'MANUAL', opening: '渔网杯' });
  await show();
  page.tab(tap({ tab: 2 }));
  const reads = [],
    deleted = [],
    size = 4 * 1024 * 1024 + 5;
  wx.chooseMedia = ({ success, sourceType }) => {
    assert.deepEqual([...sourceType], ['album']);
    page.onHide();
    success({ tempFiles: [{ duration: 110, size, tempFilePath: 'wxfile://source' }] });
    page.onShow();
  };
  wx.getFileSystemManager = () => ({
    readFile({ filePath, position, length, success }) {
      reads.push({ filePath, position, length });
      success({ data: new ArrayBuffer(length) });
    },
    unlink({ filePath }) {
      deleted.push(filePath);
    },
  });
  wx.arrayBufferToBase64 = (a) => Buffer.from(a).toString('base64');
  let v;
  state.upload = (b) => {
    if (b.action === 'START') v = { id: uuid(4), size: b.size, received: 0, status: 'UPLOADING' };
    if (b.action === 'CHUNK') {
      assert.equal(b.offset, v.received);
      v.received += Buffer.from(b.base64, 'base64').length;
    }
    if (b.action === 'FINISH') v.status = 'PROCESSING';
    state.game.video = structuredClone(v);
    return structuredClone(v);
  };
  await page.importClip();
  assert.deepEqual(reads, [
    { filePath: 'wxfile://source', position: 0, length: size - 5 },
    { filePath: 'wxfile://source', position: size - 5, length: 5 },
  ]);
  assert.deepEqual(
    state.posts.map((b) => b.action),
    ['START', 'CHUNK', 'CHUNK', 'FINISH'],
  );
  assert.equal(page.data.game.video.status, 'PROCESSING');
  state.game.video = { ...v, status: 'READY', method: 'AI', clipCount: 2, durationMs: 13000 };
  await state.timeout.callback();
  client.downloadLiveMedia = async (path) => {
    assert.equal(path, organizer + '/' + matchId + '/video/' + uuid(4));
    return { tempFilePath: 'wxfile://private' };
  };
  await page.previewClip();
  let saved;
  wx.saveVideoToPhotosAlbum = ({ filePath, success }) => {
    saved = filePath;
    success();
  };
  page.saveClip();
  assert.equal(saved, 'wxfile://private');
  page.onHide();
  assert.deepEqual(deleted, ['wxfile://private']);
  assert.equal(page.data.film, '');
});
test('重新导入必须绑定旧集锦 ID；读取分片不全就停止且不发 FINISH', async (t) => {
  const { page, state, wx, show } = harness(t, {
    mode: 'MANUAL',
    opening: '欢迎观赛',
    video: { id: uuid(5), status: 'READY', received: 20, size: 20 },
  });
  await show();
  wx.chooseMedia = ({ success }) =>
    success({ tempFiles: [{ size: 24, duration: 12, tempFilePath: 'wxfile://other' }] });
  wx.getFileSystemManager = () => ({
    readFile: ({ success }) => success({ data: new ArrayBuffer(23) }),
  });
  wx.arrayBufferToBase64 = () => assert.fail();
  state.upload = () => ({ id: uuid(8), status: 'UPLOADING', received: 0, size: 24 });
  await page.importClip();
  assert.deepEqual(state.posts, [{ action: 'START', size: 24, replaceId: uuid(5) }]);
  assert.match(page.data.note, /不完整/);
  state.game.video = page.data.game.video;
  await page.load();
  state.upload = () => null;
  await page.cancelClip();
  assert.deepEqual(state.posts.at(-1), { action: 'CANCEL', id: uuid(8) });
  assert.equal(page.data.game.video, null);
});
test('公开比赛详情免登录，补录仅供观赛，正式记分优先，视频号仅点按后打开，失效隐藏', async (t) => {
  const profile = { name: '小城市石鼓', finderUserName: 'sphSynthetic12' };
  const state = {
    snapshot: {
      publicEventId: publicEvent,
      publicMatchId: matchId,
      home: { teamName: '黄坡' },
      away: { teamName: '九罡' },
      status: 'SCHEDULED',
      score: null,
      clock: null,
      solo: { mode: 'MANUAL', report: null },
      channelProfile: profile,
    },
    requests: [],
  };
  const wx = createWx({
    request({ url, header, method }) {
      const req = new URL(url);
      state.requests.push([req.pathname, req.search, header.Cookie, method]);
      const result = req.pathname.endsWith('/media')
        ? { publicEventId: publicEvent, publicMatchId: matchId, media: [] }
        : state.snapshot;
      return { statusCode: 200, data: { data: result, meta: { requestId: 'public' } } };
    },
  });
  const h = loadPage({ root, route: 'pages/match/index', wx }),
    { page } = h;
  t.after(() => h.unload());
  let opened;
  wx.openChannelsUserProfile = (o) => {
    opened = o.finderUserName;
  };
  page.onLoad({ event: publicEvent, match: matchId });
  await h.flush();
  assert.deepEqual(state.requests[0], [publicPath, '?solo=1', undefined, 'GET']);
  assert.equal(opened, undefined);
  assert.equal(page.data.broadcast.recap, null);
  page.openOrganizer(tap({ profile: profile.finderUserName }));
  assert.equal(opened, profile.finderUserName);
  state.snapshot.solo.report = {
    title: report.title,
    body: report.body,
    homeScore: 78,
    awayScore: 72,
  };
  await page.load();
  assert.equal(page.data.broadcast.points.home, 78);
  assert.equal(page.data.snapshot.score, null);
  const phone = buildPreview({ root, route: page.route, data: page.data }).phone;
  assert.match(phone, /不作为正式赛果/);
  assert.match(phone, /黄坡取胜/);
  Object.assign(state.snapshot, { status: 'LIVE', score: { home: 52, away: 48 } });
  await page.load();
  assert.equal(page.data.broadcast.points.home, 52);
  assert.equal(page.data.broadcast.recap, null);
  state.snapshot.solo = {
    mode: 'SYNC',
    report: null,
    plays: [
      { period: 3, side: 'HOME', value: 2, home: 52, away: 48 },
      { period: 3, side: 'AWAY', value: 3, home: 50, away: 48 },
    ],
  };
  await page.load();
  assert.deepEqual(
    page.data.broadcast.plays.map((x) => [x.team, x.value]),
    [
      ['黄坡', 2],
      ['九罡', 3],
    ],
  );
  state.snapshot.solo.plays[0].home = 99;
  await page.load();
  assert.equal(page.data.broadcast.plays.length, 0);
  state.snapshot.channelProfile = { name: '某账号', finderUserName: 'bad' };
  await page.load();
  assert.equal(page.data.broadcast.profile, null);
  page.onHide();
  assert.equal(page.data.broadcast, null);
  assert.ok(state.requests.every(([, , cookie, method]) => !cookie && method === 'GET'));
});
