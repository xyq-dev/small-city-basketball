const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadComponent, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const api = require('../utils/api');

const root = path.resolve(__dirname, '..');
const route = 'pages/watch/index';
const endpoint = '/v1/public/ceremonies';
const start = Date.parse('2026-12-31T10:00:00.000Z');
const first = {
  publicEventId: 'e'.repeat(43),
  eventName: '合成渔网杯',
  name: '合成篮球',
  finderUserName: 'sphSynthetic1',
  expiresAt: new Date(start + 3600000).toISOString(),
};
const second = {
  ...first,
  publicEventId: 'n'.repeat(43),
  eventName: '另一届合成赛事',
  name: '另一视频号',
  finderUserName: 'sphSynthetic2',
};
const room = { status: 2, feedId: 'synthetic-room', nonceId: 'synthetic-nonce' };
const tap = (key, action = 'live') => ({ currentTarget: { dataset: { key, action } } });
const html = (page, width = 390) =>
  buildPreview({ root, route, width, data: page.data }).phone.split('<body>')[1];

async function setup({
  read = () => [first],
  channels = true,
  directoryError = false,
  live = true,
} = {}) {
  let now = start;
  const checked = [],
    opened = [],
    profiles = [],
    copies = [];
  const wx = createWx({
    async request({ url }) {
      const { pathname } = new URL(url);
      if (pathname !== endpoint && (directoryError || pathname !== '/v1/public/directory'))
        return { statusCode: 503 };
      const data = pathname === endpoint ? await read() : [];
      return { statusCode: 200, data: { data, meta: { requestId: 'test', nextCursor: null } } };
    },
  });
  if (channels) {
    wx.getChannelsLiveInfo = (opts) => checked.push(opts);
    wx.openChannelsLive = (opts) => opened.push(opts);
    wx.openChannelsUserProfile = (opts) => profiles.push(opts);
  }
  wx.setClipboardData = (opts) => copies.push(opts.data);
  const h = loadPage({
    root,
    route,
    wx,
    globals: {
      Date: class extends Date {
        static now() {
          return now;
        }
      },
    },
  });
  h.page.onLoad(live ? { mode: 'live' } : {});
  h.page.onShow();
  await h.flush();
  async function advance(ms) {
    now += ms;
    for (const fn of h.intervals.values()) fn();
    await h.flush();
  }
  return { ...h, checked, opened, profiles, copies, advance };
}

test('OPENLIVE01 live tab uses the anonymous route, no sign-in or match required, opens only on tap', async () => {
  const { instance, wx: nav } = loadComponent({ root, route: 'components/navigation/index' });
  instance.go(tap(instance.data.items.find((i) => i.label === '直播').key));
  assert.equal(nav.calls.at(-1).url, '/' + route + '?mode=live');
  assert.equal(api.pathAllowed(endpoint, 'GET'), true);
  assert.equal(api.pathAllowed(endpoint + '?event=anything', 'GET'), false);
  assert.equal(api.pathAllowed(endpoint, 'POST'), false);
  const { page, wx, checked, opened, copies } = await setup({
    read: () => [{ ...first, publishKey: 'secret' }],
  });
  const requests = wx.calls.filter((c) => c.type === 'request');
  assert.equal(requests.length, 4);
  assert.equal(requests[0].url, api.API_ORIGIN + endpoint);
  assert.ok(requests.every((r) => r.method === 'GET' && !r.header.Cookie));
  assert.equal(page.data.directoryEmpty, true);
  assert.equal(checked[0].finderUserName, first.finderUserName);
  assert.doesNotMatch(html(page), /进入直播间|暂时没有直播/);
  checked[0].success(room);
  for (const width of [320, 390, 430]) {
    const body = html(page, width);
    assert.match(body, /合成渔网杯.*开幕式.*合成篮球.*进入直播间/s);
    assert.doesNotMatch(body, /各节比分|暂时没有直播|主队|客队|计时待同步/);
  }
  assert.doesNotMatch(
    JSON.stringify([page.data, page.onShareAppMessage()]),
    /sphSynthetic|secret|synthetic-room|synthetic-nonce/,
  );
  assert.deepEqual([opened.length, copies.length], [0, 0]);
  page.ceremonyAction(tap(page.data.ceremony.key));
  assert.equal(opened[0].finderUserName, first.finderUserName);
  assert.equal(opened[0].feedId, room.feedId);
  assert.equal(opened[0].nonceId, room.nonceId);
});

test('OPENLIVE01 only the selected ceremony is prefetched and stale taps and delayed replies never cross accounts', async () => {
  const { page, checked, opened, profiles, copies } = await setup({
    read: () => [first, second],
    directoryError: true,
  });
  assert.equal(checked.length, 1);
  assert.match(html(page), /切换开幕式/);
  const old = page.data.ceremony.key;
  page.switchCeremony({ detail: { value: '1' } });
  assert.equal(checked[1].finderUserName, second.finderUserName);
  checked[0].success(room);
  assert.equal(page.data.ceremony.live, false);
  checked[1].success(room);
  for (const action of ['live', 'profile', 'copy']) page.ceremonyAction(tap(old, action));
  assert.equal(opened.length + profiles.length + copies.length, 0);
  page.ceremonyAction(tap(page.data.ceremony.key));
  assert.equal(opened[0].finderUserName, second.finderUserName);
  assert.match(html(page), /另一届合成赛事.*进入直播间.*公开赛事读取失败/s);
});

test('OPENLIVE01 ended, malformed and unverified rooms never offer direct playback', async () => {
  for (const result of [
    { ...room, status: 3 },
    { ...room, status: '2' },
    { ...room, nonceId: '' },
    { ...room, feedId: 123 },
    null,
  ]) {
    const { page, checked, opened, profiles } = await setup();
    if (result) checked[0].success(result);
    else checked[0].fail();
    assert.equal(page.data.ceremony.live, false);
    const { key } = page.data.ceremony;
    page.ceremonyAction(tap(key));
    assert.equal(opened.length, 0);
    page.ceremonyAction(tap(key, 'profile'));
    assert.equal(profiles[0].finderUserName, first.finderUserName);
  }
});

test('OPENLIVE01 unsupported clients and access denials retain explicit copy and manual search', async () => {
  const { page, wx, copies } = await setup({ channels: false });
  const { key } = page.data.ceremony;
  assert.match(html(page), /去视频号主页.*复制名称到微信搜索/s);
  page.ceremonyAction(tap(key, 'profile'));
  assert.match(wx.calls.at(-1).content, /搜索「合成篮球」/);
  assert.deepEqual(copies, []);
  page.ceremonyAction(tap(key, 'copy'));
  assert.deepEqual(copies, [first.name]);
  const h = await setup();
  h.checked[0].success(room);
  h.page.ceremonyAction(tap(h.page.data.ceremony.key));
  h.opened[0].fail({ errMsg: 'permission denied' });
  assert.equal(h.page.data.ceremony.live, false);
  assert.equal(h.profiles.length, 0);
  assert.match(html(h.page), /去视频号主页.*直播间暂时无法打开/s);
});

test('OPENLIVE01 visible-only polling discovers, withdraws, expires and fails closed without match timers', async () => {
  let list = [];
  const { page, checked, opened, advance, intervals } = await setup({ read: () => list });
  assert.equal(page.data.ceremony, null);
  list = [first];
  await advance(20000);
  checked[0].success(room);
  const old = page.data.ceremony.key;
  list = [];
  await advance(6000);
  assert.equal(page.data.ceremony, null);
  page.ceremonyAction(tap(old));
  assert.equal(opened.length, 0);
  list = [{ ...first, expiresAt: new Date(start + 47000).toISOString() }];
  await advance(20000);
  checked[1].success(room);
  await advance(2000);
  assert.equal(page.data.ceremony, null);
  list = [second];
  await page.refreshCeremonies();
  checked[2].success(room);
  list = {};
  await advance(6000);
  assert.equal(page.data.ceremony, null);
  assert.match(html(page), /开幕式入口读取失败/);
  assert.doesNotMatch(html(page), /暂时没有直播/);
  page.onHide();
  assert.equal(intervals.size, 0);
});

test('OPENLIVE01 no late responses after hide, re-entry, or unload and no activity on Events', async () => {
  let read = () => [first];
  const { page, checked, flush, intervals, unload } = await setup({ read: () => read() });
  let finish;
  read = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = page.refreshCeremonies();
  await new Promise((resolve) => setImmediate(resolve));
  page.onHide();
  finish([first]);
  await pending;
  assert.equal(page.data.ceremony, null);
  read = () => [second];
  page.onShow();
  await flush();
  checked[0].success(room);
  assert.equal(page.data.ceremony.live, false);
  assert.equal(page.data.ceremony.name, second.name);
  unload();
  checked[1].success(room);
  assert.equal(intervals.size, 0);
  assert.equal(page._ceremony, null);
  const events = await setup({ live: false });
  assert.equal(
    events.wx.calls.some((c) => c.url?.endsWith(endpoint)),
    false,
  );
});

test('OPENLIVE01 ignores broken, expired and duplicate entries, and never launches on a stale read', async () => {
  let rows = [
    null,
    { ...first, eventName: 4 },
    { ...first, expiresAt: 'invalid' },
    { ...first, expiresAt: new Date(start).toISOString() },
    { ...first, finderUserName: 'https://example.invalid' },
    first,
    first,
  ];
  const { page, checked, opened } = await setup({ read: () => rows });
  assert.deepEqual(page.data.ceremonyNames, [first.eventName]);
  checked[0].success(room);
  rows = [second];
  page._ceremonyAt = start - 10000;
  await page.ceremonyAction(tap(page.data.ceremony.key));
  assert.equal(opened.length, 0);
  assert.equal(page.data.ceremony.name, second.name);
});
