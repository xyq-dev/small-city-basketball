const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const root = path.resolve(__dirname, '..');
const uid = (n) => '11000000-0000-4000-8000-' + String(n).padStart(12, '0');
const me = uid(21);
const e = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const profile = (n) => ({
  id: uid(n),
  userId: uid(n + 20),
  version: 2,
  displayName: '球员' + n,
  position: ['PG', 'SG', 'SF', 'PF', 'C'][(n - 1) % 5],
  status: 'APPROVED',
  city: n === 2 ? '高州' : '石鼓',
  heightCm: 180,
  travelFen: 1000,
  accommodationFen: 2000,
  priceFen: n * 10000,
  availability: [],
});
const pack = (ns, active = true) => ({
  id: uid(42),
  version: 4,
  status: active ? 'ACTIVE' : 'OPEN',
  members: ns.map((n, i) => ({
    profileId: uid(n),
    profileVersion: 2,
    serviceFen: 8000 * n,
    approved: active || !!i,
  })),
});
async function setup({
  query = {},
  packs = [],
  values,
  respond,
  entries = 7,
  answers = [true, true],
} = {}) {
  const players = Array.from({ length: entries }, (_, i) => profile(i + 1));
  const calls = [],
    listeners = new Set();
  let rev = 0;
  const client = {
    sessionRevision: () => rev,
    onSessionChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async request(url, method, body) {
      if (url === '/v1/auth/session')
        return { data: { user: { id: me }, teamContexts: [], organizations: [] } };
      if (url === '/v1/player-bookings/market/values')
        return { data: values || { viewerUserId: me, players: [], pairs: [] } };
      assert.equal(url, '/v1/player-bookings/market/packs');
      if (!method || method === 'GET') return { data: { viewerUserId: me, packs } };
      assert.equal(method, 'POST');
      calls.push(body);
      if (respond) return respond(body, calls);
      return { data: { packId: uid(42) } };
    },
  };
  const wx = createWx({ modalAnswers: answers });
  const { page: p } = loadPage({
    root,
    route: 'pages/market/index',
    wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { uuid: (v) => v, getClient: () => client },
      [path.join(root, 'utils/booking.js')]: {
        workspace: async () => ({ viewerUserId: me, players, settings: { feeBps: 1000 } }),
      },
    },
  });
  p.onLoad(query);
  await p.onShow();
  assert.equal(p.data.error, '');
  return {
    p,
    wx,
    calls,
    players,
    reset: () => {
      rev++;
      for (const fn of listeners) fn();
    },
  };
}
test('PM01 五个位置、地区、预算、翻页和日期过滤可组合并重置', async () => {
  const { p } = await setup({ entries: 19 });
  assert.equal(p.data.rows.length, 15);
  p.more();
  assert.equal(p.data.rows.length, 19);
  for (const code of ['PG', 'SG', 'SF', 'PF', 'C']) {
    p.position(e({ code }));
    assert.ok(p.data.rows.length && p.data.rows.every((row) => row.code === code));
  }
  p.position(e({ code: '' }));
  p.filter(e({ field: 'city' }, '高州'));
  assert.equal(p.data.rows.length, 1);
  p.filter(e({ field: 'budget' }, '199.99'));
  assert.equal(p.data.rows.length, 0);
  p.filter(e({ field: 'budget' }, '2.345'));
  assert.match(p.data.filterError, /两位/);
  p.clear();
  p.filter(e({ field: 'date' }, '2026-02-29'));
  assert.match(p.data.filterError, /有效日期/);
  p.clear();
  p.sort(e({}, 2));
  assert.equal(p.data.rows[0].id, uid(19));
});
test('PM01 仅选他人，组合最多 5 人，只对服务费计费并封顶，移除后重算', async () => {
  const { p, wx } = await setup();
  for (let i = 1; i <= 7; i++) p.toggle(e({ id: uid(i) }));
  assert.equal(p.data.picks.length, 5);
  assert.equal(p.data.bundle, '完整阵容');
  assert.equal(p.data.fee, '¥80.00');
  assert.equal(p.data.total, '¥2230.00');
  assert.match(p.data.notice, /最多/);
  for (let i = 4; i <= 6; i++) p.toggle(e({ id: uid(i) }));
  assert.equal(p.data.total, '¥610.00');
  p.offer(e({}));
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/market-board/index?tab=offer&ids=' + uid(2) + '%2C' + uid(3),
  );
});
test('PM01 名片分享只带档案编号，切号和下架后无报价残留', async () => {
  const { p, reset, players } = await setup({ query: { id: uid(2) } });
  assert.equal(p.data.detail.total, '¥250.00');
  assert.equal(p.onShareAppMessage().path, '/pages/market/index?id=' + uid(2));
  reset();
  assert.equal(p.data.detail, null);
  assert.equal(p.onShareAppMessage().path, '/pages/market/index');
  players[1].status = 'WITHDRAWN';
  await p.load();
  assert.match(p.data.error, /下架/);
});
test('PM01 授权榜单区分缺失、零分和有效共同场次，筛选对两人都生效', async () => {
  const stats = [2, 3, 4].map((n) => ({
    profileId: uid(n),
    level: n === 2 ? null : 3,
    score: n === 2 ? null : n * 10,
    rating: null,
    completed: 5,
    completionRate: 90,
    matches: 8,
    pointsPerGame: 0,
    growthPercent: n === 3 ? 0 : null,
  }));
  const { p } = await setup({
    values: {
      viewerUserId: me,
      players: stats,
      pairs: [{ profileIds: [uid(3), uid(4)], completed: 4 }],
    },
  });
  p.tab(e({ tab: 'score' }));
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [uid(4), uid(3)],
  );
  p.tab(e({ tab: 'growth' }));
  assert.equal(p.data.rows[0].growth, '0%');
  p.tab(e({ tab: 'pairs' }));
  assert.equal(p.data.duos.length, 1);
  p.position(e({ code: 'SF' }));
  assert.equal(p.data.duos.length, 0);
});
test('PM01 统计身份不匹配时不展示错误身份榜单，仍可查看报价', async () => {
  const { p } = await setup({ values: { viewerUserId: uid(8), players: [], pairs: [] } });
  assert.ok(p.data.statsError);
  assert.equal(p.data.rows.length, 7);
  p.tab(e({ tab: 'score' }));
  assert.equal(p.data.rows.length, 0);
});
test('PM01 未同意、旧版本和本人在内的组合不允许按套餐发邀约', async () => {
  const stale = pack([2, 3]);
  stale.members[0].profileVersion = 1;
  const { p, wx } = await setup({ packs: [pack([2, 3], false), stale, pack([1, 3], false)] });
  await p.packages();
  assert.equal(p.data.packs.length, 1);
  const before = wx.calls.length;
  p.invitePack(e({ id: uid(42) }));
  assert.equal(wx.calls.length, before);
  await p.packCommand(e({ action: 'ACCEPT', id: uid(42) }));
  assert.equal(p.data.packError, '');
});
test('PM01 同意公开的组合按成员次序预填报价，无自动接单', async () => {
  const { p, wx, calls } = await setup({ packs: [pack([3, 2])] });
  await p.packages();
  p.invitePack(e({ id: uid(42) }));
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/market-board/index?tab=offer&ids=' + uid(3) + '%2C' + uid(2) + '&rates=24000%2C16000',
  );
  assert.equal(calls.length, 0);
});
test('PM01 创建套餐不允许抬价，断网后原请求重试沿用编号', async () => {
  const { p, calls } = await setup({
    respond: (body, attempts) => {
      if (attempts.length === 1) throw Error('断网');
      return { data: { packId: uid(42) } };
    },
  });
  p.toggle(e({ id: uid(2) }));
  p.createPack();
  p.packAmount(e({ id: uid(1) }, '101'));
  await p.packCommand(e({ action: 'CREATE' }));
  assert.ok(p.data.packError);
  assert.equal(calls.length, 0);
  p.packAmount(e({ id: uid(1) }, '88.88'));
  await p.packCommand(e({ action: 'CREATE' }));
  assert.equal(p.data.packError, '断网');
  await p.packCommand(e({ action: 'CREATE' }));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].commandId, calls[0].commandId);
  assert.equal(calls[1].members[0].serviceFen, 8888);
  assert.equal(p.data.packDraft.length, 0);
});
test('PM01 套餐操作需本人确认版本，拒绝弹窗不写入，切换身份清空草稿', async () => {
  const { p, calls, reset } = await setup({ packs: [pack([1, 2], false)], answers: [false, true] });
  await p.packages();
  await p.packCommand(e({ id: uid(42), action: 'ACCEPT' }));
  assert.equal(calls.length, 0);
  await p.packCommand(e({ id: uid(42), action: 'CANCEL' }));
  assert.equal(calls[0].expectedVersion, 4);
  p.exitPackages();
  p.toggle(e({ id: uid(2) }));
  p.createPack();
  assert.equal(p.data.packDraft.length, 2);
  reset();
  assert.equal(p.data.packDraft.length, 0);
  assert.equal(p.data.picks.length, 0);
});
test('PM01 私人套餐和草稿分享使用固定封面，不带成员或报价', async () => {
  const { p } = await setup();
  p.toggle(e({ id: uid(2) }));
  p.createPack();
  const share = p.onShareAppMessage();
  assert.equal(share.path, '/pages/market/index');
  assert.equal(share.imageUrl, '/assets/icon-v4/player.png');
  assert.ok(require('node:fs').existsSync(path.join(root, share.imageUrl)));
});
test('PM01 搭档超出目录只保留本人撤销权，其他用户无入口', async () => {
  const { p, calls } = await setup({ packs: [pack([1, 201]), pack([2, 202])] });
  await p.packages();
  assert.equal(p.data.packs.length, 1);
  assert.ok(p.data.packs[0].incomplete);
  await p.packCommand(e({ id: uid(42), action: 'ACCEPT' }));
  assert.equal(calls.length, 0);
  await p.packCommand(e({ id: uid(42), action: 'CANCEL' }));
  assert.equal(calls[0].action, 'CANCEL');
});
