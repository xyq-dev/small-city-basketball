const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { chooseEvent } = require('../pages/watch/live-board');

const root = path.resolve(__dirname, '..');
const route = 'pages/watch/index';
const tap = (dataset) => ({ currentTarget: { dataset } });
const pick = (value) => ({ detail: { value } });
const id = (n) => String(n).padStart(43, '0');
const event = (n, status = 'RUNNING') => ({
  publicEventId: id(n),
  name: '合成赛事' + n,
  startDate: '2026-12-31',
  endDate: '2027-01-02',
  status,
  venueName: '合成球馆',
  displayCity: '合成市',
  purpose: status === 'COMPLETED' ? 'HISTORY' : 'LIVE',
});
const game = (n, status = 'LIVE') => ({
  publicMatchId: id(n),
  home: { teamName: '甲队', teamKey: 'a'.repeat(22) },
  away: { teamName: '乙队', teamKey: 'b'.repeat(22) },
  groupKey: 'A',
  startsAt: '2026-12-31T15:30:00Z',
  endsAt: '2026-12-31T16:30:00Z',
  score: { home: 61, away: 55 },
  status,
});
const channel = {
  platform: 'WECHAT_CHANNELS',
  publicAccountName: '合成视频号',
  verifiedAt: '2026-12-31T15:41:00Z',
};
const marker = { publicMarkerId: id(90), startMs: 17000, endMs: 22300, label: '合成三分' };
const video = (match, media) => ({
  publicMediaId: id(media),
  kind: 'VIDEO',
  title: '合成回放' + media,
  contentType: 'video/mp4',
  contentPath:
    '/v1/public/events/' + id(1) + '/matches/' + id(match) + '/media/' + id(media) + '/content',
  markers: [marker],
});
function setup({ directory, schedule, media, query, globals } = {}) {
  const calls = [];
  const wx = createWx({
    async request({ url, method, header }) {
      const { pathname, searchParams } = new URL(url);
      calls.push({ pathname, searchParams, method, header });
      const [, , , , eventId, , matchId] = pathname.split('/');
      let result;
      if (pathname === '/v1/public/directory') {
        const stage = searchParams.get('status');
        result = directory
          ? await directory(stage, searchParams)
          : stage === 'LIVE'
            ? [event(1)]
            : [];
      } else if (pathname.endsWith('/schedule')) {
        result = await schedule(Number(eventId));
      } else if (pathname.endsWith('/media')) {
        result = await media(Number(matchId));
        if (Array.isArray(result))
          result = { publicEventId: eventId, publicMatchId: matchId, media: result };
      } else throw new Error('非预期请求 ' + pathname);
      if (result?.statusCode) return result;
      return {
        statusCode: 200,
        data: { data: result, meta: { requestId: 'synthetic-liveui03', nextCursor: null } },
      };
    },
  });
  const harness = loadPage({ root, route, wx, globals });
  harness.page.onLoad({ mode: 'live', ...query });
  return { ...harness, calls };
}
const failure = (statusCode) => ({ statusCode, data: { error: { code: 'SYNTHETIC' } } });

test('LIVEUI03 finds pre-season games and authorized history without any running event', async () => {
  const { page, calls } = setup({
    directory: (stage) =>
      stage === 'UPCOMING'
        ? [event(1, 'SCHEDULED')]
        : stage === 'HISTORY'
          ? [event(2, 'COMPLETED')]
          : [],
    schedule: (n) =>
      n === 1 ? [game(11, 'READY')] : [{ ...game(21, 'FINAL'), hasPublicVideo: true }],
    media: () => [
      { ...video(21, 70), contentPath: video(21, 70).contentPath.replace(id(1), id(2)) },
    ],
  });
  await page.loadDirectory();
  assert.equal(page.data.liveBoard.eventId, id(1));
  assert.equal(page.data.liveBoard.preview[0].publicMatchId, id(11));
  assert.equal(calls.length, 4);
  await page.switchLiveEvent(pick('1'));
  assert.equal(page.data.liveBoard.eventId, id(2));
  assert.equal(page.data.liveBoard.replays[0].publicMediaId, id(70));
  for (const call of calls) {
    assert.equal(call.method, 'GET');
    assert.equal(call.header.Cookie, undefined);
  }
});

test('LIVEUI03 keeps live results if another stage fails and retries only that stage', async () => {
  let failed = true;
  const { page, calls } = setup({
    directory: (stage) =>
      stage === 'LIVE'
        ? [event(1)]
        : stage === 'HISTORY'
          ? failed
            ? failure(503)
            : [event(2, 'COMPLETED')]
          : [],
    schedule: () => [game(10)],
  });
  await page.loadDirectory();
  assert.equal(page.data.liveBoard.current.length, 1);
  assert.match(page.data.dir.moreError, /历史赛事/);
  failed = false;
  await page.loadMoreDirectory();
  assert.equal(page.data.dir.items.length, 2);
  assert.equal(page.data.dir.moreError, '');
  assert.equal(calls.length, 5);
  assert.equal(calls[4].searchParams.get('status'), 'HISTORY');
});

test('LIVEUI03 verifies a fourth broadcast candidate, limits concurrent reads and stops after a verified candidate', async () => {
  let pending = 0,
    peak = 0,
    count = 0;
  const events = Array.from({ length: 20 }, (_, i) => event(i + 1));
  const selected = await chooseEvent(
    events,
    () => true,
    async (key) => {
      pending++;
      count++;
      peak = Math.max(peak, pending);
      await new Promise((resolve) => setImmediate(resolve));
      pending--;
      return [{ ...game(1), liveChannels: key === id(4) ? [channel] : [] }];
    },
  );
  assert.equal(selected.event.publicEventId, id(4));
  assert.equal(peak, 2);
  assert.equal(count, 4);
  count = 0;
  await chooseEvent(
    events,
    () => true,
    async () => {
      count++;
      return [game(1)];
    },
  );
  assert.equal(count, 6);
});

test('LIVEUI03 homepage target opens only its selected public match and rechecks the clipboard action', async () => {
  let active = true;
  const { page, wx, calls } = setup({
    query: { event: id(2), match: id(22) },
    directory: (stage) => (stage === 'LIVE' ? [event(1), event(2)] : []),
    schedule: () => [
      { ...game(21), liveChannels: [{ ...channel, publicAccountName: '另一场' }] },
      { ...game(22), liveChannels: active ? [channel] : [] },
    ],
  });
  const copied = [];
  wx.setClipboardData = ({ data }) => copied.push(data);
  await page.loadDirectory();
  assert.equal(page.data.liveBoard.current[0].publicMatchId, id(22));
  assert.equal(page.data.channelMatch, id(22));
  assert.equal(page.data.channelRows[0].account, channel.publicAccountName);
  assert.equal(calls.filter((c) => c.pathname.endsWith('/schedule')).length, 1);
  const copy = tap({ key: page.data.channelRows[0].key });
  await page.copyChannel(tap({ key: 'untrusted' }));
  assert.equal(copied.length, 0);
  await page.copyChannel(copy);
  assert.deepEqual(copied, [channel.publicAccountName]);
  active = false;
  await page.copyChannel(copy);
  assert.equal(copied.length, 1);
  assert.equal(page.data.channelRows.length, 0);
  assert.equal(page.data.liveBoard.current[0].scoreLabel, '61 : 55');
});

test('LIVEUI03 filters by China day, public team identity and group; draft and invalid picker values are inert', async () => {
  const rows = [
    game(11),
    {
      ...game(12),
      groupKey: 'B',
      startsAt: '2026-12-31T16:00:00Z',
      home: { teamKey: 'c'.repeat(22), teamName: '丙队' },
    },
  ];
  const { page } = setup({ schedule: () => rows });
  await page.loadDirectory();
  assert.deepEqual(page.data.liveBoard.dateOptions, ['全部日期', '2026-12-31', '2027-01-01']);
  page.openFilters();
  page.pickDate(pick(2));
  page.pickTeam(pick('3'));
  for (const invalid of [null, '', 3.5, 99, ' 1', '-1']) {
    page.pickDate(pick(invalid));
    page.pickTeam(pick(invalid));
  }
  assert.equal(page.data.draftDate, 2);
  assert.equal(page.data.draftTeam, 3);
  assert.equal(page.data.liveBoard.current.length, 2);
  await page.applyFilters();
  assert.equal(page.data.liveBoard.filterLabel, '2027-01-01 · 丙队');
  assert.deepEqual(
    page.data.liveBoard.current.map((r) => r.publicMatchId),
    [id(12)],
  );
  rows.reverse();
  await page.refreshLiveBoard('');
  assert.equal(page.data.liveBoard.teamIndex, 1);
  assert.equal(page.data.liveBoard.current[0].publicMatchId, id(12));
  await page.selectLiveGroup(pick(1));
  assert.equal(page.data.liveBoard.current.length, 0);
  page.openFilters();
  page.resetFilters();
  page.closeFilters();
  assert.equal(page.data.liveBoard.filterLabel, '2027-01-01 · 丙队');
  page.openFilters();
  page.resetFilters();
  await page.applyFilters();
  assert.equal(page.data.liveBoard.current[0].publicMatchId, id(11));
});

test('LIVEUI03 a delayed game stays pending; running clocks use server anchors and stop on pause and page hide', async () => {
  let now = Date.parse('2026-12-31T15:50:00Z');
  class LocalDate extends Date {
    static now() {
      return now;
    }
  }
  let running = true;
  const { page, intervals, calls, flush } = setup({
    globals: { Date: LocalDate },
    schedule: () => [
      {
        ...game(11),
        regulationPeriods: 4,
        clock: {
          period: 5,
          running,
          remainingMs: 390000,
          anchorServerTime: '2026-12-31T15:35:00Z',
        },
        serverTime: '2026-12-31T15:35:02Z',
      },
      { ...game(12), clock: { period: 1, running: true, remainingMs: 1500 } },
      game(13, 'READY'),
    ],
  });
  page.onShow();
  await flush();
  const board = () => page.data.liveBoard;
  assert.equal(board().current[0].periodLabel, '加时1');
  assert.equal(board().current[0].clockLabel, '06:28');
  assert.equal(board().current[1].clockLabel, '');
  assert.equal(board().preview[0].overdue, true);
  assert.equal(intervals.size, 2);
  now += 1100;
  const networkCalls = calls.length;
  [...intervals.values()][1]();
  assert.equal(board().current[0].clockLabel, '06:27');
  assert.equal(calls.length, networkCalls);
  running = false;
  await page.refreshLiveBoard('');
  assert.equal(intervals.size, 1);
  assert.equal(board().current[0].clockLabel, '06:30');
  running = true;
  await page.refreshLiveBoard('');
  page.onHide();
  assert.equal(intervals.size, 0);
});

test('LIVEUI03 selects only playable games, opens original and confirmed marker by public IDs, drops revoked media', async () => {
  let enabled = true;
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...game(i + 10, 'FINAL'),
    hasPublicVideo: i === 10,
  }));
  const { page, wx, calls } = setup({
    schedule: () => (enabled ? rows : []),
    media: () => [
      {
        ...video(20, 31),
        markers: [
          marker,
          { ...marker, startMs: -1 },
          { ...marker, publicMarkerId: 'untrusted' },
          { ...marker, endMs: marker.startMs },
        ],
      },
      { ...video(20, 32), externalUrl: 'https://example.invalid' },
      { ...video(20, 33), kind: 'IMAGE' },
    ],
  });
  await page.loadDirectory();
  assert.equal(calls.filter((c) => c.pathname.endsWith('/media')).length, 1);
  const selected = { event: id(1), match: id(20), media: id(31) };
  assert.equal(page.data.liveBoard.replays.length, 1);
  page.openReplay(tap(selected));
  const url = '/pages/match/index?event=' + id(1) + '&match=' + id(20) + '&media=' + id(31);
  assert.equal(wx.calls.at(-1).url, url);
  await page.switchMedia(tap({ tab: 'highlight' }));
  assert.equal(page.data.liveBoard.replays.length, 1);
  assert.equal(page.data.liveBoard.replays[0].durationLabel, '00:06');
  assert.equal(page.data.liveBoard.replays[0].title, '合成三分');
  const clip = { ...selected, marker: id(90) };
  page.openReplay(tap(clip));
  assert.equal(wx.calls.at(-1).url, url + '&marker=' + id(90));
  await page.refreshLiveBoard('');
  assert.equal(calls.filter((c) => c.pathname.endsWith('/media')).length, 1);
  enabled = false;
  await page.refreshLiveBoard('');
  assert.equal(page.data.liveBoard.replays.length, 0);
  const before = wx.calls.length;
  page.openReplay(tap(clip));
  assert.equal(wx.calls.length, before);
});

test('LIVEUI03 older server permits browsing beyond three finals without unbounded scans', async () => {
  const { page, calls } = setup({
    schedule: () => Array.from({ length: 10 }, (_, i) => game(i + 10, 'FINAL')),
    media: (n) => (n === 13 || n === 17 ? [video(n, n + 100)] : []),
  });
  await page.loadDirectory();
  assert.equal(page.data.liveBoard.replays[0].publicMatchId, id(13));
  assert.equal(page.data.liveBoard.moreMedia, true);
  assert.equal(calls.filter((c) => c.pathname.endsWith('/media')).length, 6);
  await page.moreMedia();
  assert.equal(page.data.liveBoard.replays[1].publicMatchId, id(17));
  await page.moreMedia();
  assert.equal(page.data.liveBoard.moreMedia, false);
});

test('LIVEUI03 media errors are retryable and late media cannot repopulate the hidden page', async () => {
  let finish,
    failed = true;
  const { page } = setup({
    schedule: () => [game(10, 'FINAL')],
    media: () =>
      failed
        ? failure(503)
        : new Promise((resolve) => {
            finish = resolve;
          }),
  });
  await page.loadDirectory();
  assert.match(page.data.liveBoard.mediaError, /失败/);
  failed = false;
  const refresh = page.reloadLiveBoard();
  await new Promise((resolve) => setImmediate(resolve));
  page.onHide();
  finish([video(10, 90)]);
  await refresh;
  assert.equal(page.data.liveBoard.replays.length, 0);
  assert.equal(page.data.liveBoard.loaded, false);
});

test('LIVEUI03 refreshes changed markers even when the same match still has public video', async () => {
  let now = Date.parse('2026-12-31T15:35:20Z');
  class LocalDate extends Date {
    static now() {
      return now;
    }
  }
  let list = [
    { ...video(10, 21), markers: [{ ...marker, endMs: null }] },
    video(10, 22),
    video(11, 23),
  ];
  const { page, wx } = setup({
    schedule: () => [{ ...game(10, 'FINAL'), hasPublicVideo: true }],
    media: () => list,
    globals: { Date: LocalDate },
  });
  await page.loadDirectory();
  assert.equal(page.data.liveBoard.moreMedia, false);
  await page.switchMedia(tap({ tab: 'highlight' }));
  assert.equal(page.data.liveBoard.replays[0].durationLabel, '');
  page.openReplay(tap({ event: id(1), match: id(10), media: id(21), marker: id(90) }));
  assert.match(wx.calls.at(-1).url, /marker=/);
  list = [{ ...video(10, 22), markers: [] }];
  now += 61000;
  await page.refreshLiveBoard('');
  assert.equal(page.data.liveBoard.replays.length, 0);
  await page.switchMedia(tap({ tab: 'replay' }));
  assert.deepEqual(
    page.data.liveBoard.replays.map((r) => r.publicMediaId),
    [id(22)],
  );
});
