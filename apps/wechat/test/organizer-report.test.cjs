const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage } = require('./helpers/native-page.cjs');
const root = path.resolve(__dirname, '..');
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const query = { orgId: id(1), eventId: id(2), matchId: id(3) };
const tap = (key) => ({ currentTarget: { dataset: { key } } });
function mock() {
  const h = loadPage({ root, route: 'pages/organizer/report' });
  const state = {
    revision: 1,
    writes: [],
    game: {
      ...query,
      version: 1,
      confirmationId: id(4),
      regulation: 4,
      periods: [{ period: 5, home: 7, away: 6 }],
      method: 'RULES',
      title: '赛果',
      body: '赛后简报',
      published: false,
      posterBase64: 'AAA=',
    },
  };
  h.wx.pageScrollTo = () => {};
  h.wx.showModal = (o) => o.success({ confirm: true });
  const api = h.requireLocal('utils/api.js');
  const client = {
    sessionRevision: () => state.revision,
    hasSession: () => true,
    request: async (url, method, body) => {
      assert.equal(api.pathAllowed(url, method), true);
      if (method === 'POST') {
        state.writes.push(structuredClone(body));
        state.game = {
          ...state.game,
          version: state.game.version + 1,
          published: body.action === 'PUBLISH',
        };
      }
      return { data: state.game };
    },
  };
  api.getClient = () => client;
  h.page.onLoad(query);
  return { ...h, state, client };
}
test('private preview is mandatory, score is never user supplied and unpublished text can be edited', async () => {
  const { page, state } = mock();
  await page.onShow();
  assert.equal(page.data.game.periods[0].label, '加1');
  await page.write(tap('PUBLISH'));
  assert.equal(state.writes.length, 0);
  page.edit();
  await page.write(tap('SAVE'));
  assert.deepEqual(state.writes[0], {
    action: 'SAVE',
    confirmationId: id(4),
    expectedVersion: 1,
    title: '赛果',
    body: '赛后简报',
  });
  page.preview();
  await page.write(tap('PUBLISH'));
  assert.deepEqual(state.writes[1], {
    action: 'PUBLISH',
    confirmationId: id(4),
    expectedVersion: 2,
    reviewed: true,
  });
  assert.equal(page.data.game.published, true);
  await page.write(tap('UNPUBLISH'));
  assert.equal(page.data.game.published, false);
  page.onHide();
  assert.equal(page.data.game, null);
});
test('mismatched match, stale modal and unacknowledged writes cannot publish', async () => {
  const { page, state, client, wx } = mock();
  await page.onShow();
  page.preview();
  wx.showModal = (o) => {
    state.revision++;
    o.success({ confirm: true });
  };
  await page.write(tap('PUBLISH'));
  assert.equal(state.writes.length, 0);
  state.game.matchId = id(22);
  await page.load();
  assert.equal(page.data.game, null);
  state.game.matchId = id(3);
  await page.load();
  wx.showModal = (o) => o.success({ confirm: true });
  client.request = async () => {
    throw { status: 409 };
  };
  page.preview();
  await page.write(tap('PUBLISH'));
  assert.equal(page.data.blocked, true);
});
test('spectators fetch only a matching current released poster and reject late images on withdrawal', async () => {
  const h = loadPage({ root, route: 'pages/match/index' });
  const { page } = h,
    api = h.requireLocal('utils/api.js');
  page.event = 'e'.repeat(43);
  page.matchId = 'm'.repeat(43);
  page.setData({ snapshot: { version: 3, report: { version: 2 } } });
  const data = {
    publicEventId: page.event,
    publicMatchId: page.matchId,
    matchVersion: 3,
    reportVersion: 2,
    posterBase64: 'AAA=',
  };
  const client = {
    requestPublic: async (url) => {
      assert.equal(api.pathAllowed(url), true);
      assert.equal(api.pathAllowed(url, 'POST'), false);
      return { data };
    },
  };
  api.getClient = () => client;
  await page.togglePoster();
  assert.equal(page.data.poster, 'data:image/png;base64,AAA=');
  await page.togglePoster();
  const pending = page.togglePoster();
  page.revoke();
  await pending;
  assert.equal(page.data.poster, '');
});
