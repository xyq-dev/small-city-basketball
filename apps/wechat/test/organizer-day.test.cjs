const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const id = (n) => '11111111-0000-4111-8111-' + String(n).padStart(12, '0');
const orgId = id(1),
  eventId = id(2),
  matchId = id(3),
  publicEvent = 'e'.repeat(43);
const scope = { orgId, eventId };
const base = '/v1/orgs/' + orgId;
const tap = (dataset) => ({ currentTarget: { dataset } });
function gate() {
  let resolve;
  const value = new Promise((r) => {
    resolve = r;
  });
  return { value, resolve };
}
function game(n, status, startsAt) {
  const match = {
    id: id(n),
    eventId,
    roundNo: 1,
    version: 10,
    courtName: '石鼓馆',
    startsAt,
    status,
    home: { entryId: id(20), teamName: '黄坡队' },
    away: { entryId: id(21), teamName: '祥山队' },
  };
  return {
    match,
    event: { id: eventId, name: '渔网杯', status: 'RUNNING', version: 5 },
    snapshot: {
      matchId: id(n),
      eventId,
      status,
      version: 10,
      lastEventSeq: 9,
      ...match,
      serverTime: '2099-12-31T11:31:00Z',
      rules: { allowedScoreValues: [1, 2, 3], regulationPeriods: 4 },
      totals: {
        home: { score: 72, fouls: 3, timeouts: 1 },
        away: { score: 68, fouls: 2, timeouts: 1 },
      },
      clock: { period: 4, running: false, remainingMs: 138000 },
      collected: { playerStatistics: true },
    },
    playerRoster: { home: [{ memberId: id(19), name: '张甲', jerseyNo: 30 }], away: [] },
    capabilities: {
      canManageStaff: true,
      canAcquireControl: status === 'LIVE' || status === 'READY',
    },
  };
}
function harness(route = 'pages/organizer/day') {
  const h = loadPage({ root, route });
  const state = {
    event: {
      id: eventId,
      orgId,
      name: '渔网杯',
      format: 'GROUP_KNOCKOUT',
      permissions: { canManageEvent: true },
    },
    orgId,
    games: [
      game(3, 'LIVE', '2099-12-31T11:30:00Z'),
      game(4, 'READY', '2099-12-31T13:00:00Z'),
      game(5, 'FINAL', '2099-12-31T16:00:00Z'),
    ],
    publication: { status: 'ACTIVE', publicEventId: publicEvent },
    history: [],
    requests: [],
    writes: [],
  };
  const api = h.requireLocal('utils/api.js');
  const client = {
    hasSession: () => true,
    sessionRevision: () => 1,
    viewerId: () => id(7),
    request: async (url, method = 'GET', body) => {
      state.requests.push(url);
      if (url === '/v1/auth/session')
        return {
          data: {
            user: { id: id(7) },
            organizations: [{ id: state.orgId, name: '主办方', role: 'ORG_OWNER' }],
            teamContexts: [],
          },
        };
      if (url === base + '/events/' + eventId) return { data: structuredClone(state.event) };
      if (url === base + '/events/' + eventId + '/groups')
        return {
          data: {
            event: state.event,
            competition: {
              groupRoundCount: 3,
              groups: [{ label: 'A组', participants: [{ entryId: id(20) }, { entryId: id(21) }] }],
            },
          },
        };
      if (url === base + '/events/' + eventId + '/standings')
        return { data: { event: { id: eventId }, publication: state.publication } };
      const list = base + '/scoring-matches?eventId=' + eventId + '&limit=100';
      if (url === list || url === list + '&cursor=next') {
        const rows = url === list ? state.games.slice(0, 1) : state.games.slice(1);
        return {
          meta: { nextCursor: url === list ? 'next' : null },
          data: rows.map(({ match: m }) => ({
            matchId: m.id,
            eventId: m.eventId,
            startsAt: m.startsAt,
            homeTeamName: m.home.teamName,
            awayTeamName: m.away.teamName,
            status: m.status,
            score: null,
          })),
        };
      }
      const selected = state.games.find((row) =>
        url.startsWith(base + '/matches/' + row.match.id + '/'),
      );
      if (!selected) throw new Error('请求越界');
      if (url.endsWith('/scoring')) {
        if (state.late && selected.match.id === matchId) await state.late.value;
        if (state.offline) throw new Error('网络已断开');
        return { data: structuredClone(selected) };
      }
      if (url.endsWith('/scorekeeper-lease'))
        return {
          data: { clientInstanceId: body.clientInstanceId, leaseId: id(31), fencingToken: '8' },
        };
      if (url.endsWith('/scoring-events?limit=100')) return { data: state.history, meta: {} };
      if (url.endsWith('/commands') && method === 'POST') {
        state.writes.push(structuredClone(body));
        if (state.offline) throw new Error('网络已断开');
        return { data: { snapshot: structuredClone(selected.snapshot) } };
      }
      throw new Error('未知请求');
    },
  };
  api.getClient = () => client;
  h.page.onLoad({ ...scope, matchId });
  return { ...h, state, client };
}
test('比赛日 · 范围内分页、北京时间跨日、场次切换与按权限路由', async () => {
  const h = harness(),
    { page, wx, state } = h;
  await page.onShow();
  assert.equal(page.data.game.stage, 'A组 · 小组赛');
  assert.equal(page.data.game.center, '72 : 68');
  assert.equal(page.data.count, 2);
  assert.deepEqual(
    page.data.dates.map((d) => d.key),
    ['2099-12-31', '2100-01-01'],
  );
  assert.equal(h.intervals.size, 1);
  page.open(tap({ key: 'primary' }));
  assert.ok(
    wx.calls
      .at(-1)
      .url.includes('scorer/index?orgId=' + orgId + '&eventId=' + eventId + '&matchId=' + matchId),
  );
  await page.chooseMatch(tap({ id: id(4) }));
  assert.equal(page.data.game.center, '21:00');
  page.open(tap({ key: 'solo' }));
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/organizer/solo?orgId=' + orgId + '&eventId=' + eventId + '&matchId=' + id(4),
  );
  for (const [key, route] of [
    ['live', 'live-studio'],
    ['staff', 'staff-configuration'],
    ['move', 'reschedule'],
    ['check', 'org-match'],
    ['all', 'org-event'],
  ]) {
    page.open(tap({ key }));
    assert.ok(wx.calls.at(-1).url.startsWith('/pages/' + route + '/index?'));
    assert.ok(wx.calls.at(-1).url.includes('orgId=' + orgId + '&eventId=' + eventId));
  }
  await page.chooseDate({ detail: { value: 1 } });
  assert.equal(h.intervals.size, 0);
  page.open(tap({ key: 'primary' }));
  assert.equal(
    wx.calls.at(-1).url,
    '/pages/organizer/report?orgId=' + orgId + '&eventId=' + eventId + '&matchId=' + id(5),
  );
  state.games[2].match.adjudication = { kind: 'CANCELLED' };
  await page.focus();
  assert.equal(page.data.game.report, false);
  assert.equal(page.data.game.center, '00:00');
  assert.equal(state.writes.length, 0);
  h.unload();
});
test('比赛日 · 赛事身份和场次必须同时匹配，篡改组织、赛程或记分快照均不可见', async () => {
  for (const mutate of [
    (s) => {
      s.orgId = id(37);
    },
    (s) => {
      s.event.id = id(37);
    },
    (s) => {
      s.games[2].match.eventId = id(37);
    },
    (s) => {
      s.games[0].snapshot.matchId = id(37);
    },
  ]) {
    const h = harness();
    mutate(h.state);
    await h.page.onShow();
    assert.equal(h.page.data.game, null);
    h.page.open(tap({ key: 'primary' }));
    h.page.open(tap({ key: 'solo' }));
    assert.ok(!h.wx.calls.some((r) => r.type === 'navigateTo'));
    assert.equal(h.intervals.size, 0);
    h.unload();
  }
});
test('比赛日 · 会话切换和切换场次后不接收旧结果，网络恢复自动读新比分', async () => {
  const h = harness(),
    { state, page } = h;
  await page.onShow();
  state.offline = true;
  await page.focus();
  assert.equal(page.data.game, null);
  assert.match(page.data.focusError, /网络/);
  state.offline = false;
  state.games[0].snapshot.totals.home.score = 75;
  await h.intervals.get(page.timer)();
  assert.equal(page.data.game.center, '75 : 68');
  state.late = gate();
  const stale = page.focus();
  await page.chooseMatch(tap({ id: id(4) }));
  state.late.resolve();
  await stale;
  assert.equal(page.data.game.id, id(4));
  state.late = gate();
  const pending = page.chooseMatch(tap({ id: matchId }));
  page.onSessionReset();
  state.late.resolve();
  await pending;
  assert.equal(h.intervals.size, 0);
  assert.equal(page.data.tournament, null);
  assert.equal(page.data.game, null);
  h.unload();
});
test('比赛日 · 群公告仅使用有效的公开链接和用户编辑后的标题，撤销、私有、越权不共享', async () => {
  const { page, state, wx, unload } = harness();
  await page.onShow();
  const share = () => page.onShareAppMessage({ from: 'button' });
  assert.equal(share().path, '/pages/home/index');
  await page.announcement();
  page.editAnnouncement({ detail: { value: '今晚赛场见！' } });
  assert.equal(share().title, '今晚赛场见！');
  assert.equal(share().path, '/pages/event/index?event=' + publicEvent);
  assert.equal(page.onShareAppMessage({ from: 'menu' }).path, '/pages/home/index');
  page.cancelAnnouncement();
  state.publication.status = 'REVOKED';
  await page.announcement();
  assert.equal(share().path, '/pages/home/index');
  state.publication.status = 'ACTIVE';
  state.event.permissions.canManageEvent = false;
  await page.announcement();
  assert.equal(share().path, '/pages/home/index');
  await page.load();
  for (const key of ['live', 'staff', 'move']) {
    page.open(tap({ key }));
    if (key === 'staff') assert.ok(wx.calls.at(-1).url.startsWith('/pages/org-match/'));
  }
  assert.equal(wx.calls.filter((r) => r.type === 'navigateTo').length, 1);
  assert.equal(state.writes.length, 0);
  unload();
});
test('现场记分 · 记分弹窗受规则、租约和版本限制，选择队员后只记一次，可撤销', async () => {
  const h = harness('pages/scorer/index'),
    { page, state } = h;
  state.history = [
    {
      id: id(78),
      seq: 9,
      type: 'STAT_RECORDED',
      payload: { side: 'HOME', kind: 'SCORE', memberId: id(19), value: 3 },
      serverTime: '2099-12-31T12:42:00Z',
    },
  ];
  await h.flush();
  assert.equal(page.data.board.gameClock, '02:18');
  assert.equal(page.data.latest.change, '69 : 68  →  72 : 68');
  assert.equal(page.data.latest.stamp, '20:42');
  await page.acquire();
  const press = (v) => page.quickScore(tap({ side: 'HOME', value: v }));
  press(5);
  assert.equal(page.data.shot, null);
  press(2);
  assert.equal(page.data.shot.players.length, 2);
  page.assignShot(tap({ index: 1 }));
  page.assignShot(tap({ index: 1 }));
  await h.flush();
  assert.equal(state.writes.length, 1);
  assert.equal(state.writes[0].type, 'RECORD_STAT');
  assert.equal(state.writes[0].payload.memberId, id(19));
  assert.equal(page.data.pick.home, 0, 'the scorer of a shot is not carried into the next foul');
  assert.equal(state.writes[0].payload.value, 2);
  assert.equal(state.writes[0].control.fencingToken, '8');
  page.askVoid(tap({ id: id(78) }));
  page.submitVoid();
  assert.equal(state.writes.length, 1);
  page.voidInput({ detail: { value: '核实本球为无效进球' } });
  page.submitVoid();
  await h.flush();
  assert.equal(state.writes.at(-1).type, 'VOID_STAT');
  assert.equal(state.writes.at(-1).payload.targetEventId, id(78));
  press(3);
  page._matchVersion++;
  page.assignShot(tap({ index: 1 }));
  assert.equal(state.writes.length, 2);
  press(3);
  page.onHide();
  page.assignShot(tap({ index: 0 }));
  assert.equal(state.writes.length, 2);
  assert.equal(h.intervals.size, 0);
  h.unload();
});
test('现场记分 · 未归属只记球队，断线不重复发命令，拒绝跨赛事快照', async () => {
  const h = harness('pages/scorer/index'),
    { page, state } = h;
  await h.flush();
  await page.acquire();
  state.offline = true;
  page.quickScore(tap({ side: 'HOME', value: 1 }));
  page.assignShot(tap({ index: 0 }));
  await h.flush();
  assert.equal(state.writes[0].payload.memberId, null);
  assert.equal(page.data.pending.body.commandId, state.writes[0].commandId);
  page.quickScore(tap({ side: 'AWAY', value: 2 }));
  assert.equal(page.data.shot, null);
  assert.equal(state.writes.length, 1);
  h.unload();
  const other = harness('pages/scorer/index');
  other.state.games[0].event.id = id(12);
  await other.flush();
  assert.equal(other.page.data.match, null);
  assert.equal(other.page.data.unavailable, true);
  other.unload();
});
test('比赛日与现场记分 · 兼容窄屏到大屏的原生模板，所有重要控件保留', async () => {
  for (const name of ['organizer-day', 'organizer-scorer']) {
    const { route, data, expectText } = require(
      '../../../tests/mini-program/fixtures/' + name + '.json',
    );
    for (const width of [320, 390, 430]) {
      const doc = buildPreview({ root, route, width, height: 844, data });
      for (const title of expectText) assert.ok(doc.phone.includes(title), title);
    }
  }
});
test('公开比赛详情 · 慢媒体不阻断 2 秒比分撤销更新，断线、撤权、隐藏后旧响应失效', async () => {
  const timers = new Map();
  const h = loadPage({
    root,
    route: 'pages/match/index',
    globals: {
      setInterval(fn, ms) {
        timers.set(ms, fn);
        return ms;
      },
      clearInterval(ms) {
        timers.delete(ms);
      },
    },
  });
  const event = publicEvent,
    match = 'm'.repeat(43);
  const media = gate();
  let score = 12,
    status = 200,
    reads = 0;
  const api = h.requireLocal('utils/api.js');
  api.getClient = () => ({
    requestPublic: async (url) => {
      if (url.endsWith('/media')) return media.value;
      ++reads;
      if (status !== 200) throw { status, message: '断线' };
      return {
        data: {
          publicEventId: event,
          publicMatchId: match,
          status: 'LIVE',
          eventName: '渔网杯',
          home: { teamName: '黄坡' },
          away: { teamName: '祥山' },
          score: { home: score, away: 11 },
        },
      };
    },
  });
  h.page.onLoad({ event, match });
  h.page.onShow();
  await h.flush();
  assert.equal(h.page.data.snapshot.score.home, 12);
  score = 9;
  timers.get(2000)();
  await h.flush();
  assert.equal(h.page.data.snapshot.score.home, 9);
  status = 500;
  timers.get(2000)();
  await h.flush();
  assert.ok(h.page.data.stale);
  status = 200;
  score = 11;
  timers.get(2000)();
  await h.flush();
  assert.equal(h.page.data.snapshot.score.home, 11);
  assert.equal(h.page.data.stale, false);
  status = 403;
  timers.get(2000)();
  await h.flush();
  assert.equal(h.page.data.snapshot, null);
  media.resolve({ data: { media: [{}] } });
  await h.flush();
  assert.equal(h.page.data.media.length, 0);
  h.page.onHide();
  assert.equal(timers.size, 0);
  status = 200;
  h.page.onShow();
  await h.flush();
  assert.equal(reads, 6);
  assert.equal(h.page.data.snapshot.score.home, 11);
  h.unload();
});

test('同一记分版本在记分台、主办方直播监看、匿名看台和比赛详情同步，跨场次数据不可沿用', async () => {
  const scorer = harness('pages/scorer/index');
  await scorer.flush();
  await scorer.page.acquire();
  const snapshot = scorer.state.games[0].snapshot;
  const key = 'm'.repeat(43);
  function publicGame() {
    return {
      publicEventId: publicEvent,
      publicMatchId: key,
      eventName: '渔网杯',
      status: 'LIVE',
      home: { teamName: '黄坡队' },
      away: { teamName: '祥山队' },
      clock: { ...snapshot.clock },
      score: { home: snapshot.totals.home.score, away: snapshot.totals.away.score },
      channelProfile: { name: '渔网杯直播', finderUserName: 'sphSynthetic123' },
    };
  }
  const live = loadPage({ root, route: 'pages/live-studio/index' });
  Object.assign(live.page, { org: orgId, eventId, match: matchId, _alive: true, _visible: true });
  live.requireLocal('utils/api.js').getClient = () => scorer.client;
  const watch = loadPage({ root, route: 'pages/watch/index' });
  const cup = { publicEventId: publicEvent, name: '渔网杯' };
  watch.page.onLoad({ mode: 'live' });
  watch.page.setData({ 'dir.items': [cup] });
  const guest = watch.requireLocal('utils/api.js');
  guest.getClient = () => ({});
  guest.allSchedule = async () => [publicGame()];
  await watch.page.loadLiveBoard([cup]);
  const detail = loadPage({ root, route: 'pages/match/index' });
  detail.requireLocal('utils/api.js').getClient = () => ({
    requestPublic: async (url) => ({ data: url.endsWith('/media') ? { media: [] } : publicGame() }),
  });
  detail.page.onLoad({ event: publicEvent, match: key });
  await detail.flush();
  async function check(points) {
    await Promise.all([
      live.page.loadScore(),
      watch.page.refreshLiveBoard(''),
      detail.page.load(true),
    ]);
    assert.equal(scorer.page.data.board.home.score, points);
    assert.equal(live.page.data.score.homeScore, String(points));
    assert.equal(watch.page.data.liveBoard.current[0].hostScore.home, points);
    assert.equal(detail.page.data.snapshot.score.home, points);
  }
  await check(72);
  snapshot.totals.home.score = 75;
  ++snapshot.version;
  scorer.page.quickScore(tap({ side: 'HOME', value: 3 }));
  scorer.page.assignShot(tap({ index: 0 }));
  await scorer.flush();
  await check(75);
  snapshot.totals.home.score = 72;
  ++snapshot.version;
  await scorer.page.command('VOID_STAT', { targetEventId: id(15), reason: '合成撤销' }, '撤销');
  await check(72);
  scorer.state.games[0].snapshot.matchId = id(4);
  await live.page.loadScore();
  assert.equal(live.page.data.score.ready, false);
  guest.allSchedule = async () => [{ ...publicGame(), publicEventId: 'z'.repeat(43) }];
  await watch.page.refreshLiveBoard('');
  assert.equal(watch.page.data.liveBoard.current.length, 0);
  assert.equal(scorer.state.writes.length, 2);
  live.page.stopScorePoll();
  watch.unload();
  detail.unload();
  scorer.unload();
});
