const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview, stripEmbeddedImagePayloads } = require('./helpers/native-preview.cjs');

const root = path.resolve(__dirname, '..');
const event = 'e'.repeat(43),
  match = 'm'.repeat(43),
  next = 'n'.repeat(43),
  other = 'z'.repeat(43);
const base = '/v1/public/events/' + event;
const tap = (dataset) => ({ currentTarget: { dataset } });
const ok = (data) => ({
  statusCode: 200,
  data: { data, meta: { requestId: 'guest-test', nextCursor: null } },
});

async function visit(name, options = {}) {
  const route = 'pages/' + name + '/index';
  const side = (c) => ({ teamKey: c.repeat(22), teamName: '合成' + c + '队' });
  const cup = {
    publicEventId: event,
    name: '合成杯',
    format: 'GROUP_KNOCKOUT',
    startDate: '2098-12-31',
    endDate: '2099-01-01',
    status: 'RUNNING',
  };
  const game = {
    publicMatchId: match,
    home: side('A'),
    away: side('B'),
    score: { home: 18, away: 17 },
    roundNo: 2,
    groupKey: 'C',
    status: 'LIVE',
    startsAt: '2098-12-31T16:00:00Z',
    clock: { period: 2, running: false, remainingMs: 302000 },
  };
  const previous = {
    ...game,
    publicMatchId: 'p'.repeat(43),
    startsAt: '2098-12-31T15:59:00Z',
    status: 'FINAL',
    resultStatus: 'CONFIRMED',
    clock: null,
    hasPublicVideo: true,
  };
  const upcoming = {
    ...game,
    publicMatchId: next,
    startsAt: '2098-12-31T17:00:00Z',
    status: 'SCHEDULED',
    clock: null,
    score: null,
  };
  const state = {
    cup,
    rows: [previous, game, upcoming],
    snapshot: {
      ...game,
      publicEventId: event,
      eventName: cup.name,
      groupKey: undefined,
      periods: [
        { period: 1, home: { score: 11 }, away: { score: 9 } },
        { period: 2, home: { score: 7 }, away: { score: 8 } },
      ],
      rules: { regulationPeriods: 4 },
    },
    incoming: null,
  };
  const requests = [];
  const wx = createWx({
    modalAnswers: [true],
    request({ url, header, method }) {
      requests.push({ url, header, method });
      const endpoint = new URL(url).pathname;
      if (endpoint === base) return ok(state.cup);
      if (endpoint === base + '/groups')
        return ok({
          publicEventId: event,
          groups: [{ groupKey: 'C', rows: [] }],
          playinSlots: state.playinSlots,
        });
      if (endpoint === base + '/schedule') return state.incoming || ok(state.rows);
      if (endpoint === base + '/matches/' + match) return ok(state.snapshot);
      if (endpoint === base + '/matches/' + match + '/media')
        return ok({ publicEventId: event, publicMatchId: match, media: [] });
      return { statusCode: 404, data: {} };
    },
  });
  const h = loadPage({ root, route, wx });
  h.page.onLoad({ event, match, ...options });
  await h.flush();
  assert.equal(h.page.data.error, '');
  return {
    ...h,
    state,
    requests,
    render: (width = 390) => buildPreview({ root, route, width, data: h.page.data }).phone,
  };
}
for (const name of ['event', 'match']) {
  test(
    'WATCHWX01 ' +
      name +
      ' guests see real group and score, public schedule & live links preserve both keys',
    async () => {
      const h = await visit(name);
      const { page, requests, wx } = h;
      assert.ok(requests.some((c) => c.url.endsWith('/schedule?limit=50&view=live')));
      for (const { header, method, url } of requests) {
        assert.equal(header.Cookie, undefined);
        assert.equal(method, 'GET');
        assert.ok(new URL(url).pathname.startsWith(base));
      }
      assert.equal(page.data.selectedDay, '2099-01-01');
      assert.deepEqual(
        page.data.matchDates.map((d) => d.label),
        ['12/31', '1/1'],
      );
      for (const width of [320, 390, 430]) {
        const html = h.render(width);
        const visibleHtml = stripEmbeddedImagePayloads(html);
        for (const text of ['合成杯', 'C组', '18 : 17', '提醒', '去看台'])
          assert.ok(visibleHtml.includes(text), text);
        assert.doesNotMatch(visibleHtml, /undefined|NaN|直播中/);
      }
      page.openLive();
      page.fixtures();
      page.teams();
      assert.deepEqual(
        wx.calls.filter((c) => c.type === 'navigateTo').map((c) => c.url),
        [
          '/pages/watch/index?mode=live&event=' + event + '&match=' + match,
          '/pages/fixtures/index?event=' + event,
          '/pages/fixtures/index?event=' + event + '&view=teams',
        ],
      );
      page.selectDay(tap({ day: '2098-12-31' }));
      await page.load();
      await h.flush();
      assert.equal(page.data.selectedDay, '2098-12-31');
      assert.equal(page.data.reminders.length, 0);
      assert.equal(page.data[name === 'event' ? 'dayRows' : 'gameRows'].length, 1);
      h.unload();
    },
  );

  test(
    'WATCHWX01 ' +
      name +
      ' reminder requires exact public event and match, writes calendar after consent once',
    async () => {
      const h = await visit(name);
      const { page, wx } = h;
      const writes = [];
      wx.addPhoneCalendar = (opts) => {
        writes.push(opts);
        opts.success({});
      };
      await page.reserve(tap({ event: other, match: next }));
      await page.reserve(tap({ event, match }));
      assert.equal(
        wx.calls.some((c) => c.type === 'showModal'),
        false,
      );
      await page.reserve(tap({ event, match: next }));
      assert.equal(writes.length, 1);
      assert.equal(writes[0].startTime, Date.parse(h.state.rows[2].startsAt) / 1000);
      assert.ok(page.data.reminders[0].reserved);
      await page.reserve(tap({ event, match: next }));
      assert.equal(writes.length, 1);
      h.unload();
    },
  );

  test(
    'WATCHWX01 ' +
      name +
      ' rejects a different event identity and clears derived game and calendar data',
    async () => {
      const h = await visit(name);
      const { page, state } = h;
      state[name === 'event' ? 'cup' : 'snapshot'].publicEventId = other;
      await page.load();
      assert.equal(page.data.unavailable, true);
      assert.deepEqual(page.data.reminders, []);
      assert.deepEqual(page.data.matchDates, []);
      assert.deepEqual(page.data[name === 'event' ? 'dayRows' : 'gameRows'], []);
      if (name === 'event') assert.equal(page.data.videoMatch, null);
      else assert.deepEqual(page.data.columns, []);
      assert.doesNotMatch(h.render(), /合成杯|18 : 17|去看台/);
      h.unload();
    },
  );
}

test('WATCHWX01 a delayed schedule cannot repopulate a revoked or mismatched match', async () => {
  const h = await visit('match');
  const { page, state } = h;
  let resolve;
  state.incoming = new Promise((done) => {
    resolve = done;
  });
  page.lastSchedule = 0;
  const read = page.loadSchedule();
  state.snapshot.publicMatchId = other;
  await page.load();
  resolve(ok(state.rows));
  await read;
  assert.equal(page.data.snapshot, null);
  assert.equal(page.data.unavailable, true);
  assert.deepEqual(page.data.gameRows, []);
  h.unload();
});

test('WATCHWX01 a late score correction wins over the day list, mismatching quarter totals are withheld', async () => {
  const h = await visit('match');
  const { page, state } = h;
  assert.deepEqual(
    page.data.columns.map((c) => c.home),
    [11, 7, '—', '—'],
  );
  state.snapshot.score.home = 22;
  await page.load();
  assert.deepEqual(page.data.columns, []);
  assert.equal(page.data.gameRows.find((row) => row.current).score.home, 22);
  page.another(tap({ id: other }));
  page.another(tap({ id: next }));
  assert.deepEqual(
    h.wx.calls.filter((c) => c.type === 'redirectTo').map((c) => c.url),
    ['/pages/match/index?event=' + event + '&match=' + next],
  );
  h.unload();
});

test('WATCHWX01 a schedule row from a different public event cannot populate the event overview', async () => {
  const h = await visit('event');
  h.state.rows[0].publicEventId = other;
  await h.page.load();
  assert.equal(h.page.data.event, null);
  assert.equal(h.page.data.current, null);
  assert.deepEqual(h.page.data.matches, []);
  h.unload();
});

test('WATCHWX01 stripEmbeddedImagePayloads ignores base64 image bytes while still catching real NaN, undefined, or live badges', () => {
  const safeWithBase64NaN =
    '<img src="data:image/jpeg;base64,/9j/4AAQSkZJRgNaNundefinedAAA=" alt="球场封面"><div class="score">78 : 64</div>';
  assert.doesNotMatch(stripEmbeddedImagePayloads(safeWithBase64NaN), /undefined|NaN|直播中/);

  const realNaNScore =
    '<img src="data:image/png;base64,iVBORw0KGgoAAA="><div class="score">NaN : 64</div>';
  assert.match(stripEmbeddedImagePayloads(realNaNScore), /undefined|NaN|直播中/);

  const realUndefinedAttr = '<div data-team="undefined"><span>78 : 64</span></div>';
  assert.match(stripEmbeddedImagePayloads(realUndefinedAttr), /undefined|NaN|直播中/);

  const realBrokenImgSrc = '<img src="undefined"><div>78 : 64</div>';
  assert.match(stripEmbeddedImagePayloads(realBrokenImgSrc), /undefined|NaN|直播中/);

  const realLiveText = '<div>直播中</div>';
  assert.match(stripEmbeddedImagePayloads(realLiveText), /undefined|NaN|直播中/);
});

test('public calendar includes play-in days with seed labels but no fabricated match ID', async () => {
  const h = await visit('event');
  const { page, state } = h;
  state.playinSlots = [
    {
      slotCode: 'P01',
      homeSourceLabel: 'A组第2名',
      awaySourceLabel: 'C组第3名',
      startsAt: '2099-01-02T11:30:00Z',
      status: 'WAITING_GROUPS',
      publicMatchId: null,
      courtName: '主场',
    },
  ];
  await page.load();
  assert.equal(page.data.matchDates.length, 3);
  page.selectDay(tap({ day: '2099-01-02' }));
  assert.equal(page.data.dayRows.length, 0);
  assert.equal(page.data.reminders.length, 0);
  for (const width of [320, 390, 430]) {
    const view = h.render(width);
    assert.match(view, /A组第2名 VS C组第3名/);
    assert.match(view, /19:30/);
  }
  state.playinSlots[0].publicMatchId = match;
  await page.load();
  assert.equal(page.data.matchDates.length, 2);
});
