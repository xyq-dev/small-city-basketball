const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const tap = (dataset) => ({ currentTarget: { dataset } });

// The member read uses its existing authorization contract. Closing or switching the
// binding must invalidate a delayed read so private names cannot reopen an old view.
test('UIR01 player detail loading settles and a closed detail cannot be revived by a late read', async () => {
  const h = loadPage({ root, route: 'pages/memberships/index' });
  h.page.onLoad();
  h.page.setData({ items: [{ bindingId: 'active', status: 'ACTIVE' }], selectedId: 'active' });
  const tm = h.requireLocal('utils/team-membership.js');
  let finish;
  tm.createRepository = () => ({
    membershipTeam: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const request = h.page.openSelected();
  assert.equal(h.page.data.teamLoading, true);
  h.page.closeTeam();
  finish({ teamName: '不可复活的旧名单', members: [{ name: '旧成员' }] });
  await request;
  assert.equal(h.page.data.team, null);
  assert.equal(h.page.data.teamLoading, false);
});

test('UIR01 player detail ignores ended bindings and reports failed private reads without member details', async () => {
  const h = loadPage({ root, route: 'pages/memberships/index' });
  h.page.onLoad();
  h.page.setData({
    items: [
      { bindingId: 'ended', status: 'ENDED' },
      { bindingId: 'active', status: 'ACTIVE' },
    ],
  });
  let requests = 0;
  h.requireLocal('utils/team-membership.js').createRepository = () => ({
    membershipTeam: async () => {
      requests++;
      throw { status: 404, message: '成员关系已失效' };
    },
  });
  await h.page.open(tap({ id: 'ended' }));
  assert.equal(requests, 0);
  await h.page.open(tap({ id: 'active' }));
  assert.equal(requests, 1);
  assert.equal(h.page.data.teamLoading, false);
  assert.equal(h.page.data.team, null);
  assert.match(h.page.data.error, /成员关系已失效/);
});

test('UIR01 booking overview keeps real terms and fulfillment reachable without enabling cancellation', () => {
  const h = loadPage({ root, route: 'pages/local-bookings/index' });
  h.page.setData({
    selected: {
      id: 'booking-id',
      title: '真实预约',
      status: 'COMPLETED',
      statusText: '已完成',
      canCancel: false,
      terms: '原下单合作约定',
    },
  });
  h.page.toggleTerms();
  assert.equal(h.page.data.termsOpen, true);
  const html = buildPreview({
    root,
    route: h.page.route,
    data: h.page.data,
    width: 320,
    height: 844,
  }).phone;
  assert.match(html, /原下单合作约定/);
  assert.match(html, /<button[^>]*disabled[^>]*>取消预约<\/button>/);
  h.page.startCancel();
  assert.equal(h.page.data.cancelOpen, false);
  h.page.serviceTab(tap({ key: 'actions' }));
  assert.equal(h.page.data.serviceTab, 'actions');
  h.page.backToBooking();
  assert.equal(h.page.data.serviceTab, 'overview');
});

test('UIR01 visitor team archive retains public statistics and opens only the existing join-code flow', () => {
  const h = loadPage({ root, route: 'pages/public-archive/index' });
  h.page.setData({
    kind: 'TEAM',
    archive: {
      kind: 'TEAM',
      displayName: '已授权球队',
      confirmedMatchCount: 2,
      recordedMatchCount: 2,
      recentRecords: [],
      members: [{ name: '不可展示私人成员', phone: '不可展示联系方式' }],
    },
  });
  const html = buildPreview({
    root,
    route: h.page.route,
    data: h.page.data,
    width: 320,
    height: 844,
  }).phone;
  assert.match(html, /已授权球队/);
  assert.match(html, /私密成员已隐藏/);
  assert.doesNotMatch(html, /不可展示私人成员|不可展示联系方式/);
  h.page.joinWithCode();
  assert.equal(h.wx.calls.at(-1).url, '/pages/team-join/index');
  h.page.setData({ archive: { kind: 'PLAYER' } });
  const before = h.wx.calls.length;
  h.page.joinWithCode();
  assert.equal(h.wx.calls.length, before);
});
