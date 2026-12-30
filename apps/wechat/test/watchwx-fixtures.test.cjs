const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..'),
  route = 'pages/fixtures/index',
  event = 'A'.repeat(43);
const team = (s, name) => ({ teamKey: s.repeat(22), teamName: name });
const a = team('a', '黄坡队'),
  b = team('b', '西塘队'),
  c = team('c', '深冲队'),
  d = team('d', '合沙队');
const matches = [a, b, c].map((t, i) => ({
  home: t,
  away: [b, c, d][i],
  publicMatchId: String(i).repeat(43),
  status: i ? 'SCHEDULED' : 'FINAL',
  resultStatus: i ? 'UNCONFIRMED' : 'CONFIRMED',
  score: i ? null : { home: 76, away: 68 },
  startsAt: '2099-01-0' + (i + 1) + 'T12:00:00Z',
  groupKey: 'A',
  courtName: '石鼓文化体育中心',
}));
const gesture = (dataset = {}, value = '') => ({ currentTarget: { dataset }, detail: { value } });
function make(storage = new Map()) {
  const responses = {
    info: { publicEventId: event, name: '第三届渔网杯', format: 'GROUP_KNOCKOUT' },
    schedule: matches,
    groups: { publicEventId: event, groups: [{ groupKey: 'A', label: 'A组', rows: [a, b, c, d] }] },
  };
  const wx = createWx({
    storage,
    request: async (o) => {
      const k = o.url.includes('/schedule?')
        ? 'schedule'
        : o.url.endsWith('/groups')
          ? 'groups'
          : 'info';
      return responses[k]
        ? {
            statusCode: 200,
            data: { data: responses[k], meta: { nextCursor: null, requestId: 'test' } },
          }
        : { statusCode: 404, data: { error: { code: 'UNAVAILABLE' } } };
    },
  });
  return { ...loadPage({ root, route, wx }), responses };
}
test('WATCHWX01 guest opens public fixtures, composes four filters, shares only public keys, clears withdrawn data', async () => {
  const { page, wx, responses } = make();
  await page.onLoad({ event });
  assert.equal(page.data.error, '');
  assert.equal(page.data.gamesCount, 3);
  for (const key of ['date', 'team', 'group', 'stage']) page.choose(gesture({ key }, 1));
  assert.equal(page.data.gamesCount, 1);
  page.openMatch(gesture({ match: matches[2].publicMatchId }));
  assert.equal(wx.calls.filter((c) => c.type === 'navigateTo').length, 0);
  page.openMatch(gesture({ match: matches[0].publicMatchId }));
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/match/index?event=' + event + '&match=' + matches[0].publicMatchId,
  );
  page.changeView(gesture({ view: 'overview' }));
  assert.equal(page.data.table.days.length, 1);
  assert.equal(page.onShareAppMessage().path, '/pages/fixtures/index?event=' + event);
  page.reset();
  assert.equal(page.data.table.days.length, 3);
  responses.info = null;
  await page.onPullDownRefresh();
  assert.equal(page.data.gamesCount, 0);
  assert.equal(page.data.eventName, '');
  assert.equal(page.data.table, null);
  assert.match(page.data.error, /未公开/);
  for (const c of wx.calls.filter((c) => c.type === 'request')) {
    assert.ok(c.url.includes('/v1/public/events/' + event));
    assert.equal(c.method, 'GET');
    assert.ok(!c.header?.Cookie && !c.header?.Authorization);
  }
});
test('WATCHWX01 spectators follow two teams, deduplicate their meeting, keep public event keys distinct without joining', async () => {
  const { page, wx } = make();
  await page.onLoad({ event, view: 'following' });
  assert.equal(page.data.gamesCount, 0);
  page.changeView(gesture({ view: 'teams' }));
  page.search(gesture({}, '黄坡'));
  assert.equal(page.data.choices[0].items.length, 1);
  page.changeView(gesture({ view: 'profile', key: a.teamKey }));
  page.follow();
  assert.equal(page.data.team.followed, true);
  assert.equal(page.data.record.wins, 1);
  assert.ok(page.onShareAppMessage().path.endsWith('&team=' + a.teamKey));
  page.goBack();
  page.search(gesture());
  page.changeView(gesture({ view: 'profile', key: b.teamKey }));
  page.follow();
  page.changeView(gesture({ view: 'following' }));
  assert.equal(page.data.gamesCount, 2);
  assert.equal(page.data.next.key, matches[1].publicMatchId);
  page.pick(gesture({ key: a.teamKey }));
  assert.equal(page.data.gamesCount, 1);
  assert.equal(page.data.next, null);
  const another = make(wx.storage);
  await another.page.onLoad({ event, view: 'following' });
  assert.equal(another.page.data.followingCount, 2);
  assert.deepEqual([...wx.storage.keys()], ['scb.spectator.teams.v1/' + event]);
  assert.equal(wx.calls.filter((c) => c.type === 'request').length, 3);
  const next = make(wx.storage);
  const id2 = 'D'.repeat(43);
  next.responses.info.publicEventId = id2;
  next.responses.groups.publicEventId = id2;
  await next.page.onLoad({ event: id2, view: 'following' });
  assert.equal(next.page.data.gamesCount, 0);
  another.page.changeView(gesture({ view: 'teams' }));
  another.page.changeView(gesture({ view: 'profile', key: a.teamKey }));
  another.page.follow();
  assert.equal(another.page.data.team.followed, false);
  assert.equal(another.page.data.followingCount, 1);
});
test('WATCHWX01 rejects forged event / missing team and stale or invalid stored keys without showing other games', async () => {
  const { page, wx } = make();
  await page.onLoad({ event: 'not-public' });
  assert.equal(wx.calls.length, 0);
  const h = make();
  await h.page.onLoad({ event, team: 'z'.repeat(22) });
  assert.equal(h.page.data.team, null);
  assert.equal(h.page.data.gamesCount, 0);
  const r = make(new Map([['scb.spectator.teams.v1/' + event, ['!']]]));
  await r.page.onLoad({ event, view: 'following' });
  assert.equal(r.page.data.gamesCount, 0);
  assert.ok(r.page.data.storageError);
  r.responses.groups.publicEventId = 'x'.repeat(43);
  await r.page.load();
  assert.ok(r.page.data.error);
  assert.equal(r.page.data.chips.length, 0);
});
test('WATCHWX01 all five views render native WXML at 320/390/430 and hide/show refreshes after removal', async () => {
  const { page, responses } = make();
  await page.onLoad({ event });
  page.onShow();
  for (const [view, copy] of [
    ['day', '按日查看'],
    ['overview', '1/1'],
    ['teams', '黄坡队'],
    ['profile', '关注西塘队'],
    ['following', '下一场'],
  ]) {
    if (view === 'following') page.follow();
    if (view !== 'day')
      page.changeView(gesture({ view, key: view === 'profile' ? b.teamKey : '' }));
    for (const width of [320, 390, 430]) {
      const preview = buildPreview({ root, route, width, height: 844, data: page.data });
      assert.ok(preview.phone.includes(copy), view + ': ' + copy);
    }
  }
  page.onHide();
  responses.schedule = [];
  page.onShow();
  await new Promise((r) => setImmediate(r));
  assert.equal(page.data.gamesCount, 0);
  page.onUnload();
});
test('WATCHWX01 poster divides a full tournament into legible bounded pages; only explicit action writes album', async () => {
  const poster = require('../pages/fixtures/poster');
  const saved = [],
    drawn = [];
  const canvas = {
    getContext: () => ({
      fillRect() {},
      fillText(s) {
        drawn.push(s);
      },
    }),
  };
  const h = make();
  await h.page.onLoad({ event });
  const old = global.wx;
  global.wx = {
    nextTick: (fn) => fn(),
    createSelectorQuery: () => ({
      in() {
        return this;
      },
      select() {
        return this;
      },
      fields() {
        return this;
      },
      exec(fn) {
        fn([{ node: canvas }]);
      },
    }),
    canvasToTempFilePath(o) {
      assert.ok(canvas.height <= 4096);
      o.success({ tempFilePath: 'file' });
    },
    saveImageToPhotosAlbum(o) {
      saved.push(o.filePath);
      o.success();
    },
  };
  try {
    const rows = Array(63).fill(h.page.model.games[0]);
    assert.equal(await poster.save(h.page, '渔网杯', rows, () => true), 2);
    assert.equal(saved.length, 2);
    assert.equal(drawn.filter((s) => s.includes('黄坡队')).length, 63);
    await assert.rejects(poster.save(h.page, '取消', rows, () => false));
    assert.equal(saved.length, 2);
  } finally {
    global.wx = old;
  }
});

test('guests can browse 48 early group fixtures and 8 timed play-ins without fake match links', async () => {
  const { page, wx, responses } = make();
  const groups = Array.from('ABCDEFGH', (groupKey, i) => ({
    groupKey,
    label: groupKey + '组',
    rows: Array.from({ length: 4 }, (_, j) =>
      team('abcdefghijklmnopqrstuvwxyzABCDEF'[i * 4 + j], groupKey + (j + 1) + '队'),
    ),
  }));
  let n = 0;
  responses.groups.groups = groups;
  responses.schedule = groups.flatMap(({ groupKey, rows }) =>
    rows.flatMap((home, i) =>
      rows.slice(i + 1).map((away) => ({
        home,
        away,
        groupKey,
        status: 'SCHEDULED',
        publicMatchId: String(++n).padStart(43, 'a'),
        startsAt: new Date(Date.UTC(2099, 0, 1, n)).toISOString(),
      })),
    ),
  );
  const slots = (responses.groups.playinSlots = groups.map(({ groupKey }, i) => ({
    slotCode: 'P0' + (i + 1),
    homeSourceLabel: groupKey + '组第2名',
    awaySourceLabel: groups[(i + 1) % 8].groupKey + '组第3名',
    publicMatchId: null,
    startsAt: new Date(Date.UTC(2099, 0, 4, i)).toISOString(),
    courtName: '主场',
    status: 'WAITING_GROUPS',
  })));
  await page.onLoad({ event });
  assert.equal(page.data.error, '');
  assert.equal(page.data.teamCount, 32);
  assert.equal(page.data.gamesCount, 56);
  page.choose(gesture({ key: 'stage' }, 2));
  assert.equal(page.data.gamesCount, 8);
  const first = page.data.sections[0].items[0];
  assert.equal(first.home.name, 'A组第2名');
  assert.equal(first.time, '08:00');
  assert.equal(first.reminder, '');
  page.openMatch(gesture({ match: first.key }));
  assert.equal(wx.calls.filter((c) => c.type === 'navigateTo').length, 0);
  page.reset();
  page.changeView(gesture({ view: 'overview' }));
  assert.equal(page.data.table.count, 48);
  assert.equal(page.data.table.rounds[0].items.length, 8);
  page.choose(gesture({ key: 'team' }, 1));
  assert.equal(page.data.gamesCount, 3);
  page.reset();
  // A published matchup replaces its placeholder in both lists.
  slots[0].publicMatchId = 'p'.repeat(43);
  responses.schedule.push({
    publicMatchId: slots[0].publicMatchId,
    startsAt: slots[0].startsAt,
    home: groups[0].rows[1],
    away: groups[1].rows[2],
    status: 'SCHEDULED',
  });
  await page.load();
  assert.equal(page.data.gamesCount, 56);
  assert.equal(page.data.table.rounds[0].items[0].key, slots[0].publicMatchId);
  for (const c of wx.calls.filter((c) => c.type === 'request')) {
    assert.ok(c.url.includes('/v1/public/events/' + event));
    assert.equal(c.method, 'GET');
    assert.ok(!c.header?.Cookie && !c.header?.Authorization);
  }
});
