const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const id = (i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const evt = (ch) => ch.repeat(43);
const tap = (dataset, value = '') => ({ currentTarget: { dataset }, detail: { value } });
const reply = (data, nextCursor = null) => ({
  statusCode: 200,
  data: { data, meta: { nextCursor, requestId: 'test-watchwx01' } },
  header: { 'Set-Cookie': 'scb.sid=other; Path=/' },
});
const catalog = {
  catalogVersion: 'wx-test-v1',
  dataDate: '2026-12-01',
  partialRootIds: [],
  regions: [
    { id: id(1), name: '广东省', parentId: null, level: 'PROVINCE' },
    { id: id(2), name: '茂名市', parentId: id(1), level: 'PREFECTURE' },
    { id: id(3), name: '高州市', parentId: id(2), level: 'COUNTY' },
    { id: id(4), name: '合成直辖市', parentId: null, level: 'PROVINCE' },
    { id: id(5), name: '合成区', parentId: id(4), level: 'COUNTY' },
  ],
};
const row = (ch, name, venueName = '合成体育场', displayCity = '高州市') => ({
  publicEventId: evt(ch),
  name,
  venueName,
  displayCity,
  startDate: '2027-01-01',
  endDate: '2027-01-05',
  status: 'RUNNING',
  purpose: 'LIVE',
});
function setup(read, modules = {}) {
  const app = { globalData: {} };
  const wx = createWx({
    request: (req) => (req.url.endsWith('/v1/public/regions') ? reply(catalog) : read(req)),
  });
  const globals = { getApp: () => app, getCurrentPages: () => [{}, {}] };
  const h = loadPage({ root, route: 'pages/home/index', wx, globals, modules });
  h.page.onLoad();
  const picker = () => {
    h.page.openArea();
    const call = wx.calls.at(-1);
    assert.equal(call.url, '/pages/city-select/index?context=spectator');
    h.page.onHide();
    const p = loadPage({ root, route: 'pages/city-select/index', wx, globals });
    p.page.getOpenerEventChannel = () => ({ emit: (name, value) => call.events[name](value) });
    p.page.onLoad({ context: 'spectator' });
    return p;
  };
  return { ...h, picker };
}
const choose = (p, level, n = 1) => p.page.changeArea(tap({ level }, String(n)));
test('WATCHWX01 picker narrows a county, keeps all local tournaments and uses only public endpoints', async () => {
  const h = setup(({ url }) => {
    if (url.includes('/public/directory?status=LIVE'))
      return reply(
        url.includes('regionId=')
          ? [
              row('a', '石鼓镇渔网杯'),
              row('b', '地区赛', '石鼓镇中学'),
              row('c', '镇街篮球赛', '球馆', '高州市·石鼓镇'),
              row('d', '外镇篮球赛'),
            ]
          : [row('e', '其他省份')],
      );
    return reply([]);
  });
  const p = h.picker();
  await p.flush();
  choose(p, 'PROVINCE');
  choose(p, 'PREFECTURE');
  choose(p, 'COUNTY');
  assert.equal(p.page.data.district, true);
  p.page.townInput(tap({}, 'https://bad.test'));
  p.page.applyArea();
  assert.ok(p.page.data.townError);
  assert.equal(
    h.wx.calls.some((c) => c.type === 'navigateBack'),
    false,
  );
  p.page.townInput(tap({}, ' 石鼓镇 '));
  p.page.applyArea();
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.areaName, '高州市·石鼓镇');
  assert.equal(h.page.data.publicEvents[0].publicEventId, evt('a'));
  assert.deepEqual(
    Array.from(h.page.data.nearbyEvents, (r) => r.publicEventId),
    [evt('b'), evt('c')],
  );
  const query = h.wx.calls.find((c) => c.url?.includes('/public/directory')).url;
  assert.ok(query.endsWith('regionId=' + id(3) + '&catalogVersion=wx-test-v1'));
  assert.ok(!query.includes('city='));
  for (const width of [320, 390, 430]) {
    const html = buildPreview({ root, route: h.page.route, data: h.page.data, width }).phone;
    assert.match(html, /石鼓镇渔网杯/);
    assert.match(html, /地区赛/);
    assert.match(html, /镇街篮球赛/);
    assert.doesNotMatch(html, /外镇篮球赛/);
    const region = buildPreview({ root, route: p.page.route, data: p.page.data, width }).phone;
    for (const label of ['广东省', '茂名市', '高州市', '石鼓镇', '查看本地赛事', '查看全国赛事'])
      assert.ok(region.includes(label));
  }
  h.page.selectScope(tap({ scope: 'region' }));
  await h.flush();
  assert.equal(h.page.data.nearbyEvents.length, 3);
  h.page.selectScope(tap({ scope: 'national' }));
  await h.flush();
  assert.equal(h.page.data.publicEvents[0].name, '其他省份');
  assert.equal(h.requireLocal('utils/city-preference.js').snapshot().regionId, id(3));
  h.page.selectScope(tap({ scope: 'local' }));
  await h.flush();
  assert.equal(h.page.data.areaName, '高州市·石鼓镇');
  for (const req of h.wx.calls.filter((c) => c.type === 'request')) {
    assert.match(req.url, /\/v1\/public\//);
    assert.equal(
      Object.keys(req.header).some((k) => k.toLowerCase() === 'cookie'),
      false,
    );
  }
  assert.equal(h.requireLocal('utils/api.js').getClient().hasSession(), false);
});
test('WATCHWX01 changing province clears old town and accepts a direct county parent', async () => {
  const h = setup(() => reply([]));
  const p = h.picker();
  await p.flush();
  choose(p, 'PROVINCE');
  choose(p, 'PREFECTURE');
  choose(p, 'COUNTY');
  p.page.townInput(tap({}, '石鼓'));
  choose(p, 'PROVINCE', 2);
  choose(p, 'COUNTY', 999);
  assert.equal(p.page.data.town, '');
  assert.equal(p.page.data.district, false);
  assert.deepEqual(
    Array.from(p.page.data.areaRows, (r) => r.level),
    ['PROVINCE', 'COUNTY'],
  );
  choose(p, 'COUNTY');
  p.page.applyArea();
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.citySelection.regionId, id(5));
  assert.equal(h.page.data.areaLabel, '全区');
  assert.equal(h.page.data.areaMode, 'region');
});
test('WATCHWX01 retains event-specific follow and schedule targets, deduplicates cursors and drops hidden results', async () => {
  const links = [];
  let release;
  const late = new Promise((resolve) => {
    release = resolve;
  });
  const h = setup(
    ({ url }) => {
      if (url.includes('cursor=late')) return late;
      if (url.includes('cursor=first')) return reply([row('a', '重复'), row('d', '丁赛')], 'late');
      if (url.includes('status=LIVE'))
        return reply([row('a', '甲赛'), row('b', '乙赛'), row('c', '丙赛')], 'first');
      if (url.includes('status=UPCOMING')) return reply([row('d', '丁赛'), row('e', '戊赛')]);
      return reply([]);
    },
    { '../../utils/ui': { open: (route, query) => links.push([route, query.event, query.view]) } },
  );
  h.page.onShow();
  await h.flush();
  h.page.openDirectoryItem(tap({ id: evt('b') }));
  h.page.eventFixtures(tap({ id: evt('c') }));
  h.page.selectScope(tap({ scope: 'following' }));
  h.page.openDirectoryItem(tap({ id: evt('b') }));
  h.page.eventFixtures(tap({ id: evt('z') }));
  assert.deepEqual(links, [
    ['event', evt('b'), undefined],
    ['fixtures', evt('c'), undefined],
    ['fixtures', evt('b'), 'following'],
  ]);
  const pending = h.page.expandDirectory();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(h.wx.calls.find((c) => c.url?.includes('cursor=late')));
  h.page.onHide();
  release(reply([row('f', '过期赛事')]));
  await pending;
  assert.deepEqual(
    Array.from(h.page.data.nearbyEvents, (r) => r.name),
    ['乙赛', '丙赛'],
  );
  h.page.onShow();
  await h.flush();
  await h.page.expandDirectory();
  assert.deepEqual(
    Array.from(h.page.data.nearbyEvents, (r) => r.name),
    ['乙赛', '丙赛', '丁赛', '戊赛', '过期赛事'],
  );
});
test('WATCHWX01 next game excludes adjudication and mismatched public event data', async () => {
  const game = (n, extra = {}) => ({
    publicMatchId: evt(String(n)),
    startsAt: new Date(Date.now() + 3600000 * n).toISOString(),
    status: 'SCHEDULED',
    home: { teamName: '甲队' },
    away: { teamName: '乙队' },
    ...extra,
  });
  const h = setup(({ url }) => {
    if (url.includes('status=LIVE')) return reply([row('a', '甲赛')]);
    if (url.includes('/schedule?'))
      return reply([
        game(1, { adjudication: { kind: 'CANCELLED' } }),
        game(2, { publicEventId: evt('b') }),
        game(3, { status: 'LIVE' }),
        game(4),
        game(5),
      ]);
    return reply([]);
  });
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.featuredMatch.publicMatchId, evt('3'));
  assert.equal(h.page.data.nextMatch.publicMatchId, evt('4'));
  assert.deepEqual(
    Array.from(h.page.data.upcomingMatches, (m) => m.publicMatchId),
    [evt('4'), evt('5')],
  );
  const count = h.wx.calls.length;
  h.page.openUpcomingMatch(tap({ event: evt('b'), match: evt('4') }));
  assert.equal(h.wx.calls.length, count);
  h.page.openUpcomingMatch(tap({ event: evt('a'), match: evt('4') }));
  assert.equal(
    h.wx.calls.at(-1).url,
    '/pages/match/index?event=' + evt('a') + '&match=' + evt('4'),
  );
});

test('WATCHWX01 clock uses an anonymous match snapshot and cannot repopulate a hidden or withdrawn match', async () => {
  let release,
    run = 0;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const game = {
    publicEventId: evt('a'),
    publicMatchId: evt('m'),
    status: 'LIVE',
    startsAt: '2026-11-10T09:10:00Z',
    score: { home: 28, away: 24 },
    clock: { period: 2, running: false, remainingMs: 250000 },
  };
  const h = setup(({ url }) => {
    if (url.includes('status=LIVE')) return reply([row('a', '合成比赛')]);
    if (url.includes('/schedule?')) return reply([game]);
    if (url.endsWith('/matches/' + evt('m'))) {
      run++;
      if (run === 1) return reply({ ...game, score: { home: 31, away: 24 } });
      if (run === 2) return pending;
      return { statusCode: 404, data: { error: { code: 'NOT_FOUND', message: '已撤销' } } };
    }
    return reply([]);
  });
  const poll = async () => {
    const [timer] = h.intervals.values();
    for (let i = 0; i < 5; i++) await timer();
  };
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.featuredMatch.timing, '第2节 04:10');
  await poll();
  assert.equal(h.page.data.featuredMatch.score.home, 31);
  const late = poll();
  await new Promise((resolve) => setImmediate(resolve));
  h.page.onHide();
  assert.equal(h.intervals.size, 0);
  release(reply({ ...game, score: { home: 99, away: 88 } }));
  await late;
  assert.equal(h.page.data.featuredMatch.score.home, 31);
  h.page.onShow();
  await h.flush();
  await poll();
  assert.equal(h.page.data.featuredMatch, null);
  assert.equal(h.intervals.size, 0);
  assert.match(h.page.data.scheduleError, /不可用/);
});
