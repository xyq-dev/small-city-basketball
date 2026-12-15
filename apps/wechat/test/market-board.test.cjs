const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const market = require('../utils/market-board');
const root = path.resolve(__dirname, '..');
const fixture = (name) =>
  structuredClone(
    require(path.join(root, '../../tests/mini-program/fixtures/market-board-' + name + '.json'))
      .data,
  );
const e = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const future = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const actor = '11000000-0000-4000-8000-000000000020';
const other = '11000000-0000-4000-8000-000000000021';
const orderId = '11000000-0000-4000-8000-000000000022';
const invitation = () => fixture('inbox').selected;
const job = () => ({
  ...fixture('bid').selected,
  reportAt: future + 'T11:00:00Z',
  startAt: future + 'T11:30:00Z',
  endAt: future + 'T13:00:00Z',
});
function preview(enabled = false) {
  return {
    enabled,
    merchantName: enabled ? '测试收款方' : '',
    terms: enabled ? '测试收费说明' : '',
    quotes: fixture('preview').review.rows.map((r, i) => ({ ...r, termsId: String(i).repeat(64) })),
  };
}
const players = fixture('offer').people.map((p) => ({
  ...p,
  displayName: p.name,
  status: 'APPROVED',
  userId: other,
  priceFen: market.yuan(p.original.slice(1)),
}));
const self = { ...players[0], userId: actor };
function setup({
  deals = [invitation(), job()],
  own = null,
  answers = [true, true, true],
  prices = preview(),
  response,
  workspace = {},
} = {}) {
  const listeners = new Set(),
    calls = [];
  let user = actor,
    revision = 1;
  const client = {
    viewerId: () => user,
    sessionRevision: () => revision,
    onSessionChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async request(url, method, body) {
      if (url === '/v1/auth/session')
        return { data: { user: { id: user }, organizations: [], teamContexts: [] } };
      if (url === '/v1/player-bookings/market')
        return { data: { viewerUserId: user, feeBps: 1000, settingsVersion: 1, deals } };
      assert.equal(url, '/v1/player-bookings/market/commands');
      assert.equal(method, 'POST');
      calls.push(structuredClone(body));
      if (response) return response(body, calls.length);
      return {
        data: {
          dealId: body.dealId || job().id,
          orderId: body.action === 'BOOK' ? orderId : null,
          preview: body.action === 'PREVIEW' ? prices : undefined,
        },
      };
    },
  };
  const wx = createWx({ modalAnswers: answers });
  const { page: p } = loadPage({
    root,
    route: 'pages/market-board/index',
    wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { uuid: (v) => v, getClient: () => client },
      [path.join(root, 'utils/booking.js')]: {
        workspace: async () => ({
          viewerUserId: user,
          players,
          ownProfile: own,
          teams: [{ id: job().teamId, orgId: job().orgId, name: '石鼓青锋' }],
          settings: { version: 1, feeBps: 1000 },
          ...workspace,
        }),
      },
    },
  });
  return {
    p,
    wx,
    calls,
    switchUser() {
      user = other;
      revision++;
      for (const fn of listeners) fn();
    },
    async enter(query = {}) {
      p.onLoad(query);
      await p.onShow();
    },
    field(field, value, index) {
      p.change(e({ field, index }, value));
    },
    agree(field = 'eligibility') {
      p.check(e({ field }, ['yes']));
    },
    act(action, id) {
      return p.act(e({ action, id }));
    },
    match() {
      for (const [field, value] of Object.entries({
        title: ' 小组赛 ',
        venue: ' 市体育馆 ',
        day: future,
      }))
        p.change(e({ field }, value));
    },
  };
}
test('PM01 explicit fen parsing, per-person rounding, cap, extra expenses', () => {
  for (const v of ['', '0', '-1', '1.001', '1e3', '100000.01', '￥1', 'Infinity'])
    assert.equal(market.yuan(v), null);
  assert.equal(market.yuan('0.01'), 1);
  assert.equal(market.yuan('100000.00'), 10000000);
  const line = { serviceFen: 5, travelFen: 1, accommodationFen: 0 };
  assert.equal(market.priceSummary([line, line], 1000).totalFen, 14);
  const high = { ...line, serviceFen: 75000 };
  assert.equal(market.priceSummary([high, high], 1000).totalFen, 158002);
});
test('PM01 find and share only an open public job from a dedicated safe poster', async () => {
  const { enter, p } = setup();
  await enter();
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [job().id],
  );
  p.filterBy(e({ code: 'SF' }));
  assert.equal(p.data.rows.length, 0);
  p.filterBy(e({ code: 'SF' }));
  p.detail(e({ id: job().id }));
  assert.ok(p.onShareAppMessage().imageUrl);
  p.shareCard();
  assert.equal(p.onShareAppMessage().path, '/pages/market-board/index?tab=jobs&deal=' + job().id);
  p.back();
  p.back();
  p.changeTab(e({ tab: 'inbox' }));
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [invitation().id],
  );
  p.detail(e({ id: invitation().id }));
  p.shareCard();
  assert.equal(p.data.poster, false);
  assert.equal(p.onShareAppMessage().path, '/pages/market-board/index?tab=jobs');
  assert.ok(p.onShareAppMessage().imageUrl);
});
test('PM01 public create respects positions with duplicates up to five and requires eligibility + confirmation', async () => {
  const { p, enter, field, match, calls, agree } = setup({ answers: [false, true] });
  await enter({ tab: 'publish' });
  match();
  field('budget', '999.90');
  for (const code of ['PG', 'PG', 'SG', 'PF', 'C', 'C']) p.seat(e({ code, op: 'add' }));
  field('requireAll', false);
  await p.create();
  assert.equal(calls.length, 0);
  assert.match(p.data.error, /资格/);
  agree();
  await p.create();
  assert.equal(calls.length, 0);
  await p.create();
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c.mode, 'PUBLIC');
  assert.equal(c.budgetFen, 99990);
  assert.deepEqual(c.positions, ['PG', 'PG', 'SG', 'PF', 'C']);
  assert.deepEqual(c.offers, []);
  assert.equal(c.requireAll, false);
  assert.equal(c.reportAt, future + 'T11:00:00.000Z');
  assert.equal(c.eligibilityConfirmed, true);
  assert.equal(c.title, '小组赛');
});
test('PM01 direct roster stores negotiated prices independently and guards total with fees before sending', async () => {
  const { p, enter, match, field, agree, calls } = setup();
  await enter({ tab: 'offer', ids: players.map((p) => p.id).join('%2C') });
  match();
  field('value', '180', 0);
  field('value', '320.00', 1);
  field('budget', '569.99');
  agree();
  await p.create();
  assert.equal(calls.length, 0);
  assert.match(p.data.error, /预算/);
  assert.equal(p.data.estimate.totalFen, 57000);
  field('budget', '570');
  assert.equal(p.data.eligibility, false);
  agree();
  await p.create();
  assert.equal(calls[0].mode, 'DIRECT');
  assert.deepEqual(
    calls[0].offers,
    players.map((v, i) => ({
      profileId: v.id,
      profileVersion: v.version,
      serviceFen: [18000, 32000][i],
    })),
  );
});
test('PM01 listed rate cannot be replaced with a user-entered amount', async () => {
  const { p, enter, match, field, calls, agree } = setup();
  await enter({ tab: 'offer', ids: players[0].id, listed: '1' });
  match();
  field('value', '1.00', 0);
  assert.equal(p.data.people[0].value, '200.00');
  agree();
  await p.create();
  assert.equal(calls[0].offers[0].serviceFen, 20000);
});
test('PM01 bad ids, duplicate ids, own profile and unapproved players cannot be invited', async () => {
  for (const [ids, list] of [
    ['bad', players],
    [players[0].id + ',' + players[0].id, players],
    [self.id, [self]],
    [self.id, [{ ...players[0], status: 'PENDING' }]],
  ]) {
    const { p, enter } = setup({ workspace: { players: list } });
    await enter({ tab: 'offer', ids });
    assert.equal(p.data.people.length, 0);
    assert.match(p.data.error, /重新选择/);
  }
});
test('PM01 player applies or counters as own profile, cannot accept their own offer', async () => {
  for (const d of [
    job(),
    {
      ...invitation(),
      owner: false,
      budgetFen: null,
      acceptedPositions: [],
      bids: [{ ...invitation().bids[0], mine: true, status: 'INVITED' }],
    },
  ]) {
    const { enter, act, field, calls, p } = setup({ own: self, deals: [d] });
    await enter({ deal: d.id });
    assert.equal(p.data.selected.canBid, true);
    field('amount', '185.15');
    await act('BID');
    assert.equal(calls[0].serviceFen, 18515);
    assert.equal(calls[0].profileVersion, self.version);
    assert.equal(calls[0].expectedVersion, d.version);
  }
  const d = { ...job(), bids: [{ ...invitation().bids[0], mine: true, status: 'OFFERED' }] };
  const { enter, act, calls } = setup({ own: self, deals: [d] });
  await enter({ deal: d.id });
  await act('BID');
  await act('ACCEPT', self.id);
  assert.equal(calls.length, 0);
  await act('DECLINE', self.id);
  assert.equal(calls[0].profileId, self.id);
});
test('PM01 owner accepts or declines a bid, full/partial conversion and cancellation remain distinct', async () => {
  const d = invitation();
  d.bids[1].status = 'OFFERED';
  d.acceptedPositions.pop();
  assert.equal(market.enrich(d, null).canPreview, false);
  assert.equal(market.enrich({ ...d, requireAll: false }, null).canPreview, true);
  const { enter, act, calls } = setup({ deals: [d] });
  await enter({ deal: d.id });
  await act('PREVIEW');
  await act('ACCEPT', d.bids[0].profileId);
  assert.equal(calls.length, 0);
  await act('ACCEPT', d.bids[1].profileId);
  await act('DECLINE', d.bids[0].profileId);
  await act('CANCEL');
  assert.deepEqual(
    calls.map((c) => c.action),
    ['ACCEPT', 'DECLINE', 'CANCEL'],
  );
});
for (const enabled of [true, false])
  test('PM01 BOOK requires the exact preview even when charging is ' + enabled, async () => {
    const prices = preview(enabled),
      d = invitation();
    const { enter, p, act, agree, calls } = setup({ prices });
    await enter({ deal: d.id });
    await act('BOOK');
    assert.equal(calls.length, 0);
    await act('PREVIEW');
    assert.equal(p.data.review.totalFen, 57000);
    await act('BOOK');
    assert.equal(calls.length, 1);
    agree();
    if (enabled) {
      await act('BOOK');
      assert.equal(calls.length, 1);
      agree('charge');
    }
    await act('BOOK');
    assert.equal(calls.length, 2);
    const c = calls[1];
    assert.equal(c.action, 'BOOK');
    assert.equal(c.chargeConsent, enabled || undefined);
    assert.deepEqual(
      c.acceptedTermsIds,
      Object.fromEntries(prices.quotes.map((q) => [q.profileId, q.termsId])),
    );
    assert.equal(c.settingsVersion, 1);
    assert.equal(c.eligibilityConfirmed, true);
  });
test('PM01 missing, duplicated, altered or over-budget preview rows are rejected', () => {
  const d = invitation();
  for (const mutate of [
    (p) => p.quotes.pop(),
    (p) => (p.quotes[0] = p.quotes[1]),
    (p) => (p.quotes[0].termsId = 'bad'),
    (p) => p.quotes[0].totalFen++,
    (p) => (p.merchantName = ''),
    (p) => {
      p.quotes[0].serviceFen++;
      p.quotes[0].totalFen++;
    },
    (p) => {
      p.quotes[0].platformFeeFen += 4000;
      p.quotes[0].totalFen += 4000;
    },
  ]) {
    const v = preview(true);
    mutate(v);
    assert.throws(() => market.review(v, d));
  }
});
test('PM01 mismatch between viewer, profile, fee version or returned bids blocks private rendering', async () => {
  for (const opts of [
    { workspace: { viewerUserId: other } },
    { own: players[0] },
    { workspace: { settings: { version: 2, feeBps: 1000 } } },
    { deals: [{ ...invitation(), owner: false, budgetFen: null }], own: self },
  ]) {
    const { p, enter } = setup(opts);
    await enter();
    assert.equal(p.data.ready, false);
    assert.equal(p.data.rows.length, 0);
    assert.ok(p.data.error);
  }
});
test('PM01 double tap, logout during modal, closed page and stale response cannot leak state or repeat writes', async () => {
  const d = invitation();
  for (const hide of [false, true]) {
    const { switchUser, p, act, enter, calls } = setup();
    await enter({ deal: d.id });
    const pending = act('CANCEL');
    if (hide) p.onHide();
    else switchUser();
    await pending;
    assert.equal(p.data.selected, null);
    assert.equal(calls.length, 0);
  }
  let finish;
  const { enter, p, act, calls, switchUser } = setup({
    response: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  await enter({ deal: d.id });
  const pending = act('PREVIEW');
  await act('PREVIEW');
  assert.equal(calls.length, 1);
  switchUser();
  finish({ data: { dealId: d.id, orderId: null, preview: preview() } });
  await pending;
  assert.equal(p.data.review, null);
  assert.equal(p.data.selected, null);
  assert.equal(p.data.loginRequired, true);
});
test('PM01 network error retry reuses the same actor-scoped command UUID', async () => {
  const d = invitation();
  const { enter, act, calls, p } = setup({
    response: async (body, count) => {
      if (count === 1) throw new Error('网络超时');
      return { data: { dealId: body.dealId, orderId: null } };
    },
  });
  await enter({ deal: d.id });
  await act('CANCEL');
  assert.match(p.data.error, /网络超时/);
  await act('CANCEL');
  assert.equal(calls.length, 2);
  assert.ok(market.id(calls[0].commandId));
  assert.deepEqual(calls[0], calls[1]);
});
test('PM01 preset roster rates follow player order in fen and stay negotiable before the invitation', async () => {
  const { enter, p, match, field, calls, agree } = setup();
  await enter({ tab: 'offer', ids: players.map((p) => p.id).join('%2C'), rates: '18000%2C32000' });
  assert.deepEqual(
    p.data.people.map((p) => p.value),
    ['180.00', '320.00'],
  );
  assert.equal(p.data.estimate.totalFen, 57000);
  assert.equal(p.data.form.budget, '570.00');
  assert.match(p.returnPath(), /rates=18000,32000/);
  match();
  field('value', '179.99', 0);
  agree();
  await p.create();
  assert.deepEqual(
    calls[0].offers.map((p) => p.serviceFen),
    [17999, 32000],
  );
});
test('PM01 invalid, over-list or rate-locked preset combinations never fall back to a higher price', async () => {
  for (const rates of [
    '',
    '1',
    '1,2,3',
    '0,2',
    '-1,2',
    '1,2.3',
    '%zz',
    '20001,2',
    '1,35001',
    '100,200',
  ]) {
    const { enter, p } = setup();
    await enter({
      tab: 'offer',
      ids: players.map((p) => p.id).join(','),
      rates,
      listed: rates === '100,200' ? '1' : '0',
    });
    assert.equal(p.data.people.length, 0);
    assert.match(p.data.error, /组合报价/);
  }
});
test('PM01 returning from another account clears route prefill, selected people and pending confirmations', async () => {
  const { enter, p, match, agree, switchUser } = setup();
  await enter({ tab: 'offer', ids: players[0].id, rates: '15000' });
  match();
  agree();
  assert.equal(p.data.eligibility, true);
  p.onHide();
  switchUser();
  await p.onShow();
  assert.equal(p.data.tab, 'jobs');
  assert.equal(p.data.eligibility, false);
  assert.deepEqual(p.data.people, []);
  assert.equal(p.returnPath(), '/pages/market-board/index?tab=jobs');
});
test('PM01 leaving an unconfirmed publish form resets team, draft and seats', async () => {
  const { enter, p, match, agree } = setup();
  await enter({ tab: 'publish' });
  match();
  p.seat(e({ code: 'PG', op: 'add' }));
  agree();
  p.changeTab(e({ tab: 'inbox' }));
  assert.deepEqual(p.data.form, {});
  assert.deepEqual(p.data.wanted, []);
  p.changeTab(e({ tab: 'publish' }));
  assert.equal(p.data.form.title, '');
  assert.equal(p.data.eligibility, false);
});
test('PM01 committed booking opens directly from receipt even if the deal drops out of the feed', async () => {
  const d = invitation(),
    deals = [d];
  const { enter, p, act, agree, wx, calls } = setup({ deals });
  await enter({ deal: d.id });
  await act('PREVIEW');
  agree();
  deals.pop();
  await act('BOOK');
  const path = '/pages/booking-detail/index?id=' + orderId + '&view=sent';
  assert.equal(wx.calls.filter((c) => c.type === 'navigateTo').at(-1).url, path);
  assert.equal(p.data.receipt, orderId);
  assert.equal(p.data.selected, null);
  p.goOrder();
  assert.equal(wx.calls.filter((c) => c.type === 'navigateTo' && c.url === path).length, 2);
  await act('BOOK');
  assert.equal(calls.length, 2);
  p.onHide();
  assert.equal(p.data.receipt, '');
  await p.onShow();
  assert.equal(p.data.tab, 'inbox');
  assert.equal(p.data.selected, null);
});
test('PM01 late booking completion from a previous actor cannot push a private order detail', async () => {
  const d = invitation();
  let finish;
  const { enter, p, act, agree, switchUser, wx } = setup({
    response: (body) =>
      body.action === 'PREVIEW'
        ? { data: { dealId: d.id, orderId: null, preview: preview() } }
        : new Promise((resolve) => {
            finish = resolve;
          }),
  });
  await enter({ deal: d.id });
  await act('PREVIEW');
  agree();
  const pending = act('BOOK');
  await new Promise((resolve) => setImmediate(resolve));
  switchUser();
  finish({ data: { dealId: d.id, orderId } });
  await pending;
  assert.equal(
    wx.calls.some((c) => c.type === 'navigateTo'),
    false,
  );
  assert.equal(p.data.receipt, '');
});
test('PM01 hidden account switch clears the previous return path before a new session resolves', async () => {
  const { enter, p, switchUser } = setup();
  await enter({ tab: 'offer', ids: players[0].id, rates: '15000' });
  p.onHide();
  switchUser();
  const pending = p.onShow();
  assert.equal(p.returnPath(), '/pages/market-board/index?tab=jobs');
  await pending;
  assert.equal(p.data.ready, true);
});
test('PM01 a directly invited player sees only their own quote and no team budget in the list or detail', async () => {
  const d = {
    ...invitation(),
    owner: false,
    budgetFen: null,
    bids: [{ ...invitation().bids[0], mine: true }],
    serviceFen: 18000,
    travelFen: 0,
    platformFeeFen: 1800,
    totalFen: 19800,
  };
  const { p, enter } = setup({ own: self, deals: [d] });
  await enter({ tab: 'inbox' });
  assert.equal(p.data.rows[0].budget, '仅领队可见');
  p.detail(e({ id: d.id }));
  assert.equal(p.data.selected.budget, '仅领队可见');
  assert.equal(p.data.selected.bids[0].price, '¥180.00');
  assert.throws(() => market.enrich({ ...d, budgetFen: 60000 }, self));
  assert.throws(() => market.enrich({ ...job(), budgetFen: null }, self));
});
