const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage, createWx } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const route = 'pages/player-center/index';
const id = (n) => '13000000-0000-4000-8000-' + String(n).padStart(12, '0');
const viewerUserId = id(1);
const evt = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const period = { startAt: '2026-11-30T16:00:00.000Z', endAt: '2026-11-30T18:00:00.000Z' };
const match = {
  id: id(7),
  orderId: id(8),
  ...period,
  teamName: '合成主队',
  venue: '主场',
  status: 'ACCEPTED',
  serviceFen: 28000,
};
const month = {
  viewerUserId,
  month: '2026-12',
  acceptedCount: 1,
  serviceFen: 28000,
  disputedCount: 1,
  hasMore: false,
  appearances: [match, { ...match, status: 'DISPUTED', id: id(9) }],
};
function setup({
  status = 'APPROVED',
  summary = month,
  pauseRead,
  failOnce = false,
  answers = [true, true],
} = {}) {
  const wx = createWx({ modalAnswers: answers });
  let reset,
    revision = 1,
    stage = 'INVITED';
  const commands = [];
  const ownProfile = {
    id: id(2),
    userId: viewerUserId,
    status,
    version: 3,
    displayName: '本人',
    position: 'SG',
    heightCm: 180,
    city: '石鼓',
    bio: '',
    priceFen: 90000,
    travelFen: 3000,
    accommodationFen: 7000,
    availability: [period],
  };
  const costs = {
    serviceFen: 30000,
    travelFen: 3000,
    accommodationFen: 7000,
    platformFeeFen: 3000,
    totalFen: 43000,
  };
  const deal = {
    id: id(3),
    mode: 'DIRECT',
    owner: false,
    version: 4,
    requireAll: false,
    title: '周末约球',
    teamName: '合成客队',
    venue: '副场',
    status: 'OPEN',
    reportAt: period.startAt,
    ...period,
    positions: ['SG'],
    acceptedPositions: [],
    budgetFen: null,
    bidCount: 1,
    ...costs,
    orderId: null,
  };
  const workspace = {
    ownProfile: status ? ownProfile : null,
    viewerUserId,
    settings: { feeBps: 1000, version: 1 },
    orders: [
      {
        teamName: '已转单',
        appearances: [
          { ...match, status: 'REQUESTED', playerUserId: viewerUserId },
          { ...match, status: 'REQUESTED', playerUserId: id(57) },
          { ...match, playerUserId: viewerUserId },
        ],
      },
    ],
  };
  const client = {
    viewerId: () => viewerUserId,
    sessionRevision: () => revision,
    onSessionChange(fn) {
      reset = fn;
      return () => {};
    },
    async request(url, method, body) {
      if (pauseRead) await pauseRead(url);
      if (url === '/v1/auth/session')
        return { data: { user: { id: viewerUserId }, organizations: [], teamContexts: [] } };
      if (url === '/v1/player-bookings/me/monthly-summary') return { data: await summary };
      if (url === '/v1/player-bookings/market')
        return {
          data: {
            viewerUserId,
            settingsVersion: 1,
            feeBps: 1000,
            deals: [
              {
                ...deal,
                bids: [
                  {
                    profileId: id(2),
                    displayName: '本人',
                    position: 'SG',
                    status: stage,
                    mine: true,
                    ...costs,
                  },
                ],
              },
            ],
          },
        };
      assert.equal(url, '/v1/player-bookings/market/commands');
      assert.equal(method, 'POST');
      commands.push(body);
      if (failOnce && commands.length === 1) throw new Error('连接超时');
      stage = body.action === 'BID' ? 'OFFERED' : 'ACCEPTED';
      return { data: { dealId: id(3), orderId: null } };
    },
  };
  const { page } = loadPage({
    root,
    route,
    wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { uuid: (v) => v, getClient: () => client },
      [path.join(root, 'utils/booking.js')]: { workspace: async () => workspace },
    },
  });
  return {
    page,
    wx,
    commands,
    reset() {
      revision++;
      reset();
    },
  };
}
test('PM03 只统计本人北京时间当月服务费，争议、协商和待接单与已接单分开', async () => {
  const { page, wx } = setup();
  await page.load();
  assert.equal(page.data.summary.service, '¥280.00');
  assert.equal(page.data.summary.appearances[1].disputed, true);
  assert.equal(page.data.requests.length, 1);
  assert.equal(page.data.invited.length, 1);
  assert.equal(page.data.negotiating.length, 0);
  page.details(evt({ order: match.orderId }));
  assert.match(wx.calls.at(-1).url, /booking-detail\/index\?id=.*view=received/);
  page.details(evt({ deal: id(3) }));
  assert.match(wx.calls.at(-1).url, /market-board\/index\?tab=inbox&deal=/);
});
test('PM03 还价精确到分，双击和超时重试沿用原命令，已还价不计入月汇总', async () => {
  const { page, commands } = setup({ failOnce: true });
  await page.load();
  const bid = evt({ action: 'BID', id: id(3) });
  page.counter(bid);
  page.counterInput(evt({}, '315.111'));
  await page.respond(bid);
  assert.equal(commands.length, 0);
  page.counterInput(evt({}, '315.01'));
  await Promise.all([page.respond(bid), page.respond(bid)]);
  assert.equal(commands.length, 1);
  await page.respond(bid);
  assert.equal(commands.length, 2);
  assert.deepEqual(commands[0], commands[1]);
  assert.equal(commands[0].serviceFen, 31501);
  assert.equal(commands[0].expectedVersion, 4);
  assert.equal(commands[0].profileVersion, 3);
  assert.equal(page.data.tab, 'talk');
  assert.equal(page.data.summary.service, '¥280.00');
  assert.equal(page.data.negotiating[0].state, '待领队回复');
});
test('PM03 同意报价只提交本人 ACCEPT，取消确认不写，转预约前不自动接单', async () => {
  const { page, commands } = setup({ answers: [false, true] });
  await page.load();
  const accept = evt({ id: id(3), action: 'ACCEPT' });
  await page.respond(accept);
  assert.equal(commands.length, 0);
  await page.respond(accept);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].action, 'ACCEPT');
  assert.equal(commands[0].profileId, id(2));
  assert.equal(page.data.negotiating[0].state, '已谈妥，等转预约');
  assert.equal(page.data.invited.length, 0);
});
test('PM03 本人报价页按市场单场封顶，多时段从详细编辑器修改，任何修改重置成年确认', async () => {
  const { page } = setup();
  await page.load();
  page.edit(evt({ section: 'FEES' }));
  assert.equal(page.data.editorSection, 'FEES');
  assert.equal(page.data.estimate.total, '¥1080.00');
  assert.equal(page.data.quote.total, '¥1090.00');
  page.consent(evt({}, ['yes']));
  page.selectDate(evt({ date: page.data.dates[1].date }));
  assert.equal(page.data.form.adultConfirmed, false);
  page.addWindow();
  const before = JSON.stringify(page.data.form.availability);
  assert.equal(page.data.quickAllowed, false);
  page.selectDate(evt({ date: page.data.dates[0].date }));
  assert.equal(JSON.stringify(page.data.form.availability), before);
});
test('PM03 首次建档需要本人明确确认，停用档案禁止改价，未公开资料不允许接受邀约', async () => {
  const fresh = setup({ status: null }).page;
  await fresh.load();
  assert.equal(fresh.data.editing, true);
  assert.equal(fresh.data.form.adultConfirmed, false);
  fresh.editSection(evt({ section: 'FEES' }));
  fresh.selectDate(evt({ date: fresh.data.dates[0].date }));
  assert.equal(fresh.data.form.availability.length, 1);
  for (const status of ['DISABLED', 'PENDING', 'REJECTED']) {
    const { page, commands } = setup({ status });
    await page.load();
    await page.respond(evt({ id: id(3), action: 'ACCEPT' }));
    assert.equal(commands.length, 0);
    if (status === 'DISABLED') {
      page.edit(evt({ section: 'FEES' }));
      assert.equal(page.data.editing, false);
      assert.ok(
        !buildPreview({ root, route, data: page.data, width: 390 }).phone.includes('修改报价'),
      );
    }
  }
});
test('PM03 月报缺失、金额不符、跨人响应均不猜测全月收入，另一个接口仍可用', async () => {
  for (const summary of [null, { ...month, serviceFen: 0 }, { ...month, viewerUserId: id(88) }]) {
    const { page } = setup({ summary });
    await page.load();
    assert.equal(page.data.summary, null);
    assert.equal(page.data.monthLoading, false);
    assert.equal(page.data.invited.length, 1);
  }
});
test('PM03 登录态失效立即清掉邀约和还价，迟到的月报不得回显', async () => {
  let resolve;
  const { page, reset } = setup({
    summary: new Promise((r) => {
      resolve = r;
    }),
  });
  const pending = page.load();
  await new Promise((r) => setImmediate(r));
  page.counter(evt({ id: id(3) }));
  assert.equal(page.data.counterAmount, '300.00');
  reset();
  resolve(month);
  await pending;
  assert.equal(page.data.authorized, false);
  assert.equal(page.data.summary, null);
  assert.equal(page.data.invited.length, 0);
  assert.equal(page.data.counterAmount, '');
  assert.equal(page.data.form.displayName, '');
});

test('PM03 未完成的月报在本地校验失败后仍可完成，返回不会卡在加载中', async () => {
  let resolve;
  const { page } = setup({
    summary: new Promise((done) => {
      resolve = done;
    }),
  });
  const loading = page.load();
  await new Promise((done) => setImmediate(done));
  page.edit(evt({ section: 'FEES' }));
  await page.save();
  assert.ok(page.data.error);
  await page.cancelEdit();
  resolve(month);
  await loading;
  assert.equal(page.data.monthLoading, false);
  assert.equal(page.data.summary.service, '¥280.00');
});
test('PM03 完整月报可大于当前显示的 100 场，伪造截断标记不会掩盖明细缺失', async () => {
  const summary = {
    ...month,
    hasMore: true,
    acceptedCount: 101,
    disputedCount: 0,
    serviceFen: 101 * 28000,
    appearances: Array.from({ length: 100 }, (_, n) => ({ ...match, id: id(n + 100) })),
  };
  const { page } = setup({ summary });
  await page.load();
  assert.equal(page.data.summary.service, '¥28280.00');
  assert.equal(page.data.summary.appearances.length, 100);
  const invalid = setup({ summary: { ...summary, appearances: [match] } }).page;
  await invalid.load();
  assert.equal(invalid.data.summary, null);
});

test('PM03 切到后台后保留改价草稿，重启两项在途读取并丢弃旧响应', async () => {
  const paused = [];
  let suspend = true;
  const { page, commands } = setup({
    pauseRead(url) {
      if (
        suspend &&
        ['/v1/player-bookings/me/monthly-summary', '/v1/player-bookings/market'].includes(url)
      ) {
        return new Promise((_, reject) => paused.push(reject));
      }
    },
  });
  const stale = page.load();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(paused.length, 2);
  page.edit(evt({ section: 'FEES' }));
  page.input(evt({ field: 'price' }, '561.23'));
  page.onHide();
  suspend = false;
  page.onShow();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.data.form.price, '561.23');
  assert.equal(page.data.editorSection, 'FEES');
  assert.equal(page.data.dirty, true);
  for (const reject of paused) reject(new Error('过期请求'));
  await stale;
  await page.cancelEdit();
  assert.equal(page.data.editing, false);
  assert.equal(page.data.monthLoading, false);
  assert.equal(page.data.marketLoading, false);
  assert.equal(page.data.marketError, false);
  assert.equal(page.data.summary?.service, '¥280.00');
  assert.equal(page.data.invited.length, 1);
  assert.equal(page.data.requests.length, 1);
  assert.equal(commands.length, 0);
});
