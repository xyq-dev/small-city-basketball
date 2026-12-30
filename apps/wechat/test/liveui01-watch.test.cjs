const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const api = require('../utils/api');
const { board, channels } = require('../pages/watch/live-board');

const root = path.join(__dirname, '..');
const route = 'pages/watch/index';
const event = { publicEventId: 'e'.repeat(43), name: '合成小组赛' };
const other = { publicEventId: 'o'.repeat(43), name: '另一场合成赛事' };
const tap = (dataset) => ({ currentTarget: { dataset } });
const wxChannel = {
  platform: 'WECHAT_CHANNELS',
  publicAccountName: '合成赛事直播号',
  verifiedAt: '2026-12-15T12:06:00.000Z',
};
const douyin = { ...wxChannel, platform: 'DOUYIN', publicAccountName: '合成赛事_02' };
const match = (n, groupKey) => ({
  publicMatchId: String(n).padStart(43, '0'),
  home: { teamKey: String(n * 2 + 1), teamName: n * 2 + 1 + '村队' },
  away: { teamKey: String(n * 2 + 2), teamName: n * 2 + 2 + '村队' },
  groupKey,
  status: 'LIVE',
  score: { home: 58, away: 54 },
  startsAt: '2026-12-15T11:30:00.000Z',
  liveChannels: [wxChannel, douyin],
});
const first = match(0, 'A');
const upcoming = (n, groupKey) => ({
  ...match(n, groupKey),
  status: 'SCHEDULED',
  startsAt: '2099-12-15T12:15:00.000Z',
});
const groups = [...'ABCDEFGH'];
const schedule = groups.flatMap((key, i) => [match(2 * i, key), upcoming(2 * i + 1, key)]);
const h = (read) => {
  const wx = createWx();
  const harness = loadPage({
    root,
    route,
    wx,
    modules: {
      '../../utils/api': {
        publicTime: api.publicTime,
        publicId: api.publicId,
        getClient: () => ({}),
        allSchedule: (_, eventId, view) => {
          assert.equal(view, 'live');
          return read(eventId);
        },
      },
    },
  });
  harness.page.onLoad({ mode: 'live' });
  harness.page.setData({ 'dir.items': [event] });
  return harness;
};
const preview = (page, width = 390) => buildPreview({ root, route, data: page.data, width }).phone;

test('LIVEUI01 grouped board derives 32 teams and A–H from the schedule and keeps ungrouped knockouts separate', async () => {
  const rows = [...schedule, match(18)];
  const { page } = h(() => rows);
  await page.loadLiveBoard([event]);
  assert.deepEqual(page.data.liveBoard.groups, groups);
  assert.equal(page.data.liveBoard.teamCount, 34);
  assert.equal(board(event, schedule, '', api.publicTime).view.teamCount, 32);
  await page.selectLiveGroup(tap({ group: 'H' }));
  assert.equal(page.data.liveBoard.activeGroup, 'H');
  assert.deepEqual(
    page.data.liveBoard.current.map((r) => r.publicMatchId),
    [match(14).publicMatchId],
  );
  assert.deepEqual(
    page.data.liveBoard.preview.map((r) => r.publicMatchId),
    [match(15).publicMatchId],
  );
  await page.selectLiveGroup(tap({ group: 'Z' }));
  assert.equal(page.data.liveBoard.activeGroup, 'H');
  await page.selectLiveGroup(tap({ group: '' }));
  assert.equal(page.data.liveBoard.current.length, 9);
  assert.ok(page.data.liveBoard.current.some((r) => r.publicMatchId === match(18).publicMatchId));
});
test('LIVEUI01 anonymous viewing rechecks the selected match and exposes only verified public account names', async () => {
  let calls = 0;
  const { page, wx } = h((id) => {
    assert.equal(id, event.publicEventId);
    calls++;
    return [{ ...first, liveChannels: calls === 2 ? [wxChannel] : [wxChannel, douyin] }];
  });
  await page.loadLiveBoard([event]);
  assert.equal(calls, 1);
  assert.deepEqual(page.data.channelRows, []);
  assert.equal(page.data.liveBoard.current[0].platformLabel, '微信视频号 · 抖音');
  assert.ok(!JSON.stringify(page.data).includes('合成赛事直播号'));
  await page.watchLive(tap({ match: 'x'.repeat(43) }));
  assert.equal(calls, 1);
  await page.watchLive(tap({ match: first.publicMatchId }));
  assert.equal(calls, 2);
  assert.equal(page.data.channelRows.length, 1);
  assert.equal(page.data.channelRows[0].account, wxChannel.publicAccountName);
  assert.equal(page.data.liveBoard.current[0].platformLabel, '微信视频号');
  assert.match(preview(page), /合成赛事直播号/);
  assert.doesNotMatch(preview(page), /合成赛事_02/);
  await page.watchLive(tap({ match: first.publicMatchId }));
  assert.deepEqual(page.data.channelRows, []);
  await page.watchLive(tap({ match: first.publicMatchId }));
  assert.equal(page.data.channelRows.length, 2);
  for (const width of [320, 390, 430]) {
    const html = preview(page, width);
    assert.match(html, /点击复制账号，在对应平台搜索观看/);
    assert.match(html, /合成赛事_02/);
    assert.match(html, /看比分/);
    assert.match(html, /收起平台/);
  }
  assert.equal(
    wx.calls.some((c) => ['navigateTo', 'setClipboardData', 'setStorageSync'].includes(c.type)),
    false,
  );
  page.openReplay(tap({ event: event.publicEventId, match: first.publicMatchId }));
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/match/index?event=' + event.publicEventId + '&match=' + first.publicMatchId,
  );
});
test('LIVEUI01 invalid public channels or unpublished matches can never create a watch action', () => {
  assert.deepEqual(channels(upcoming(1, 'A')), []);
  assert.deepEqual(channels({ ...first, status: 'FINAL' }), []);
  assert.deepEqual(channels({ ...first, adjudication: { kind: 'CANCELLED' } }), []);
  const malformed = [
    null,
    { ...wxChannel, platform: 'UNSUPPORTED' },
    { ...wxChannel, verifiedAt: 'invalid' },
    ...[
      '',
      '   ',
      '--_',
      ' 合成号',
      'a'.repeat(41),
      'https://evil.test',
      '账号\n',
      'wx://test',
    ].map((publicAccountName) => ({ ...wxChannel, publicAccountName })),
  ];
  const rows = board(
    event,
    [
      { ...first, liveChannels: malformed, score: { home: null, away: null } },
      { ...upcoming(2, 'A'), status: 'CANCELLED' },
      { ...upcoming(3, 'A'), status: 'POSTPONED' },
    ],
    '',
    api.publicTime,
  );
  assert.equal(rows.view.current[0].platformLabel, '');
  assert.equal(rows.view.current[0].scoreLabel, '');
  assert.equal(rows.view.preview.length, 0);
  const allowed = channels({
    ...first,
    liveChannels: [{ ...wxChannel, relayUrl: 'must-not-leak' }, wxChannel],
  });
  assert.equal(allowed.length, 1);
  assert.ok(!JSON.stringify(allowed).includes('must-not-leak'));
});
test('LIVEUI01 platform withdrawal, failure and publication revocation remove stale accounts', async () => {
  let state = 0;
  const { page } = h(() => {
    if (state === 1) return [{ ...first, liveChannels: [] }];
    if (state === 2) throw new Error('offline');
    if (state === 3) throw { status: 404 };
    return [first];
  });
  await page.loadLiveBoard([event]);
  const click = () => page.watchLive(tap({ match: first.publicMatchId }));
  state = 1;
  await click();
  assert.equal(page.data.liveBoard.current[0].platformLabel, '');
  assert.deepEqual(page.data.channelRows, []);
  assert.doesNotMatch(preview(page), /观看直播/);
  assert.match(preview(page), /看比分/);
  state = 0;
  await page.reloadLiveBoard();
  await click();
  assert.equal(page.data.channelRows.length, 2);
  state = 2;
  await page.refreshLiveBoard(page.data.channelMatch);
  assert.deepEqual(page.data.channelRows, []);
  assert.equal(page.data.liveBoard.current[0].platformLabel, '');
  assert.match(page.data.liveError, /更新失败/);
  state = 3;
  await page.reloadLiveBoard();
  assert.deepEqual(page.data.liveBoard.current, []);
  assert.match(page.data.liveError, /停止公开/);
});
test('LIVEUI01 late platform responses cannot cross events or repopulate a hidden page', async () => {
  let deferred,
    delay = false;
  const { page } = h((id) => {
    const rows = id === event.publicEventId ? [first] : [match(9, 'B')];
    return delay
      ? new Promise((resolve) => {
          deferred = () => resolve(rows);
        })
      : rows;
  });
  page.setData({ 'dir.items': [event, other] });
  await page.loadLiveBoard([event, other]);
  delay = true;
  const request = page.watchLive(tap({ match: first.publicMatchId }));
  delay = false;
  await page.switchLiveEvent({ detail: { value: 1 } });
  deferred();
  await request;
  assert.deepEqual(page.data.channelRows, []);
  assert.deepEqual(page.data.liveBoard.groups, ['B']);
  assert.equal(page.data.liveBoard.eventId, other.publicEventId);
  delay = true;
  const late = page.watchLive(tap({ match: match(9).publicMatchId }));
  page.onHide();
  deferred();
  await late;
  assert.deepEqual(page.data.channelRows, []);
  assert.equal(page.data.liveBoard.loaded, false);
});
test('LIVEUI01 signed-in users poll anonymously, lose withdrawn channels and stop polling on hide', async () => {
  const listing = {
    ...event,
    startDate: '2026-12-05',
    endDate: '2026-12-20',
    venueName: '合成体育馆',
    status: 'RUNNING',
    purpose: 'LIVE',
    displayCity: '合成市',
  };
  let channels = first.liveChannels;
  const wx = createWx({
    request({ url }) {
      const path = new URL(url).pathname;
      const data =
        path === '/v1/public/ceremonies'
          ? []
          : path === '/v1/public/directory'
            ? [listing]
            : [{ ...first, liveChannels: channels }];
      return {
        statusCode: 200,
        data: { data, meta: { requestId: 'synthetic-live', nextCursor: null } },
        header: {
          'Set-Cookie':
            path === '/v1/auth/login'
              ? 'scb.sid=' + 't'.repeat(43) + '; Path=/'
              : 'scb.sid=; Path=/',
        },
      };
    },
  });
  const harness = loadPage({ root, route, wx });
  const client = harness.requireLocal('utils/api.js').getClient();
  await client.request('/v1/auth/login', 'POST', {});
  assert.ok(client.hasSession());
  const { page, intervals } = harness;
  page.onLoad({ mode: 'live' });
  page.onShow();
  await harness.flush();
  await page.watchLive(tap({ match: first.publicMatchId }));
  assert.equal(page.data.channelRows.length, 2);
  channels = [];
  assert.equal(intervals.size, 1);
  intervals.values().next().value();
  await harness.flush();
  assert.deepEqual(page.data.channelRows, []);
  assert.equal(page.data.liveBoard.current[0].platformLabel, '');
  assert.ok(client.hasSession());
  const calls = wx.calls.filter((c) => c.type === 'request' && c.method === 'GET');
  assert.deepEqual(
    calls.map((c) => new URL(c.url).pathname),
    [
      '/v1/public/ceremonies',
      ...Array(3).fill('/v1/public/directory'),
      ...Array(3).fill('/v1/public/events/' + event.publicEventId + '/schedule'),
    ],
  );
  for (const call of calls) assert.equal(call.header.Cookie, undefined);
  page.onHide();
  assert.equal(intervals.size, 0);
});

test('LIVEUI01 live-only public schedule fields are requested throughout pagination, without changing legacy callers', async () => {
  const calls = [];
  const client = {
    async request(url, method, body, anonymous) {
      assert.equal(anonymous, true);
      assert.equal(method, 'GET');
      assert.equal(body, undefined);
      calls.push(url);
      return { data: [], meta: { nextCursor: calls.length === 1 ? 'p2' : null } };
    },
  };
  await api.allSchedule(client, event.publicEventId, 'live');
  await api.allSchedule(client, event.publicEventId);
  const path = '/v1/public/events/' + event.publicEventId + '/schedule?limit=50';
  assert.deepEqual(calls, [path + '&view=live', path + '&view=live&cursor=p2', path]);
  for (const url of calls) assert.ok(api.pathAllowed(url));
  assert.equal(api.pathAllowed(path + '&view=live', 'POST'), false);
  assert.equal(api.pathAllowed(path + '&view=admin'), false);
  assert.equal(api.pathAllowed(path.replace('/schedule', '/groups') + '&view=live'), false);
  assert.equal(api.pathAllowed(path + '&view=live&view=live'), false);
});
