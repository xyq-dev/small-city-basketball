const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');

const root = path.resolve(__dirname, '..');
const uid = (n) => '12000000-0000-4000-8000-' + String(n).padStart(12, '0');
const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const select = (page, n) => page.toggle(event({ id: uid(n) }));
const viewerUserId = uid(80);
const route = 'pages/market/index';

async function open({ offer = 0, feeBps = 1000 } = {}) {
  const players = [30000, 25000, 28000, 20000, 26000, 35000, 90000, 100].map((priceFen, n) => ({
    id: uid(n),
    userId: n === 7 ? viewerUserId : uid(n + 20),
    version: 1,
    displayName: '球员' + n,
    position: ['SG', 'C', 'SF', 'PG', 'PF', 'C', 'C', 'PG'][n],
    heightCm: 183,
    priceFen,
    status: 'APPROVED',
    city: n === 1 ? '石鼓' : '高州',
    travelFen: n === 6 ? 3000 : 0,
    accommodationFen: n === 6 ? 7000 : 0,
    availability: [],
  }));
  const client = {
    viewerId: () => viewerUserId,
    sessionRevision: () => 1,
    onSessionChange: () => () => {},
    async request(url) {
      if (url === '/v1/auth/session')
        return { data: { user: { id: viewerUserId }, organizations: [], teamContexts: [] } };
      if (url === '/v1/player-bookings/market/values')
        return { data: { viewerUserId, players: [], pairs: [] } };
      assert.equal(url, '/v1/player-bookings/market');
      return { data: { viewerUserId, deals: [], feeBps, settingsVersion: 1 } };
    },
  };
  const wx = createWx();
  wx.pageScrollTo = ({ selector }) => wx.calls.push({ selector });
  const { page } = loadPage({
    root,
    route: offer ? 'pages/market-board/index' : route,
    wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { uuid: (value) => value, getClient: () => client },
      [path.join(root, 'utils/booking.js')]: {
        workspace: async () => ({
          players,
          viewerUserId,
          teams: [{ name: '合成球队', id: uid(22), orgId: uid(23) }],
          settings: { version: 1, feeBps },
        }),
      },
    },
  });
  page.onLoad(
    offer
      ? {
          tab: 'offer',
          ids: players
            .slice(0, offer)
            .map((p) => p.id)
            .join(','),
        }
      : {},
  );
  await page.onShow();
  assert.equal(page.data.error, '');
  return { page, wx };
}

test('PM03 真实模板在三宽保留位置球衣、接单和报价入口，不展示无授权成绩', async () => {
  const { page, wx } = await open();
  page.summary();
  assert.equal(page.data.summaryOpen, false);
  select(page, 0);
  for (const width of [320, 390, 430]) {
    const { phone, assets } = buildPreview({ root, route, data: page.data, width });
    for (const label of ['我要接单', '场均 未统计', '1号位', '5号位', '单人出价', '查看含费明细'])
      assert.ok(phone.includes(label), label);
    assert.equal(
      new Set(assets.filter((a) => a.path.includes('/jersey-')).map((a) => a.path)).size,
      5,
    );
  }
  page.center();
  assert.equal(wx.calls.at(-1).url, '/pages/player-center/index');
});

test('PM03 切换筛选和名片返回保留阵容，费用按同一单封顶，切换身份清空', async () => {
  const { page, wx } = await open();
  select(page, 7);
  assert.equal(page.data.picks.length, 0);
  select(page, 0);
  page.position(event({ code: 'C' }));
  page.filter(event({ field: 'city' }, '石鼓'));
  assert.equal(page.data.rows.length, 1);
  select(page, 1);
  page.onHide();
  await page.onShow();
  page.summary();
  assert.equal(page.data.total, '¥605.00');
  assert.equal(page.data.service, '¥550.00');
  page.offer(event({}));
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/market-board/index?tab=offer&ids=' + uid(0) + '%2C' + uid(1),
  );
  page.clear();
  for (const n of [2, 3, 4, 5]) select(page, n);
  assert.equal(page.data.picks.length, 5);
  assert.equal(page.data.total, '¥1370.00');
  assert.match(page.data.notice, /最多选 5 人/);
  page.onSessionReset();
  assert.equal(page.data.picks.length, 0);
  assert.equal(page.data.summaryOpen, false);
  assert.equal(page.data.total, '');
});

test('PM03 市场单场费率取自工作区，差旅免抽成且与高报价独立累加', async () => {
  const { page } = await open({ feeBps: 600 });
  select(page, 6);
  assert.equal(page.data.feeRate, '6%');
  assert.equal(page.data.total, '¥1054.00');
  const usual = await open();
  select(usual.page, 6);
  assert.equal(usual.page.data.total, '¥1080.00');
});

test('PM03 逐人报价同步含费预算，错误值阻止下一步，手动预算优先保留', async () => {
  const { page, wx } = await open({ offer: 2 });
  const change = (value) => page.change(event({ field: 'value', index: 0 }, value));
  assert.equal(page.data.form.budget, '605.00');
  page.check(event({ field: 'eligibility' }, ['yes']));
  change('280');
  assert.equal(page.data.estimate.total, '¥583.00');
  assert.equal(page.data.form.budget, '583.00');
  assert.equal(page.data.eligibility, false);
  change('280.001');
  assert.equal(page.data.estimate, null);
  assert.equal(page.data.form.budget, '');
  page.arrange();
  assert.ok(!wx.calls.some((c) => c.selector === '#match-setup'));
  change('280');
  page.arrange();
  assert.equal(wx.calls.at(-1).selector, '#match-setup');
  page.change(event({ field: 'budget' }, '590.00'));
  change('500');
  assert.equal(page.data.form.budget, '590.00');
  assert.equal(page.data.estimate.total, '¥825.00');
  page.onSessionReset();
  assert.equal(page.data.budgetEdited, false);
  assert.equal(page.data.people.length, 0);
});
