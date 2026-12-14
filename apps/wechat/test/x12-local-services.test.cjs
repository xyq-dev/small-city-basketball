const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage, loadComponent, createWx } = require('./helpers/native-page.cjs');
const { parseWxml, eventHandlers } = require('./helpers/wxml.cjs');
const { renderWxml } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const equal = (a, b) =>
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
const preview = (route, data) => {
  const globalComponents = JSON.parse(
    fs.readFileSync(path.join(root, 'app.json'), 'utf8'),
  ).usingComponents;
  const pageConfig = path.join(root, route + '.json');
  const pageComponents = fs.existsSync(pageConfig)
    ? JSON.parse(fs.readFileSync(pageConfig, 'utf8')).usingComponents || {}
    : {};
  return {
    phone: renderWxml(fs.readFileSync(path.join(root, route + '.wxml'), 'utf8'), data, {
      root,
      pageDirectory: path.dirname(path.join(root, route)),
      usingComponents: { ...globalComponents, ...pageComponents },
      globalComponents,
    }),
  };
};
const U = '10000000-0000-4000-8000-000000000001',
  V = '10000000-0000-4000-8000-000000000002',
  L = '20000000-0000-4000-8000-000000000001',
  B = '30000000-0000-4000-8000-000000000001',
  S = '40000000-0000-4000-8000-000000000001',
  R = '50000000-0000-4000-8000-000000000001',
  O = '60000000-0000-4000-8000-000000000001',
  T = '70000000-0000-4000-8000-000000000001',
  M = '80000000-0000-4000-8000-000000000001',
  C = '90000000-0000-4000-8000-000000000001';
const point = { latitude: 22.9, longitude: 111, coordinateSystem: 'GCJ02' };
const region = { catalogVersion: 'synthetic-catalog-v1', regionId: R };
const selection = { mode: 'REGION', ...region, label: '合成市', level: 'CITY' };
const envelope = (data) => ({ data, meta: { requestId: 'synthetic-x12' } });
const listing = (extra = {}) => ({
  id: L,
  kind: 'COURT',
  title: '合成球场',
  description: '合成经营方发布的真实档期测试资料',
  address: '合成市合成路1号',
  region,
  point,
  coverageRegionIds: [R],
  status: 'APPROVED',
  version: 2,
  providerConfirmed: true,
  qualifiedUntil: '2028-06-01T10:00:00Z',
  published: true,
  organizationName: '合成机构',
  distanceMeters: null,
  distanceLabel: null,
  ...extra,
});
const slot = (extra = {}) => ({
  id: S,
  listingId: L,
  startsAt: '2028-05-01T01:00:00Z',
  endsAt: '2028-05-01T03:00:00Z',
  status: 'OPEN',
  version: 1,
  available: true,
  ...extra,
});
const booking = (extra = {}) => ({
  id: B,
  listingId: L,
  slotId: S,
  status: 'HELD',
  version: 1,
  startsAt: slot().startsAt,
  endsAt: slot().endsAt,
  holdExpiresAt: '2028-04-01T00:10:00Z',
  title: '合成球场',
  kind: 'COURT',
  address: '合成市合成路1号',
  location: point,
  terms: '合成合作约定',
  reason: null,
  change: null,
  paymentStatus: 'NOT_ENABLED',
  canActAs: 'BUYER',
  ...extra,
});
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const tap = (dataset = {}, value = '') => ({ currentTarget: { dataset }, detail: { value } });
const ticks = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
function harness(
  name = 'local',
  {
    request,
    storage = new Map(),
    user = U,
    sessionExtra = {},
    modalAnswers = [true, true, true],
  } = {},
) {
  const calls = [],
    listeners = new Set();
  let rev = 0,
    viewer = user;
  const session = () => ({
    user: { id: viewer },
    organizations: [{ id: O, name: '合成机构', role: 'ORG_OWNER' }],
    teamContexts: [{ orgId: O, organizationName: '合成机构', teamId: T, teamName: '合成球队' }],
    ...sessionExtra,
  });
  const client = {
    sessionRevision: () => rev,
    onSessionChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    hasSession: () => true,
    async request(url, method = 'GET', body, anonymous = false) {
      calls.push({ url, method, body, anonymous });
      if (url === '/v1/auth/session') return envelope(session());
      return request
        ? await request({ url, method, body, anonymous })
        : envelope({
            items: [],
            nextCursor: null,
            locationCapability: { enabled: false, coordinateSystem: 'GCJ02' },
            queryOrigin: 'REGION',
            truncated: false,
          });
    },
    requestPublic(url) {
      return this.request(url, 'GET', undefined, true);
    },
  };
  const api = { getClient: () => client, uuid: (v) => v, publicId: (v) => v };
  const wx = createWx({ storage, modalAnswers });
  wx.getLocation = () => {
    throw new Error('Unexpected automatic location request');
  };
  wx.openLocation = (o) => calls.push({ navigation: o });
  wx.setClipboardData = (o) => wx.calls.push({ type: 'clipboard', data: o.data });
  const h = loadPage({
    root,
    route: 'pages/' + name + '/index',
    wx,
    modules: { './api': api, '../../utils/api': api },
    globals: { getApp: () => ({ globalData: {} }) },
  });
  h.page.onLoad?.({});
  return {
    ...h,
    calls,
    client,
    storage,
    switchUser(next) {
      viewer = next;
      rev++;
      for (const fn of [...listeners]) fn();
    },
  };
}
function searchData(items = []) {
  return {
    items,
    nextCursor: null,
    locationCapability: { enabled: false, coordinateSystem: 'GCJ02' },
    queryOrigin: 'REGION',
    truncated: false,
  };
}

test('nationwide navigation has four finite destinations and preserves video through events', () => {
  const h = loadComponent({
    root,
    route: 'components/navigation/index',
    properties: { active: 'Video' },
  });
  equal(
    h.instance.data.items.map((v) => v.label),
    ['首页', '赛事', '直播', '我的'],
  );
  h.instance.go(tap({ key: 'Events' }));
  assert.equal(h.wx.calls.length, 0);
  h.instance.go(tap({ key: 'Local' }));
  h.instance.go(tap({ key: 'Teams' }));
  assert.equal(h.wx.calls.length, 0);
  h.instance.go(tap({ key: 'Live' }));
  assert.equal(h.wx.calls.at(-1).url, '/pages/watch/index?mode=live');
  const services = loadPage({ root, route: 'pages/all-services/index' });
  for (const key of ['teams', 'local']) {
    services.page.open(tap({ key }));
    assert.equal(services.wx.calls.at(-1).url, '/pages/' + key + '/index');
  }
  assert.match(fs.readFileSync(path.join(root, 'pages/home/index.wxml'), 'utf8'), /图片视频/);
});

test('all four actual templates compile in the native harness and event handlers exist', () => {
  for (const name of ['local', 'local-manage', 'local-bookings', 'local-matchups']) {
    const h = harness(name),
      source = fs.readFileSync(path.join(root, 'pages', name, 'index.wxml'), 'utf8');
    for (const handler of eventHandlers(parseWxml(source)))
      assert.equal(typeof h.page[handler], 'function', name + ':' + handler);
    assert.doesNotThrow(() => preview(h.page.route, h.page.data));
  }
});

test('public first view never requests location and sends no precise coordinates in URL', async () => {
  const h = harness('local', { request: () => envelope(searchData([listing()])) });
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.items.length, 1);
  assert.equal(h.calls[0].anonymous, true);
  assert.equal(h.calls[0].method, 'POST');
  assert.equal(h.calls[0].url, '/v1/public/local-search');
  assert.equal(h.storage.size, 0);
  h.page.setData({ selection });
  h.wx.getLocation = (o) => o.fail({ errMsg: 'permission denied' });
  await h.page.locate();
  assert.match(h.page.data.locationError, /手动选城/);
  assert.equal(h.page.data.hasOrigin, false);
  assert.equal(h.storage.size, 0);
});

test('explicit location uses only page memory and an out-of-date callback cannot revive it', async () => {
  const h = harness('local', { request: () => envelope(searchData()) });
  h.page.onShow();
  await h.flush();
  h.page.setData({ selection });
  let callback;
  h.wx.getLocation = (o) => {
    callback = o;
  };
  const task = h.page.locate();
  assert.equal(callback.type, 'gcj02');
  h.page.onHide();
  callback.success(point);
  await task;
  assert.equal(h.page.data.hasOrigin, false);
  assert.equal(h.storage.size, 0);
  assert.equal(h.calls.length, 1);
  h.page._hidden = false;
  h.wx.getLocation = (o) => o.success(point);
  await h.page.locate();
  assert.equal(h.page.data.hasOrigin, true);
  const call = h.calls.at(-1);
  equal(call.body.point, point);
  assert.equal(call.url.includes('latitude'), false);
  h.page.onHide();
  assert.equal(h.page.data.hasOrigin, false);
  assert.equal(h.storage.size, 0);
});

for (const phase of ['device', 'reverse', 'search']) {
  for (const outcome of ['success', 'failure']) {
    test(`UIR01 all services ignores late ${phase} location ${outcome}`, async () => {
      const response = deferred();
      const h = harness('local', {
        request: ({ url, body }) => {
          if (url.endsWith('local-location') || (phase === 'search' && body.point))
            return response.promise;
          return envelope({
            ...searchData([listing({ id: body.point ? L : V })]),
            locationCapability: { enabled: true, coordinateSystem: 'GCJ02' },
          });
        },
      });
      h.page.onShow();
      await h.flush();
      if (phase !== 'reverse') h.page.setData({ selection });
      let callback;
      h.wx.getLocation = (options) => {
        callback = options;
      };
      h.page.toggleFilters();
      const locating = h.page.locate();
      if (phase !== 'device') {
        callback.success(point);
        await ticks();
      }
      h.page.closeLocalState();
      h.page.clearDistance();
      await h.flush();
      const callsAfterClear = h.calls.length;
      const allQuery = h.calls.filter((call) => call.url === '/v1/public/local-search').at(-1);
      assert.equal(allQuery.body.point, undefined);
      assert.equal(allQuery.body.radiusMeters, undefined);
      assert.equal(h.page.data.items[0].id, V);

      if (phase === 'device') {
        if (outcome === 'success') callback.success(point);
        else callback.fail({ errMsg: 'permission denied' });
      } else if (outcome === 'failure') response.reject(new Error('合成迟到读取失败'));
      else if (phase === 'search') response.resolve(envelope(searchData([listing()])));
      else
        response.resolve(
          envelope({
            candidates: [
              {
                title: '合成区',
                address: '合成地址',
                point,
                sourceCode: '123456',
                source: 'TENCENT',
                kind: 'REVERSE',
                region,
                regionLabel: '合成区',
                regionLevel: 'COUNTY',
              },
            ],
            inventoryVerified: false,
          }),
        );
      await locating;
      await h.flush();
      assert.equal(
        h.calls.length,
        callsAfterClear,
        'cancelled location cannot start another nearby search',
      );
      assert.equal(
        h.page.data.items[0].id,
        V,
        'the all-services result must survive the old response',
      );
      assert.equal(h.page._point, null);
      assert.ok(h.page._detectedPoint == null, 'no stale reverse-location origin');
      assert.equal(h.page.data.hasOrigin, false);
      assert.equal(h.page.data.locationBusy, false);
      assert.equal(h.page.data.locationError, '');
      assert.equal(h.page.data.error, '');
      equal(h.page.data.locatedRegions, []);
      assert.equal(h.storage.size, 0);

      if (phase === 'device' && outcome === 'success') {
        h.wx.getLocation = (options) => options.success(point);
        await h.page.locate();
        equal(h.calls.at(-1).body.point, point);
        assert.equal(h.calls.at(-1).body.radiusMeters, 5000);
        assert.equal(h.page.data.hasOrigin, true);
        h.page.toggleMap();
        assert.equal(h.page.data.mapVisible, true);
        equal(h.page.data.mapCenter, point);
        assert.equal(h.page.data.items[0].id, L);
      }
    });
  }
}

test('location timeout settles once and ignores late success', async () => {
  const h = harness(),
    ls = h.requireLocal('utils/local-services.js');
  let callback;
  const pending = ls.locateOnce(
    {
      getLocation(o) {
        callback = o;
      },
    },
    5,
  );
  await assert.rejects(pending, /定位超时/);
  callback.success(point);
  assert.equal(h.storage.size, 0);
});

test('AMAP and TENCENT candidates are accepted and unknown sources are rejected', () => {
  const ls = harness().requireLocal('utils/local-services.js');
  const base = {
    title: '高州篮球场',
    address: '公开参考地址',
    point,
    sourceCode: '440981',
    kind: 'PLACE',
  };
  assert.equal(ls.candidate({ ...base, source: 'AMAP' }).source, 'AMAP');
  assert.equal(ls.candidate({ ...base, source: 'TENCENT' }).source, 'TENCENT');
  assert.throws(() => ls.candidate({ ...base, source: 'OTHER' }), /地图候选资料无效/);
});

test('denied location keeps the current city choice available for manual selection', async () => {
  const h = harness('local', { request: () => envelope(searchData()) });
  h.page.onShow();
  await h.flush();
  const before = h.page.data.selection;
  h.page.setData({ locationEnabled: true });
  h.wx.getLocation = (o) => o.fail({ errMsg: 'auth deny' });
  await h.page.locate();
  assert.match(h.page.data.locationError, /手动选城/);
  equal(h.page.data.selection, before);
  assert.equal(h.page.data.locationBusy, false);
  assert.equal(h.storage.size, 0);
});

test('POI candidates cannot be interpreted as stock or silently change the selected region', async () => {
  const h = harness('local', {
    request: ({ url }) =>
      url.endsWith('local-location')
        ? envelope({
            candidates: [
              {
                title: '合成地点',
                address: '合成地点地址',
                point,
                sourceCode: '123456',
                source: 'TENCENT',
                kind: 'PLACE',
              },
            ],
            inventoryVerified: false,
          })
        : envelope(searchData()),
  });
  h.page.onShow();
  await h.flush();
  h.page.setData({ selection, placeQuery: '合成' });
  await h.page.searchPlaces();
  assert.equal(h.page.data.places.length, 1);
  assert.equal(h.page.data.items.length, 0);
  await h.page.usePlace(tap({ index: 0, purpose: 'origin' }));
  equal(h.page.data.selection, selection);
  assert.equal(h.page.data.hasOrigin, true);
  assert.equal(h.storage.size, 0);
  const ls = h.requireLocal('utils/local-services.js');
  assert.throws(() => ls.listing(listing({ providerUserId: U })), /格式无效/);
  assert.throws(
    () =>
      ls.candidate({
        title: 'x',
        address: 'x',
        point,
        source: 'TENCENT',
        kind: 'PLACE',
        sourceCode: null,
        available: true,
      }),
    /格式无效/,
  );
});

test('disabled reverse lookup keeps nationwide without requesting device permission', async () => {
  const h = harness('local', { request: () => envelope(searchData()) });
  h.page.onShow();
  await h.flush();
  await h.page.locate();
  assert.match(h.page.data.locationError, /先手动选择/);
  assert.equal(h.calls.length, 1);
  assert.equal(h.page.data.selection.mode, 'NATIONWIDE');
  assert.equal(h.storage.size, 0);
});
test('on-demand reverse lookup suggests an exact catalog region and only explicit confirmation persists the region', async () => {
  const candidate = {
    title: '合成区',
    address: '合成区合成路',
    point,
    sourceCode: '123456',
    source: 'TENCENT',
    kind: 'REVERSE',
    region,
    regionLabel: '合成区',
    regionLevel: 'COUNTY',
  };
  const h = harness('local', {
    request: ({ url }) =>
      url.endsWith('local-location')
        ? envelope({ candidates: [candidate], inventoryVerified: false })
        : envelope({
            ...searchData(),
            locationCapability: { enabled: true, coordinateSystem: 'GCJ02' },
          }),
  });
  h.page.onShow();
  await h.flush();
  h.wx.getLocation = (o) => o.success(point);
  await h.page.locate();
  assert.equal(h.page.data.selection.mode, 'NATIONWIDE');
  assert.equal(h.storage.size, 0);
  assert.equal(h.page.data.locatedRegions.length, 1);
  assert.equal(h.calls.at(-1).body.type, 'REVERSE');
  await h.page.confirmLocatedRegion(tap({ index: 0 }));
  assert.equal(h.page.data.selection.regionId, R);
  assert.equal(h.page.data.selection.level, 'COUNTY');
  assert.equal(h.page.data.hasOrigin, true);
  assert.equal(h.storage.size, 1);
  const stored = JSON.stringify([...h.storage.values()]);
  assert.equal(stored.includes('latitude'), false);
  assert.equal(stored.includes('longitude'), false);
  assert.equal(h.calls.at(-1).url, '/v1/public/local-search');
});
test('a reverse lookup that arrives after leaving the page cannot present or select a city', async () => {
  const d = deferred(),
    h = harness('local', {
      request: ({ url }) =>
        url.endsWith('local-location')
          ? d.promise
          : envelope({
              ...searchData(),
              locationCapability: { enabled: true, coordinateSystem: 'GCJ02' },
            }),
    });
  h.page.onShow();
  await h.flush();
  h.wx.getLocation = (o) => o.success(point);
  const task = h.page.locate();
  await ticks();
  h.page.onHide();
  d.resolve(
    envelope({
      candidates: [
        {
          title: '合成区',
          address: '合成地址',
          point,
          sourceCode: '123456',
          source: 'TENCENT',
          kind: 'REVERSE',
          region,
          regionLabel: '合成区',
          regionLevel: 'COUNTY',
        },
      ],
      inventoryVerified: false,
    }),
  );
  await task;
  assert.equal(h.page.data.locatedRegions.length, 0);
  assert.equal(h.page.data.selection.mode, 'NATIONWIDE');
  assert.equal(h.storage.size, 0);
});

test('closing a detail prevents late server data from reopening the booking form', async () => {
  const d = deferred(),
    h = harness('local', { request: () => d.promise });
  h.page._hidden = false;
  const task = h.page.showDetail(L);
  h.page.closeDetail();
  d.resolve(
    envelope({
      listing: listing(),
      slots: [slot()],
      terms: '合成合作约定',
      paymentStatus: 'NOT_ENABLED',
    }),
  );
  await task;
  assert.equal(h.page.data.detail, null);
});

test('unknown writes keep their actor-scoped original payload and receipt lookup never generates a second command', async () => {
  let unknown = true;
  const h = harness('local-bookings', {
    request: async ({ url }) => {
      if (url.includes('/receipts/')) throw { status: 404, message: '未找到' };
      if (url.endsWith('/commands')) {
        if (unknown) throw { code: 'NETWORK_ERROR', message: '合成网络中断' };
        return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
      }
      return envelope({ items: [booking()], limit: 200 });
    },
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.input(tap({}, '核对合成锁位'));
  await h.page.command(tap({ type: 'CONFIRM' }));
  assert.ok(h.page.data.pending);
  const original = structuredClone(h.page.data.pending);
  const ls = h.requireLocal('utils/local-services.js');
  equal(ls.readPending(h.wx, U).record, original);
  await h.page.recover();
  equal(h.page.data.pending, original);
  unknown = false;
  await h.page.retry();
  assert.equal(h.page.data.pending, null);
  const writes = h.calls.filter((c) => c.url.endsWith('/commands'));
  assert.equal(writes.length, 2);
  equal(writes[0].body, writes[1].body);
  assert.equal(h.storage.size, 0);
});

test('account change clears private forms and an old write cannot publish another actor result', async () => {
  const d = deferred(),
    h = harness('local-bookings', {
      request: ({ url }) =>
        url.endsWith('/commands') ? d.promise : envelope({ items: [booking()], limit: 200 }),
    });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.input(tap({}, '核对合成锁位'));
  const task = h.page.command(tap({ type: 'CONFIRM' }));
  await ticks();
  assert.ok(h.page.data.pending);
  h.switchUser(V);
  d.resolve(envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 }));
  await task;
  assert.equal(h.page.data.items.length, 0);
  assert.equal(h.page.data.selected, null);
  assert.equal(h.page.data.pending, null);
  assert.equal(h.page.data.reason, '');
  const ls = h.requireLocal('utils/local-services.js');
  assert.ok(ls.readPending(h.wx, U).record);
  assert.equal(ls.readPending(h.wx, V).record, null);
});

test('failed local persistence prevents sending a mutation', async () => {
  const h = harness('local-bookings', {
    request: () => envelope({ items: [booking()], limit: 200 }),
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.input(tap({}, '核对合成锁位'));
  h.wx.setStorageSync = () => {
    throw new Error('full');
  };
  await h.page.command(tap({ type: 'CONFIRM' }));
  assert.match(h.page.data.error, /未发送/);
  assert.equal(
    h.calls.some((c) => c.method === 'POST'),
    false,
  );
});

test('provider and buyer UI each offer only their own fulfillment commands and changes require the other party', () => {
  const h = harness(),
    ls = h.requireLocal('utils/local-services.js');
  equal(
    ls.booking(booking()).actions.map((v) => v.type),
    ['CONFIRM', 'CANCEL'],
  );
  equal(
    ls
      .booking(booking({ status: 'REQUESTED', kind: 'REFEREE', canActAs: 'PROVIDER' }))
      .actions.map((v) => v.type),
    ['ACCEPT', 'DECLINE', 'CANCEL'],
  );
  assert.equal(
    ls
      .booking(booking({ status: 'ARRIVED', canActAs: 'ADMIN' }))
      .actions.some((v) => v.type === 'DELIVER'),
    false,
  );
  const b = harness('local-bookings');
  b.page._viewer = U;
  b.page.setData({
    items: [
      ls.booking(
        booking({
          status: 'CONFIRMED',
          change: {
            slotId: S,
            proposedBy: U,
            reason: '合成改期请求',
            startsAt: slot().startsAt,
            endsAt: slot().endsAt,
          },
        }),
      ),
    ],
  });
  b.page.select(tap({ id: B }));
  assert.equal(b.page.data.selected.canRespondChange, false);
});

test('independent review requires both explicit checks and its qualification deadline', async () => {
  const h = harness('local-manage');
  h.page._viewer = U;
  h.page.setData({
    selected: {
      listing: { ...listing({ status: 'PENDING' }), providerUserId: V },
      capabilities: {
        canManage: false,
        canReview: true,
        canSuspend: false,
        canConfirmProvider: false,
      },
      slots: [],
      terms: '合成合作约定',
    },
    reason: '已独立线下核验',
  });
  await h.page.command(tap({ type: 'APPROVE' }));
  assert.match(h.page.data.error, /分别确认/);
  assert.equal(h.calls.length, 0);
  h.page.setData({ qualificationChecked: true, scopeChecked: true });
  await h.page.command(tap({ type: 'APPROVE' }));
  assert.match(h.page.data.error, /北京时间/);
  assert.equal(h.calls.length, 0);
  h.page.setData({ qualificationChecked: false, scopeChecked: false });
  const html = preview(h.page.route, h.page.data).phone;
  assert.match(html, /执业许可/);
  assert.doesNotMatch(html, /type="checkbox" checked/);
});

test('team invite uses a real confirmed court booking and a finite team card rather than trusted client identity', async () => {
  const h = harness('local-matchups', {
    request: ({ url }) =>
      envelope(
        url === '/v1/local-matchups'
          ? { items: [], limit: 200 }
          : {
              items: [
                booking({ status: 'CONFIRMED' }),
                booking({ id: M, status: 'CONFIRMED', kind: 'REFEREE' }),
              ],
              limit: 200,
            },
      ),
  });
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.courtBookings.length, 1);
  h.page.input(tap({ field: 'opponentCard' }, 'javascript:evil'));
  h.page.opponent();
  assert.equal(h.page.data.opponent, null);
  h.page.input(tap({ field: 'opponentCard' }, '/pages/team/index?orgId=' + C + '&teamId=' + M));
  h.page.opponent();
  assert.equal(h.page.data.opponent.teamId, M);
  h.page.card();
  assert.equal(h.wx.calls.at(-1).data, '/pages/team/index?orgId=' + O + '&teamId=' + T);
});

test('a court checkin secret appears only in the original response and is cleared when the page leaves', async () => {
  const code = 'abcdef0123456789abcdef0123456789';
  let version = 1;
  const h = harness('local-bookings', {
    request: ({ url }) => {
      if (url.endsWith('/checkin')) {
        version = 2;
        return envelope({
          receipt: { resourceType: 'BOOKING', resourceId: B, version: 2 },
          checkin: { code, expiresAt: '2028-05-01T01:10:00Z' },
        });
      }
      return envelope({ items: [booking({ status: 'CONFIRMED', version })], limit: 200 });
    },
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  await h.page.issueCheckin();
  assert.equal(h.page.data.checkinDisplay.code, code);
  assert.equal(h.storage.size, 0);
  h.page.copyCheckin();
  assert.equal(h.wx.calls.at(-1).data, code);
  h.page.onHide();
  assert.equal(h.page.data.checkinDisplay, null);
  assert.equal(h.page.data.checkinInput, '');
  assert.equal(JSON.stringify([...h.storage.values()]).includes(code), false);
});

test('unknown checkin redemption persists its command but never its credential, and requires the same code to retry', async () => {
  const code = 'abcdef0123456789abcdef0123456789';
  let failed = true;
  const h = harness('local-bookings', {
    request: ({ url }) => {
      if (url.endsWith('/commands')) {
        if (failed) throw { code: 'NETWORK_ERROR', message: '合成断网' };
        return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
      }
      return envelope({
        items: [booking({ status: 'CONFIRMED', canActAs: 'PROVIDER' })],
        limit: 200,
      });
    },
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.input(tap({}, '现场持需求方码核销'));
  h.page.input(tap({ field: 'checkinInput' }, code));
  await h.page.command(tap({ type: 'REDEEM_CHECKIN' }));
  assert.ok(h.page.data.pending);
  const original = h.page.data.pending.body.commandId;
  assert.equal(Object.hasOwn(h.page.data.pending.body, 'checkinCode'), false);
  assert.equal(JSON.stringify([...h.storage.values()]).includes(code), false);
  h.page.onHide();
  h.page.onShow();
  await h.flush();
  await h.page.retry();
  assert.match(h.page.data.error, /不会保存到本机/);
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
  h.page.input(tap({ field: 'checkinInput' }, code));
  failed = false;
  await h.page.retry();
  const writes = h.calls.filter((c) => c.method === 'POST');
  assert.equal(writes[1].body.commandId, original);
  assert.equal(writes[1].body.checkinCode, code);
  assert.equal(h.storage.size, 0);
});

test('an issuing response arriving after the page is hidden never restores the plaintext code', async () => {
  const d = deferred(),
    code = 'abcdef0123456789abcdef0123456789';
  const h = harness('local-bookings', {
    request: ({ url }) =>
      url.endsWith('/checkin')
        ? d.promise
        : envelope({ items: [booking({ status: 'CONFIRMED' })], limit: 200 }),
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  const task = h.page.issueCheckin();
  await ticks();
  h.page.onHide();
  d.resolve(
    envelope({
      receipt: { resourceType: 'BOOKING', resourceId: B, version: 2 },
      checkin: { code, expiresAt: '2028-05-01T01:10:00Z' },
    }),
  );
  await task;
  assert.equal(h.page.data.checkinDisplay, null);
  assert.equal(JSON.stringify([...h.storage.values()]).includes(code), false);
});

test('local booking feedback uses only the selected server booking and completion gates reviews', () => {
  const h = harness('local-bookings'),
    ls = h.requireLocal('utils/local-services.js'),
    ui = h.requireLocal('utils/ui.js');
  ui.routes.governance = '/pages/governance/index';
  ui.routes['governance-reviews'] = '/pages/governance-reviews/index';
  h.page.setData({ items: [ls.booking(booking({ status: 'CONFIRMED' }))] });
  h.page.select(tap({ id: B }));
  h.page.governance(tap({ kind: 'review' }));
  assert.equal(h.wx.calls.length, 0);
  h.page.governance(tap({ kind: 'case' }));
  assert.equal(
    h.wx.calls.at(-1).url,
    '/pages/governance/index?sourceKind=LOCAL_BOOKING&sourceId=' + B,
  );
  h.page.setData({ items: [ls.booking(booking({ status: 'COMPLETED' }))] });
  h.page.select(tap({ id: B }));
  h.page.governance(tap({ kind: 'review' }));
  assert.equal(
    h.wx.calls.at(-1).url,
    '/pages/governance-reviews/index?sourceKind=LOCAL_BOOKING&sourceId=' + B,
  );
  h.page.setData({ busy: true });
  const count = h.wx.calls.length;
  h.page.governance(tap({ kind: 'case' }));
  assert.equal(h.wx.calls.length, count);
});

const mapBounds = {
  southwest: { latitude: 22.8, longitude: 110.9 },
  northeast: { latitude: 23, longitude: 111.1 },
  coordinateSystem: 'GCJ02',
};
function mapData(body, items = [listing({ id: V })], nextCursor = null) {
  return {
    ...searchData(items),
    nextCursor,
    locationCapability: { enabled: false, coordinateSystem: 'GCJ02', viewportSearch: true },
    queryOrigin: 'VIEWPORT',
    searchArea: {
      mode: 'VIEWPORT',
      bounds: body.viewport,
      center: {
        latitude: (body.viewport.southwest.latitude + body.viewport.northeast.latitude) / 2,
        longitude: (body.viewport.southwest.longitude + body.viewport.northeast.longitude) / 2,
        coordinateSystem: 'GCJ02',
      },
      scopeLabel: body.regionId ? 'SELECTED_REGION' : 'MAP_AREA',
    },
  };
}
async function mapHarness(request, modalAnswers) {
  const h = harness('local', {
    modalAnswers,
    request: ({ body }) =>
      body.viewport
        ? request(body)
        : envelope({
            ...searchData([listing()]),
            locationCapability: { enabled: false, coordinateSystem: 'GCJ02', viewportSearch: true },
          }),
  });
  h.wx.createMapContext = (id, page) => {
    assert.equal(id, 'local-map');
    assert.equal(page, h.page);
    return { getRegion: (o) => o.success(mapBounds) };
  };
  h.page.onShow();
  await h.flush();
  h.page.setData({ selection });
  h.page.toggleMap();
  h.page.regionChanged({ type: 'end', causedBy: 'update' });
  return h;
}
function drag(page, scale = 14) {
  page.regionChanged({ type: 'begin', causedBy: 'drag' });
  page.regionChanged({ type: 'end', detail: { causedBy: 'drag', scale } });
}

test('R6MAP drag only marks dirty; explicit viewport POST requires no location and keeps city/address', async () => {
  const h = await mapHarness((body) => envelope(mapData(body)));
  h.page.setData({ serviceAddress: '已确认实际地址', servicePlace: { point } });
  const calls = h.calls.length;
  drag(h.page);
  await ticks();
  assert.equal(h.calls.length, calls);
  assert.equal(h.page.data.viewportDirty, true);
  await h.page.searchThisArea();
  const sent = h.calls.at(-1);
  equal(sent.body.viewport, mapBounds);
  assert.equal(sent.method, 'POST');
  assert.equal(sent.url, '/v1/public/local-search');
  assert.equal(sent.body.searchVersion, 2);
  assert.equal(sent.body.regionId, R);
  assert.equal(sent.body.point, undefined);
  assert.equal(sent.body.radiusMeters, undefined);
  equal(h.page.data.selection, selection);
  assert.equal(h.page.data.serviceAddress, '已确认实际地址');
  equal(h.page.data.servicePlace, { point });
  assert.equal(h.page.data.items[0].id, V);
  assert.equal(h.page.data.markers.length, 1);
  assert.equal(h.page.data.viewportDirty, false);
  assert.match(h.page.data.mapScopeLabel, /合成市/);
  assert.equal(h.storage.size, 0);
  assert.doesNotThrow(() => preview(h.page.route, h.page.data));
});

test('R6MAP late getRegion snapshot cannot search after another gesture or context change', async () => {
  const h = await mapHarness((body) => envelope(mapData(body)));
  let read;
  h.wx.createMapContext = () => ({
    getRegion: (o) => {
      read = o;
    },
  });
  const start = h.calls.length;
  const task = h.page.searchThisArea();
  drag(h.page);
  read.success(mapBounds);
  await task;
  assert.equal(h.calls.length, start);
  assert.equal(h.page.data.viewportBusy, false);
  const second = h.page.searchThisArea();
  h.page.input(tap({ field: 'q' }, '新关键词'));
  read.success(mapBounds);
  await second;
  assert.equal(h.calls.length, start);
  assert.equal(h.page.data.nextCursor, null);
});

test('R6MAP an in-flight search never replaces prior list after drag, program move, or session reset', async () => {
  for (const change of [
    (p) => drag(p),
    (p) => p.setMapView({ latitude: 23.1, longitude: 111.2, coordinateSystem: 'GCJ02' }, 15),
    (p) => p.onSessionReset(),
    (p) => p.onHide(),
  ]) {
    const response = deferred();
    let query;
    const h = await mapHarness((body) => {
      query = body;
      return response.promise;
    });
    const task = h.page.searchThisArea();
    await ticks();
    change(h.page);
    response.resolve(envelope(mapData(query)));
    await task;
    assert.notEqual(h.page.data.items[0]?.id, V);
    assert.equal(h.page.data.viewportBusy, false);
  }
});

test('R6MAP paging deduplicates IDs, preserves map view, and pauses until moved area is restored', async () => {
  const h = await mapHarness((body) =>
    envelope(
      mapData(
        body,
        body.cursor ? [listing({ id: V }), listing({ id: B })] : [listing({ id: V })],
        body.cursor ? null : 'signed_cursor',
      ),
    ),
  );
  drag(h.page, 16);
  await h.page.searchThisArea();
  const original = JSON.stringify(h.page.data.mapCenter);
  h.page.more();
  await ticks();
  assert.equal(JSON.stringify(h.page.data.mapCenter), original);
  equal(
    h.page.data.items.map((v) => v.id),
    [V, B],
  );
  await h.page.searchThisArea();
  drag(h.page);
  const count = h.calls.length;
  h.page.more();
  await ticks();
  assert.equal(h.calls.length, count);
  assert.equal(h.page.data.canRestoreArea, true);
  h.page.restoreArea();
  assert.equal(h.page.data.viewportDirty, false);
  h.page.regionChanged({ type: 'begin', causedBy: 'update' });
  h.page.regionChanged({ type: 'end', causedBy: 'update' });
  assert.equal(h.calls.length, count);
  h.page.more();
  await ticks();
  assert.equal(h.calls.length, count + 1);
  assert.equal(h.page.data.mapScale, 16);
});

test('R6MAP cross-city expansion requires confirmation and never writes global city or actual service place', async () => {
  const h = await mapHarness((body) => envelope(mapData(body)), [false, true]);
  const start = h.calls.length;
  await h.page.expandMapScope();
  assert.equal(h.calls.length, start);
  await h.page.expandMapScope();
  assert.equal(h.calls.at(-1).body.regionId, undefined);
  assert.equal(h.calls.at(-1).body.catalogVersion, undefined);
  equal(h.page.data.selection, selection);
  assert.match(h.page.data.mapScopeLabel, /临时地图范围/);
  assert.equal(h.storage.size, 0);
  h.page.keepCityScope();
  await ticks();
  assert.equal(h.calls.at(-1).body.regionId, R);
});

test('R6MAP request and map failures preserve committed area and offer city-list recovery', async () => {
  let fail = false;
  const h = await mapHarness((body) => {
    if (fail) throw new Error('范围过大，请缩小地图');
    return envelope(mapData(body, [], 'signed_cursor'));
  });
  await h.page.searchThisArea();
  assert.equal(h.page.data.loaded, true);
  assert.equal(h.page.data.items.length, 0);
  assert.equal(h.page.data.viewportMode, true);
  fail = true;
  drag(h.page);
  await h.page.searchThisArea();
  assert.match(h.page.data.mapError, /范围过大/);
  assert.equal(h.page.data.nextCursor, 'signed_cursor');
  assert.equal(h.page.data.canRestoreArea, true);
  h.page.mapFailed();
  assert.match(h.page.data.mapError, /城市列表/);
  h.page.cityList();
  await ticks();
  assert.equal(h.page.data.mapVisible, false);
  assert.equal(h.page.data.viewportMode, false);
  assert.equal(h.calls.at(-1).body.viewport, undefined);
});

test('R6MAP rejects incoherent scope DTO and disables viewport calls against older capability', async () => {
  const h = await mapHarness((body) => {
    const result = mapData(body);
    result.searchArea.center.latitude += 1;
    return envelope(result);
  });
  await h.page.searchThisArea();
  assert.match(h.page.data.mapError, /中心无效/);
  assert.equal(h.page.data.items[0].id, L);
  const old = harness('local', { request: () => envelope(searchData([listing()])) });
  old.page.onShow();
  await old.flush();
  old.page.toggleMap();
  drag(old.page);
  const count = old.calls.length;
  await old.page.searchThisArea();
  assert.equal(old.calls.length, count);
});

test('UIR01 cancellation requires its own reason, a real acknowledgement and the current server action', async () => {
  let cancelled = false;
  const h = harness('local-bookings', {
    request: async ({ url, body }) => {
      if (url.endsWith('/commands')) {
        assert.equal(body.type, 'CANCEL');
        assert.equal(body.reason, '预约计划变更需要取消');
        cancelled = true;
        return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
      }
      return envelope({
        items: [booking(cancelled ? { status: 'CANCELLED', version: 2 } : {})],
        limit: 200,
      });
    },
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  await h.page.command(tap({ type: 'CANCEL' }));
  assert.equal(h.page.data.cancelOpen, true);
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  await h.page.command(tap({ type: 'CANCEL' }));
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 0);
  assert.equal(h.page.data.cancelReady, false);
  h.page.cancelConsent(tap({}, ['cancel']));
  for (const invalid of ['短', 'x'.repeat(501)]) {
    h.page.cancelInput(tap({}, invalid));
    assert.equal(h.page.data.cancelReady, false);
    await h.page.command(tap({ type: 'CANCEL' }));
    assert.equal(h.calls.filter((c) => c.method === 'POST').length, 0);
  }
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  assert.equal(h.page.data.cancelReady, true);
  await h.page.command(tap({ type: 'CANCEL' }));
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
  assert.equal(h.page.data.selected.status, 'CANCELLED');
  assert.equal(h.page.data.selected.canCancel, false);
  assert.equal(h.page.data.cancelOpen, false);
  assert.equal(h.page.data.cancelReason, '');
  h.page.startCancel();
  assert.equal(h.page.data.cancelOpen, false);
});

test('UIR01 unknown cancellation stays pending across reopening and queries its original command before refreshing real status', async () => {
  const storage = new Map();
  let receiptReady = false;
  const request = ({ url }) => {
    if (url.endsWith('/commands')) throw { code: 'NETWORK_ERROR', message: '合成超时' };
    if (url.includes('/receipts/')) {
      if (!receiptReady) throw { status: 404, message: '尚无回执' };
      return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
    }
    return envelope({
      items: [booking(receiptReady ? { status: 'CANCELLED', version: 2 } : {})],
      limit: 200,
    });
  };
  const h = harness('local-bookings', { storage, request });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.startCancel();
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  h.page.cancelConsent(tap({}, ['cancel']));
  await h.page.command(tap({ type: 'CANCEL' }));
  const original = structuredClone(h.page.data.pending);
  assert.equal(h.page.data.selected.status, 'HELD');
  const html = preview(h.page.route, h.page.data).phone;
  assert.match(html, /原操作结果待核对/);
  assert.doesNotMatch(html, /figma-feedback--success/);
  assert.match(html, new RegExp(original.body.commandId));
  await h.page.command(tap({ type: 'CANCEL' }));
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
  h.page.onHide();
  const reopened = harness('local-bookings', { storage, request });
  reopened.page.onShow();
  await reopened.flush();
  equal(reopened.page.data.pending, original);
  await reopened.page.recover();
  equal(reopened.page.data.pending, original);
  assert.equal(reopened.page.data.selected, null);
  receiptReady = true;
  await reopened.page.recover();
  assert.equal(reopened.page.data.pending, null);
  assert.equal(reopened.page.data.selected.status, 'CANCELLED');
  assert.equal(reopened.calls.filter((c) => c.method === 'POST').length, 0);
  for (const c of reopened.calls.filter((c) => c.url.includes('/receipts/')))
    assert.equal(c.url, '/v1/local-services/receipts/' + original.body.commandId);
});

test('UIR01 cancelling confirmation is reset on changing booking or identity and cannot reuse acknowledgement', async () => {
  const h = harness('local-bookings', {
    request: () => envelope({ items: [booking()], limit: 200 }),
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.startCancel();
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  h.page.cancelConsent(tap({}, ['cancel']));
  h.page.closeBooking();
  h.page.select(tap({ id: B }));
  assert.equal(h.page.data.cancelOpen, false);
  assert.equal(h.page.data.cancelAcknowledged, false);
  h.page.startCancel();
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  h.page.cancelConsent(tap({}, ['cancel']));
  h.switchUser(V);
  assert.equal(h.page.data.cancelReason, '');
  assert.equal(h.page.data.cancelOpen, false);
  await h.page.command(tap({ type: 'CANCEL' }));
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 0);
});

test('UIR01 a late native confirmation cannot submit after cancellation acknowledgement is withdrawn', async () => {
  const h = harness('local-bookings', {
    request: () => envelope({ items: [booking()], limit: 200 }),
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.startCancel();
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  h.page.cancelConsent(tap({}, ['cancel']));
  let answer;
  h.wx.showModal = (options) => {
    answer = options.success;
  };
  const submission = h.page.command(tap({ type: 'CANCEL' }));
  await ticks();
  assert.equal(typeof answer, 'function');
  h.page.cancelConsent(tap({}, []));
  answer({ confirm: true });
  await submission;
  assert.equal(h.page.data.cancelReady, false);
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 0);
});

test('UIR01 returning to the page or changing accounts cannot turn an old unknown message into success', async () => {
  const h = harness('local-bookings', {
    request: () => envelope({ items: [booking()], limit: 200 }),
  });
  h.page.onShow();
  await h.flush();
  h.page.setData({ message: '结果尚未确认，请查询原操作。', pending: null });
  await h.page.load();
  assert.equal(h.page.data.message, '');
  h.page.setData({ message: '结果尚未确认，请查询原操作。' });
  h.switchUser(V);
  assert.equal(h.page.data.message, '');
});

test('UIR01 HTTP 408 cancellation preserves the original command and receipt lookup resolves the actual state', async () => {
  let committed = false;
  const h = harness('local-bookings', {
    request: ({ url }) => {
      if (url.endsWith('/commands')) {
        committed = true;
        throw { status: 408, code: 'REQUEST_TIMEOUT', message: '合成HTTP请求超时' };
      }
      if (url.includes('/receipts/'))
        return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
      return envelope({
        items: [booking(committed ? { status: 'CANCELLED', version: 2 } : {})],
        limit: 200,
      });
    },
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.startCancel();
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  h.page.cancelConsent(tap({}, ['cancel']));
  await h.page.command(tap({ type: 'CANCEL' }));
  const original = structuredClone(h.page.data.pending);
  assert.ok(original);
  assert.equal(h.page.data.selected.status, 'HELD');
  equal(h.requireLocal('utils/local-services.js').readPending(h.wx, U).record, original);
  await h.page.command(tap({ type: 'CANCEL' }));
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
  await h.page.recover();
  assert.equal(h.page.data.pending, null);
  assert.equal(h.page.data.selected.status, 'CANCELLED');
  assert.equal(
    h.calls.find((c) => c.url.includes('/receipts/')).url,
    '/v1/local-services/receipts/' + original.body.commandId,
  );
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
});

test('UIR01 malformed successful cancellation receipt keeps the original command until verified', async () => {
  let committed = false;
  const h = harness('local-bookings', {
    request: ({ url }) => {
      if (url.endsWith('/commands')) {
        committed = true;
        return envelope({});
      }
      if (url.includes('/receipts/'))
        return envelope({ resourceType: 'BOOKING', resourceId: B, version: 2 });
      return envelope({
        items: [booking(committed ? { status: 'CANCELLED', version: 2 } : {})],
        limit: 200,
      });
    },
  });
  h.page.onShow();
  await h.flush();
  h.page.select(tap({ id: B }));
  h.page.startCancel();
  h.page.cancelInput(tap({}, '预约计划变更需要取消'));
  h.page.cancelConsent(tap({}, ['cancel']));
  await h.page.command(tap({ type: 'CANCEL' }));
  const original = structuredClone(h.page.data.pending);
  assert.ok(original);
  equal(h.requireLocal('utils/local-services.js').readPending(h.wx, U).record, original);
  assert.match(h.page.data.message, /结果尚未确认/);
  assert.equal(h.page.data.selected.status, 'HELD');
  await h.page.command(tap({ type: 'CANCEL' }));
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
  await h.page.recover();
  assert.equal(h.page.data.pending, null);
  assert.equal(h.page.data.selected.status, 'CANCELLED');
  assert.equal(
    h.calls.find((c) => c.url.includes('/receipts/')).url,
    '/v1/local-services/receipts/' + original.body.commandId,
  );
  assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
});

for (const source of ['write', 'receipt']) {
  test(`UIR01 ${source} response for another resource cannot release the original cancellation`, async () => {
    let corrected = false;
    const h = harness('local-bookings', {
      request: ({ url }) => {
        if (url.endsWith('/commands')) {
          if (source === 'receipt') throw { status: 408, message: '合成请求超时' };
          return envelope({ resourceType: 'BOOKING', resourceId: V, version: 2 });
        }
        if (url.includes('/receipts/'))
          return envelope({
            resourceType: corrected ? 'BOOKING' : 'LISTING',
            resourceId: corrected ? B : L,
            version: 2,
          });
        return envelope({
          items: [booking(corrected ? { status: 'CANCELLED', version: 2 } : {})],
          limit: 200,
        });
      },
    });
    h.page.onShow();
    await h.flush();
    h.page.select(tap({ id: B }));
    h.page.startCancel();
    h.page.cancelInput(tap({}, '预约计划变更需要取消'));
    h.page.cancelConsent(tap({}, ['cancel']));
    await h.page.command(tap({ type: 'CANCEL' }));
    const original = structuredClone(h.page.data.pending);
    assert.ok(original);
    await h.page.recover();
    equal(h.page.data.pending, original);
    equal(h.requireLocal('utils/local-services.js').readPending(h.wx, U).record, original);
    assert.doesNotMatch(h.page.data.message, /已由服务器确认/);
    assert.equal(h.page.data.selected.id, B);
    assert.equal(h.page.data.selected.status, 'HELD');
    await h.page.command(tap({ type: 'CANCEL' }));
    assert.equal(h.calls.filter((c) => c.method === 'POST').length, 1);
    corrected = true;
    await h.page.recover();
    assert.equal(h.page.data.pending, null);
    assert.equal(h.page.data.selected.status, 'CANCELLED');
    assert.ok(
      h.calls
        .filter((c) => c.url.includes('/receipts/'))
        .every((c) => c.url.endsWith(original.body.commandId)),
    );
  });
}
