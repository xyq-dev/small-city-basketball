const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const { publicId, publicTime } = require('../utils/api');
const { board } = require('../pages/watch/live-board');

const root = path.resolve(__dirname, '..');
const route = 'pages/watch/index';
const event = { publicEventId: 'e'.repeat(43), name: '合成赛事', venueName: '合成场馆' };
const match = {
  publicMatchId: 'm'.repeat(43),
  status: 'LIVE',
  home: { teamName: '甲队' },
  away: { teamName: '乙队' },
  score: { home: 108, away: 100 },
  startsAt: '2026-12-16T15:45:00.000Z',
};

function setup(allSchedule, modules = {}) {
  const wx = createWx();
  const harness = loadPage({
    root,
    route,
    wx,
    modules: {
      '../../utils/api': { publicId, publicTime, getClient: () => ({}), allSchedule },
      ...modules,
    },
  });
  harness.page.onLoad({ mode: 'live' });
  harness.page.setData({ 'dir.items': [event] });
  return harness;
}
function text(page) {
  return buildPreview({ root, route, data: page.data })
    .phone.split('<body>')[1]
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

test('WXPAIR01 upcoming times and day labels agree at midnight in UTC+8', (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-16T15:30:00.000Z'));
  const upcoming = { ...match, status: 'SCHEDULED' };
  const { view } = board(
    event,
    [
      {
        ...upcoming,
        publicMatchId: 'b'.repeat(43),
        startsAt: '2026-12-16T16:00:00Z',
        courtName: '二号场',
      },
      { ...upcoming, groupKey: 'A' },
      { ...upcoming, publicMatchId: 'c'.repeat(43), startsAt: '2026-12-18T01:00:00Z' },
    ],
    '',
    publicTime,
  );
  assert.deepEqual(
    view.preview.map((item) => [item.dayLabel, item.timeLabel, item.metaLabel]),
    [
      ['今天', '23:45', 'A 组 · 合成场馆'],
      ['明天', '00:00', '二号场'],
      ['12/18', '09:00', '合成场馆'],
    ],
  );
});

test('WXPAIR01 the live empty card is exclusive to completed empty reads and offers working exits', () => {
  const { page, wx } = setup(() => []);
  page.setData({ 'dir.items': [], 'dir.loading': true });
  assert.doesNotMatch(text(page), /暂时没有直播/);
  page.setData({ 'dir.loading': false, 'dir.error': '断网' });
  assert.match(text(page), /公开赛事读取失败/);
  assert.doesNotMatch(text(page), /暂时没有直播/);
  page.setData({ 'dir.error': '', directoryEmpty: true, 'liveBoard.loaded': true });
  const empty = text(page);
  assert.match(empty, /暂时没有直播.*查看公开赛事.*切换地区/);
  assert.doesNotMatch(empty, /全部小组|观看直播|相关赛事|暂无公开赛事/);
  page.chooseCity();
  assert.equal(wx.calls.at(-1).url, '/pages/city-select/index');
  page.resetDirGroup();
  assert.equal(wx.calls.at(-1).url, '/pages/watch/index');
});

test('WXPAIR01 partial boards omit absent sections and wait for published replays before declaring empty', async () => {
  let rows = [match];
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const { page, flush } = setup(() => rows, {
    '../../utils/public-highlights': { videos: () => pending },
  });
  await page.loadLiveBoard([event]);
  const score = text(page);
  assert.match(score, /108 : 100.*仅比分.*看比分/);
  assert.doesNotMatch(score, /暂时没有直播|观看直播|比赛回放|直播预告/);
  rows = [{ ...match, status: 'FINAL' }];
  const loading = page.loadLiveBoard([event]);
  await flush();
  assert.equal(page.data.liveBoard.loadingReplays, true);
  assert.doesNotMatch(text(page), /暂时没有直播|比赛回放|观看直播/);
  finish([
    {
      publicMatchId: match.publicMatchId,
      publicMediaId: 'v'.repeat(43),
      title: '合成集锦',
      label: '甲队 VS 乙队',
    },
  ]);
  await loading;
  assert.match(text(page), /比赛回放.*甲队 VS 乙队/);
  assert.doesNotMatch(text(page), /合成集锦/);
  assert.match(
    buildPreview({ root, route, data: page.data }).phone,
    /aria-label="播放甲队 VS 乙队，合成集锦"/,
  );
  assert.doesNotMatch(text(page), /暂时没有直播|观看直播|直播预告/);
});

test('LIVEUI04 keeps two recordings of one game distinguishable below their covers', async () => {
  const { page } = setup(() => [{ ...match, status: 'FINAL' }], {
    '../../utils/public-highlights': {
      videos: async () =>
        ['上半场', '下半场'].map((title, index) => ({
          publicMatchId: match.publicMatchId,
          publicMediaId: String(index).repeat(43),
          title,
          label: '甲队 VS 乙队',
        })),
    },
  });
  await page.loadLiveBoard([event]);
  assert.match(text(page), /甲队 VS 乙队 上半场 甲队 VS 乙队 下半场/);
  assert.equal(page.data.liveBoard.replays[1].publicMediaId, '1'.repeat(43));
});

test('WXPAIR01 closing the platform sheet during polling prevents a late account from reopening it', async () => {
  const rows = [
    {
      ...match,
      liveChannels: [
        {
          platform: 'WECHAT_CHANNELS',
          publicAccountName: '测试视频号',
          verifiedAt: '2026-12-16T15:51:00Z',
        },
      ],
    },
  ];
  let response = rows;
  const { page } = setup(() => response);
  await page.loadLiveBoard([event]);
  const watch = () =>
    page.watchLive({ currentTarget: { dataset: { match: match.publicMatchId } } });
  await watch();
  assert.match(text(page), /点击复制账号.*测试视频号/);
  const sheet = buildPreview({ root, route, data: page.data });
  assert.equal(sheet.components.find((item) => item.tag === 'scb-nav').properties.disabled, true);
  assert.match(sheet.phone, /role="dialog" aria-modal="true"/);
  assert.match(sheet.phone, /class="watch-platforms__list"[^>]*height:89px/);
  let finish;
  response = new Promise((resolve) => {
    finish = resolve;
  });
  const poll = page.refreshLiveBoard(page.data.channelMatch);
  page.closePlatforms();
  finish(rows);
  await poll;
  assert.equal(page.data.channelMatch, '');
  assert.deepEqual(page.data.channelRows, []);
  assert.doesNotMatch(text(page), /点击复制账号|测试视频号/);
  await watch();
  assert.equal(page.data.channelMatch, match.publicMatchId);
});

test('WXPAIR01 a single event opens its own schedule and the picker includes additional directory pages', async () => {
  const other = { publicEventId: 'b'.repeat(43), name: '合成新赛事' };
  const { page, wx } = setup(() => [match]);
  const cursors = [];
  page.directoryPage = async (_, __, cursor) => {
    cursors.push(cursor);
    return cursor
      ? { items: [event, other], nextCursor: null }
      : { items: [event], nextCursor: 'page-2' };
  };
  function checkSchedule(id) {
    const html = buildPreview({ root, route, data: page.data }).phone.split('<body>')[1];
    const links = [
      ...html.matchAll(
        /class="watch-schedule-link" data-id="([^"]+)" data-mini-bindtap="openDirectory"/g,
      ),
    ];
    assert.deepEqual(
      links.map((link) => link[1]),
      [id],
    );
    page.openDirectory({ currentTarget: { dataset: { id } } });
    assert.equal(wx.calls.at(-1).url, '/pages/event/index?event=' + id + '&tab=schedule&from=live');
  }
  await page.loadDirectory();
  assert.match(text(page), /查看赛程与现场比分.*加载更多赛事/);
  checkSchedule(event.publicEventId);
  await page.loadMoreDirectory();
  assert.deepEqual(cursors, [undefined, 'page-2']);
  assert.equal(page.data.dir.items.length, 2);
  assert.doesNotMatch(text(page), /加载更多赛事/);
  await page.switchLiveEvent({ detail: { value: 1 } });
  assert.equal(page.data.liveBoard.eventName, other.name);
  checkSchedule(other.publicEventId);
});
