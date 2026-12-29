const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const tap = (dataset = {}) => ({ currentTarget: { dataset } });
const row = (letter, status = 'RUNNING') => ({
  publicEventId: letter.repeat(43),
  name: '合成赛事' + letter,
  startDate: '2026-12-05',
  endDate: '2026-12-09',
  venueName: '合成体育馆',
  status,
  purpose: 'LIVE',
  displayCity: '合成市',
});
const ok = (data, nextCursor = null) => ({
  statusCode: 200,
  data: { data, meta: { nextCursor, requestId: 'synthetic-uir01' } },
});
function directoryDevice(respond, query = {}) {
  const calls = [];
  const wx = createWx({
    request(options) {
      const url = new URL(options.url);
      calls.push({ url, options });
      return respond(url.searchParams, options);
    },
  });
  const h = loadPage({ root, route: 'pages/watch/index', wx });
  h.page.onLoad(query);
  return { ...h, calls };
}

test('UIR01 all stages aggregate only supported anonymous queries and de-duplicate events', async () => {
  const h = directoryDevice((query) => ok([row(query.get('status') === 'HISTORY' ? 'b' : 'a')]));
  assert.equal(h.page.data.dir.group, 'ALL');
  await h.page.loadDirectory();
  assert.deepEqual(h.calls.map((c) => c.url.searchParams.get('status')).sort(), [
    'HISTORY',
    'LIVE',
    'UPCOMING',
  ]);
  assert.deepEqual(
    h.page.data.dir.items.map((item) => item.publicEventId),
    ['a'.repeat(43), 'b'.repeat(43)],
  );
  assert.equal(h.page.data.dir.done, true);
  assert.equal(h.page.data.directoryEmpty, false);
  for (const call of h.calls) {
    assert.equal(call.options.method, 'GET');
    assert.equal(
      Object.keys(call.options.header).some((key) => key.toLowerCase() === 'cookie'),
      false,
    );
  }
});

test('UIR01 all stages retain a separate cursor per group and page only unfinished groups', async () => {
  const h = directoryDevice((query) => {
    const group = query.get('status'),
      cursor = query.get('cursor');
    if (group === 'LIVE') return ok([row(cursor ? 'c' : 'a')], cursor ? null : 'live_next');
    if (group === 'UPCOMING') return ok([row(cursor ? 'd' : 'b')], cursor ? null : 'up_next');
    return ok([]);
  });
  await h.page.loadDirectory();
  assert.deepEqual(structuredClone(h.page._dirCursor), { LIVE: 'live_next', UPCOMING: 'up_next' });
  await h.page.loadMoreDirectory();
  assert.deepEqual(
    h.calls
      .slice(3)
      .map((c) => [c.url.searchParams.get('status'), c.url.searchParams.get('cursor')]),
    [
      ['LIVE', 'live_next'],
      ['UPCOMING', 'up_next'],
    ],
  );
  assert.equal(h.page.data.dir.items.length, 4);
  assert.equal(h.page.data.dir.done, true);
});

test('one failed stage cannot become a successful empty all-stages directory', async () => {
  const h = directoryDevice((query) =>
    query.get('status') === 'HISTORY'
      ? { statusCode: 503, data: { error: { code: 'UPSTREAM', message: '合成目录失败' } } }
      : ok([]),
  );
  await h.page.loadDirectory();
  assert.equal(h.page.data.directoryEmpty, false);
  assert.equal(h.page.data.dir.loaded, false);
  assert.match(h.page.data.dir.error, /失败/);
  assert.deepEqual(h.page.data.dir.items, []);
});

test('a slow all-stages response cannot overwrite a newer single-stage selection', async () => {
  let resolve;
  const late = new Promise((r) => {
    resolve = r;
  });
  let allRequest = true;
  const h = directoryDevice(() => (allRequest ? late : ok([row('z')])));
  const old = h.page.loadDirectory();
  await new Promise((r) => setImmediate(r));
  allRequest = false;
  h.page.setData({ 'dir.group': 'HISTORY' });
  await h.page.loadDirectory();
  resolve(ok([row('a')], 'old_next'));
  await old;
  assert.equal(h.page.data.dir.group, 'HISTORY');
  assert.deepEqual(
    h.page.data.dir.items.map((item) => item.name),
    ['合成赛事z'],
  );
  assert.equal(h.page._dirCursor, null);
});

test('home schedule does not adopt results after its region generation changes', async () => {
  let resolve;
  const late = new Promise((r) => {
    resolve = r;
  });
  const h = loadPage({
    root,
    route: 'pages/home/index',
    modules: { '../../utils/api': { getClient: () => ({}), allSchedule: () => late } },
  });
  h.page._publicLoad = 1;
  const request = h.page.loadSchedule('a'.repeat(43), 1);
  h.page._publicLoad = 2;
  h.page.setData({ scheduleLoading: false, featuredMatch: null });
  resolve([
    {
      startsAt: '2026-12-05T11:30:00Z',
      home: { teamName: '旧地区球队' },
      away: { teamName: '另一队' },
      status: 'SCHEDULED',
      resultStatus: 'UNCONFIRMED',
    },
  ]);
  await request;
  assert.equal(h.page.data.featuredMatch, null);
  assert.equal(h.page.data.scheduleLoading, false);
});

test('team creation draft and uncertain results block all top navigation until resolved', () => {
  const h = loadPage({ root, route: 'pages/teams/index' });
  h.page.onLoad();
  h.page.setData({ teamEntries: [{ id: '11111111-1111-4111-8111-111111111111' }] });
  for (const state of [
    { newName: '未保存球队', uncertain: false },
    { newName: '', uncertain: true },
  ]) {
    h.page.setData(state);
    h.page.team(tap({ id: '11111111-1111-4111-8111-111111111111' }));
    h.page.events(tap({ id: '11111111-1111-4111-8111-111111111111' }));
    h.page.invitation();
    h.page.openEntry(tap({ id: '11111111-1111-4111-8111-111111111111' }));
    h.page.openTeamEntry(tap({ page: 'team-request' }));
  }
  assert.equal(
    h.wx.calls.some((call) => call.type === 'navigateTo'),
    false,
  );
  h.page.setData({ newName: '未保存球队', uncertain: false, canCreateTeam: true });
  const draft = buildPreview({ root, route: h.page.route, data: h.page.data }).phone;
  const cancel = draft.match(/<button[^>]*data-mini-bindtap="cancelDraft"[^>]*>/)?.[0];
  assert.ok(cancel);
  assert.doesNotMatch(cancel, /\sdisabled\b/);
  h.page.cancelDraft();
  assert.equal(h.page.data.newName, '');
  h.page.setData({ newName: '', uncertain: false, moreOpen: true });
  const html = buildPreview({ root, route: h.page.route, data: h.page.data }).phone;
  assert.match(html, /data-page="team-request"/);
  h.page.openTeamEntry(tap({ page: 'team-request' }));
  assert.equal(h.wx.calls.at(-1).url, '/pages/team-request/index');
});

test('local list truthfully marks a distance constraint and clear action removes that constraint', () => {
  const h = loadPage({ root, route: 'pages/local/index' });
  h.page.setData({ hasOrigin: true, loaded: true });
  h.page._point = { latitude: 22, longitude: 110 };
  let reads = 0;
  h.page.load = () => {
    reads++;
  };
  const before = buildPreview({ root, route: h.page.route, data: h.page.data }).phone;
  assert.match(before, /class="uir01-tab is-active"[^>]*data-mini-bindtap="toggleFilters"/);
  h.page.clearDistance();
  assert.equal(h.page.data.hasOrigin, false);
  assert.equal(h.page._point, null);
  assert.equal(reads, 1);
});

test('UIR01 core pages keep native data state rendering and valid local assets at three widths', () => {
  const states = {
    home: { publicLoaded: true },
    watch: { directoryEmpty: true },
    event: { unavailable: true },
    local: { loaded: true },
    teams: { loginRequired: true },
    account: { loading: false, user: null },
  };
  for (const [name, data] of Object.entries(states))
    for (const width of [320, 390, 430]) {
      const preview = buildPreview({ root, route: `pages/${name}/index`, data, width });
      assert.match(preview.phone, /uir01-page/);
      assert.ok(preview.assets.every((asset) => asset.bytes > 0));
      assert.doesNotMatch(preview.phone, /undefined|\[object Object\]/);
    }
});

test('team dashboard reads only registrations authorized for its team and does not invent pending counts', async () => {
  const calls = [];
  const team = { id: '11111111-1111-4111-8111-111111111111', canRegister: true };
  const h = loadPage({
    root,
    route: 'pages/teams/index',
    modules: {
      '../../utils/ui': {
        live: (page, token) => page._testToken === token,
        guard: (page) => page._testToken,
        held: (page, token) => page._testToken === token,
        message: (error) => error.message,
      },
      '../../utils/registration': {
        stateLabel: (value) => value,
        createRepository: (org) => ({
          events: async (id) => {
            calls.push({ org, id });
            return {
              items: [
                {
                  event: { name: '当前赛事', status: 'RUNNING' },
                  entry: { id: 'entry1', status: 'APPROVED' },
                },
                { event: { name: '未报名赛事', status: 'RUNNING' }, entry: null },
                {
                  event: { name: '已撤回赛事', status: 'RUNNING' },
                  entry: { id: 'entry2', status: 'WITHDRAWN' },
                },
              ],
            };
          },
        }),
      },
    },
  });
  h.page._testToken = 1;
  h.page.setData({ selectedOrg: 'current-org', primaryTeam: team });
  await h.page.loadTeamEvents(team, 1);
  assert.deepEqual(calls, [{ org: 'current-org', id: team.id }]);
  assert.deepEqual(
    h.page.data.teamEntries.map((row) => row.id),
    ['entry1'],
  );
  await h.page.loadTeamEvents({ ...team, canRegister: false }, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(h.page.data.teamEntries, []);
  assert.match(h.page.data.teamEventsError, /没有球队报名授权/);
});

test('team dashboard discards a late registration response after account scope changes', async () => {
  let resolve;
  const late = new Promise((r) => {
    resolve = r;
  });
  const h = loadPage({
    root,
    route: 'pages/teams/index',
    modules: {
      '../../utils/ui': {
        live: (page, token) => page._testToken === token,
        guard: (page) => page._testToken,
        held: (page, token) => page._testToken === token,
        message: (error) => error.message,
      },
      '../../utils/registration': {
        stateLabel: (value) => value,
        createRepository: () => ({ events: () => late }),
      },
    },
  });
  const team = { id: 'old-team', canRegister: true };
  h.page._testToken = 1;
  h.page.setData({ selectedOrg: 'old-org', primaryTeam: team });
  const pending = h.page.loadTeamEvents(team, 1);
  h.page._testToken = 2;
  h.page.setData({ primaryTeam: null, teamEntries: [], teamEventsLoading: false });
  resolve({
    items: [
      {
        event: { name: '旧账号赛事', status: 'RUNNING' },
        entry: { id: 'entry1', status: 'APPROVED' },
      },
    ],
  });
  await pending;
  assert.deepEqual(h.page.data.teamEntries, []);
  assert.equal(h.page.data.teamEventsLoading, false);
});

test('Live is public, kept separate from Events and opens the selected schedule', async () => {
  const h = directoryDevice((_, { url }) => ok(url.endsWith('/ceremonies') ? [] : [row('l')]), {
    mode: 'live',
  });
  h.page.load = () => assert.fail('Live must not load the signed-in event list');
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.liveOnly, true);
  const directoryCalls = h.calls.filter((call) => call.url.pathname === '/v1/public/directory');
  const scheduleCalls = h.calls.filter((call) => /\/schedule$/.test(call.url.pathname));
  assert.deepEqual(directoryCalls.map(({ url }) => url.searchParams.get('status')).sort(), [
    'HISTORY',
    'LIVE',
    'UPCOMING',
  ]);
  for (const call of directoryCalls) assert.equal(call.options.method, 'GET');
  assert.equal(scheduleCalls.length, 1);
  assert.equal(scheduleCalls[0].url.pathname, '/v1/public/events/' + 'l'.repeat(43) + '/schedule');
  assert.equal(scheduleCalls[0].url.searchParams.get('limit'), '50');
  assert.equal(scheduleCalls[0].options.method, 'GET');
  const ceremonies = h.calls.filter((call) => call.url.pathname === '/v1/public/ceremonies');
  assert.equal(ceremonies.length, 1);
  assert.equal(ceremonies[0].options.method, 'GET');
  assert.equal(ceremonies[0].url.search, '');
  assert.equal(h.calls.length, directoryCalls.length + scheduleCalls.length + ceremonies.length);
  for (const call of h.calls) {
    const header = call.options.header || {};
    assert.equal(
      Object.keys(header).some((key) => key.toLowerCase() === 'cookie'),
      false,
    );
  }
  const view = buildPreview({ root, route: 'pages/watch/index', data: h.page.data });
  assert.match(view.phone, /查看赛程与现场比分/);
  assert.doesNotMatch(view.phone, /我的赛事与最近观看|视频直播中|搜索赛事名称/);
  h.page.pickDirGroup(tap({ group: 'HISTORY' }));
  assert.equal(h.page.data.dir.group, 'LIVE');
  h.page.openDirectory(tap({ id: 'l'.repeat(43) }));
  assert.equal(
    h.wx.calls.at(-1).url,
    '/pages/event/index?event=' + 'l'.repeat(43) + '&tab=schedule&from=live',
  );
});

test('Live empty action returns to all events, while a failed read offers a retry', async () => {
  let failed = true;
  const h = directoryDevice(
    () => (failed ? { statusCode: 503, data: { error: { code: 'UPSTREAM' } } } : ok([])),
    { mode: 'live' },
  );
  const view = () => buildPreview({ root, route: 'pages/watch/index', data: h.page.data }).phone;
  await h.page.loadDirectory();
  assert.match(view(), /重新读取/);
  assert.doesNotMatch(view(), /暂时没有直播/);
  failed = false;
  await h.page.loadDirectory();
  assert.match(view(), /暂时没有直播/);
  assert.match(view(), /查看公开赛事/);
  assert.match(view(), /切换地区/);
  h.page.resetDirGroup();
  assert.equal(h.wx.calls.at(-1).type, 'redirectTo');
  assert.equal(h.wx.calls.at(-1).url, '/pages/watch/index');
});

test('Only the Live entry prefers a live match date and polling preserves the chosen day', async () => {
  for (const from of ['live', undefined]) {
    const wx = createWx({
      request({ url }) {
        if (url.includes('/schedule?'))
          return ok([
            { startsAt: '2026-12-05T11:00:00Z', status: 'FINISHED' },
            { startsAt: '2026-12-06T11:00:00Z', status: 'LIVE' },
          ]);
        if (url.endsWith('/standings')) return ok({ rows: [] });
        return ok({ ...row('l'), format: 'ROUND_ROBIN' });
      },
    });
    const h = loadPage({ root, route: 'pages/event/index', wx });
    h.page.onLoad({ event: 'l'.repeat(43), tab: 'schedule', from });
    await h.flush();
    assert.equal(h.page.data.error, '');
    assert.equal(h.page.data.selectedDay, from ? '2026-12-06' : '2026-12-05');
    h.page.selectDay(tap({ day: '2026-12-05' }));
    await h.page.load();
    assert.equal(h.page.data.selectedDay, '2026-12-05');
    h.page.onUnload();
  }
});
