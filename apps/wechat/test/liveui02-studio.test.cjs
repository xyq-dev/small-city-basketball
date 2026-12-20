const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const { matchStatus, clockText } = require('../utils/api.js');
const studio = require('../pages/live-studio/studio.js');
const root = path.resolve(__dirname, '..');
const route = 'pages/live-studio/index';
const tap = (type, id = 'video') => ({ currentTarget: { dataset: { type, id } } });

function channels(extra = {}) {
  return ['WECHAT_CHANNELS', 'DOUYIN'].map((platform, i) => ({
    platform,
    id: i ? 'douyin' : 'video',
    label: '赛场账号' + i,
    verifiedUntil: '2099-12-31T00:00:00Z',
    ...extra[platform],
  }));
}

function sessionOf(desired, targets) {
  const list = channels();
  return {
    id: 'current',
    desired,
    version: 3,
    approved: true,
    maximumSeconds: 3600,
    budgetFen: 2499,
    sourceEpoch: 1,
    leaseOwned: desired === 'RUNNING',
    observed: desired === 'RUNNING' ? 'LIVE' : 'IDLE',
    startedAt: desired === 'RUNNING' ? new Date().toISOString() : null,
    targets:
      targets ||
      list.map((c) => ({
        channelId: c.id,
        platform: c.platform,
        label: c.label,
        epoch: 1,
        platformState: 'UNKNOWN',
        publicAccountName: '公开' + c.label,
        state: desired === 'RUNNING' ? 'CONNECTED' : 'IDLE',
      })),
  };
}

function fixture({ desired, workspacePatch, hasSession = true, scoring, modalAnswers } = {}) {
  const workspace = {
    match: {
      eventName: '石鼓镇公开赛',
      homeTeamName: '主场村队',
      awayTeamName: '客场村队',
      courtName: '镇篮球场',
      startsAt: '2026-12-21T12:00:00+08:00',
    },
    channels: channels(),
    sessions: desired ? [sessionOf(desired)] : [],
    capabilities: { providerReady: true, canManage: false, canExecute: true, blockers: [] },
    ...workspacePatch,
  };
  const posted = [];
  const wx = createWx({ modalAnswers: modalAnswers || Array(12).fill(true) });
  wx.authorize = ({ success }) => success();
  wx.getSetting = ({ success }) =>
    success({ authSetting: { 'scope.camera': true, 'scope.record': true } });
  wx.createLivePusherContext = () => ({
    start: ({ success }) => success(),
    stop() {},
    switchCamera: ({ success }) => success(),
    startPreview() {},
    stopPreview() {},
  });
  const client = {
    viewerId: () => 'actor',
    sessionRevision: () => 1,
    hasSession: () => hasSession,
    request: async (url, method, body) => {
      if (method === 'POST') {
        posted.push(structuredClone(body));
        if (client.reply) return client.reply(body);
        throw Error('合成网络中断');
      }
      if (String(url).endsWith('/scoring')) {
        if (scoring === 'fail') throw Object.assign(Error('比分读取失败'), { status: 500 });
        if (scoring) return { data: scoring };
        return { data: { match: workspace.match, capabilities: {} } };
      }
      if (client.read) return client.read(url);
      return { data: structuredClone(workspace) };
    },
  };
  const h = loadPage({
    root,
    route,
    wx,
    modules: {
      [path.join(root, 'utils/api.js')]: {
        getClient: () => client,
        uuid: (v) => v,
        matchStatus,
        clockText,
      },
    },
  });
  const { page } = h;
  Object.assign(page, { _alive: true, _visible: true, org: 'org', match: 'match' });
  page.apply(workspace);
  page.onReady();
  const render = (width = 390, height = 844) => {
    const { phone } = buildPreview({
      root,
      route,
      width,
      height: Math.max(height, 400),
      data: page.data,
    });
    return phone.slice(phone.indexOf('<body>'));
  };
  return { ...h, workspace, posted, client, render };
}

test('LIVEUI02 unsigned users cannot load the workbench or persist a command', async () => {
  const h = fixture({ hasSession: false });
  await h.page.load();
  assert.match(h.page.data.error, /请先登录/);
  assert.equal(h.posted.length, 0);
  assert.equal(h.wx.storage.size, 0);
});

test('LIVEUI02 users without execute permission cannot create or start a live session', async () => {
  const h = fixture({
    workspacePatch: {
      capabilities: { providerReady: true, canManage: false, canExecute: false, blockers: [] },
    },
  });
  h.page.selectChannels({ detail: { value: ['video'] } });
  await h.page.create();
  const prepared = fixture({
    desired: 'DRAFT',
    workspacePatch: {
      capabilities: { providerReady: true, canManage: false, canExecute: false, blockers: [] },
    },
  });
  await prepared.page.action(tap('START'));
  assert.equal(h.posted.length, 0);
  assert.equal(prepared.posted.length, 0);
});

test('LIVEUI02 empty channels and load failure stay explicit and never invent approval', async () => {
  const empty = fixture({ workspacePatch: { channels: [] } });
  assert.match(empty.render(), /暂无当前可用频道/);
  assert.doesNotMatch(empty.render(), /已批准|已核验直播中/);
  const failed = fixture();
  failed.client.read = async () => {
    throw Object.assign(Error('直播资料读取失败'), { status: 500 });
  };
  await failed.page.load();
  assert.match(failed.page.data.error, /直播资料读取失败|操作未完成|请/);
});

test('LIVEUI02 single and dual platform selection keep recording off until separately confirmed', async () => {
  const h = fixture();
  h.page.selectChannels({ detail: { value: ['video'] } });
  assert.match(h.render(), /已选 1 个平台/);
  h.page.selectChannels({ detail: { value: ['video', 'douyin'] } });
  assert.match(h.render(), /已选 2 个平台/);
  assert.equal(h.page.data.record, false);
  h.page.setRecord({ detail: { value: true } });
  await h.page.create();
  assert.equal(h.posted.length, 0);
  h.page.recordConsentChange({ detail: { value: ['record'] } });
  await h.page.create();
  assert.equal(h.posted[0].record, true);
  assert.deepEqual(h.posted[0].channelIds, ['video', 'douyin']);
});

test('LIVEUI02 camera or microphone refusal blocks start and does not send START', async () => {
  const h = fixture({ desired: 'DRAFT' });
  h.wx.authorize = ({ scope, success, fail }) => (scope === 'scope.camera' ? fail() : success());
  await h.page.action(tap('START'));
  assert.equal(h.posted.length, 0);
  assert.equal(h.page.data.deviceDenied, true);
  const mic = fixture({ desired: 'DRAFT' });
  mic.wx.authorize = ({ scope, success, fail }) => (scope === 'scope.record' ? fail() : success());
  await mic.page.action(tap('START'));
  assert.equal(mic.posted.length, 0);
  assert.match(mic.page.data.error, /麦克风|摄像头/);
});

test('LIVEUI02 client support and valid accounts never certify publishing or simulcast rights', () => {
  const h = fixture();
  h.page.openCheck();
  const row = (key) => h.page.data.checks.rows.find((item) => item.key === key);
  assert.equal(h.page.data.checks.platformReady, 2);
  for (const key of ['pusher', 'simulcast', 'protocol']) {
    assert.equal(row(key).ok, false);
    assert.match(row(key).text, /待核对/);
  }
  const html = h.render();
  assert.match(html, /小程序推流权限/);
  assert.match(html, /双平台同播许可/);
  assert.doesNotMatch(html, /已开通|同播许可已通过/);
  h.page.setData({ cameraReady: false });
  h.page.refreshStudio();
  assert.match(h.render(), /当前微信不支持实时采集/);
  assert.equal(row('pusher').ok, false);
});

test('LIVEUI02 multiple WeChat accounts require a unique selection and never expand the audience', () => {
  const [video] = channels();
  const accounts = [video, { ...video, id: 'second', label: '第二个视频号' }];
  for (const selected of [[], ['video', 'second'], ['second']]) {
    const h = fixture({ workspacePatch: { channels: accounts } });
    h.page.selectChannels({ detail: { value: selected } });
    h.page.setRecord({ detail: { value: true } });
    h.page.recordConsentChange({ detail: { value: ['record'] } });
    h.page.openCheck();
    h.page.useWechatOnly();
    const expected = selected.length === 1 ? ['second'] : [];
    assert.deepEqual(h.page.data.selected, expected);
    assert.deepEqual(
      h.page.data.channels.filter((c) => c.selected).map((c) => c.id),
      expected,
    );
    assert.equal(h.page.data.checkOpen, false);
    if (!expected.length) {
      assert.match(h.page.data.notice, /选择一个视频号/);
      assert.equal(h.page.data.recordConsent, false);
    }
    assert.equal(h.posted.length, 0);
  }
});

test('LIVEUI02 the shortcut rechecks eligibility and cannot change an existing application', () => {
  const [video] = channels();
  const accounts = [
    video,
    { ...video, id: 'missing', verifiedUntil: null },
    { ...video, id: 'invalid', verifiedUntil: 'invalid' },
    { ...video, id: 'revoked', revoked: true },
  ];
  const h = fixture({ workspacePatch: { channels: accounts } });
  h.page.openCheck();
  assert.deepEqual(h.page.data.checks.wechatIds, ['video']);
  h.page.data.channels[0].verifiedUntil = '2000-01-01T00:00:00Z';
  h.page.useWechatOnly();
  assert.deepEqual(h.page.data.selected, []);
  assert.equal(h.page.data.checks.wechatReady, false);
  assert.equal(h.page.data.channels[0].disabled, true);
  assert.equal(h.posted.length, 0);
  for (const desired of ['DRAFT', 'RUNNING']) {
    const existing = fixture({ desired, workspacePatch: { channels: [video] } });
    existing.page.openCheck();
    assert.doesNotMatch(existing.render(), /仅选视频号/);
    existing.page.useWechatOnly();
    assert.deepEqual(existing.page.data.selected, []);
  }
});

test('LIVEUI02 hidden, locked and stale shortcuts do not modify the selected accounts', () => {
  const [video] = channels();
  for (const lock of [{ busy: true }, { pending: true }, { loading: true }, { checkOpen: false }]) {
    const h = fixture({ workspacePatch: { channels: [video] } });
    h.page.openCheck();
    h.page.setData(lock);
    h.page.useWechatOnly();
    assert.deepEqual(h.page.data.selected, []);
    assert.equal(h.posted.length, 0);
  }
  const h = fixture({ workspacePatch: { channels: [video, { ...video, id: 'other' }] } });
  h.page.selectChannels({ detail: { value: ['video'] } });
  h.page.openCheck();
  h.page.data.channels[0].revoked = true;
  h.page.useWechatOnly();
  assert.deepEqual(h.page.data.selected, []);
  assert.match(h.page.data.notice, /手动选择/);
  assert.equal(h.posted.length, 0);
});

test('LIVEUI02 expired platform authorization clears the selection and check page can keep WeChat only', async () => {
  const h = fixture();
  h.page.selectChannels({ detail: { value: ['video', 'douyin'] } });
  h.workspace.channels[1].verifiedUntil = '2000-01-01T00:00:00Z';
  h.page.apply(h.workspace);
  assert.deepEqual(h.page.data.selected, []);
  h.page.openCheck();
  const html = h.render();
  assert.match(html, /平台账号核验/);
  assert.match(html, /待核对|授权已过期/);
  h.page.useWechatOnly();
  assert.equal(h.page.data.checkOpen, false);
  assert.deepEqual(h.page.data.selected, ['video']);
  assert.equal(h.posted.length, 0);
  assert.match(h.page.data.notice, /不会自动开播/);
});

test('LIVEUI02 approver isolation and duplicate start stay blocked', async () => {
  const h = fixture({ desired: 'DRAFT' });
  h.workspace.sessions[0].approvedByMe = true;
  h.page.apply(h.workspace);
  await h.page.action(tap('START'));
  assert.equal(h.posted.length, 0);
  h.workspace.sessions[0].approvedByMe = false;
  h.page.apply(h.workspace);
  h.page.setData({ pending: true, busy: false });
  await h.page.action(tap('START'));
  assert.equal(h.posted.length, 0);
});

test('LIVEUI02 an unresolved monitor operation blocks start, pause and stop commands', async () => {
  const h = fixture({ desired: 'RUNNING' });
  h.page.setData({ pending: true, busy: false });
  for (const type of ['START', 'PAUSE', 'STOP']) await h.page.action(tap(type));
  assert.equal(h.posted.length, 0);
  assert.equal(h.page.data.pending, true);
});

test('LIVEUI02 only managers can revoke live rights in the running monitor after confirmation', async () => {
  const operator = fixture({ desired: 'RUNNING' });
  operator.page.toggleMore();
  assert.doesNotMatch(operator.render(), /撤销直播与录像授权/);
  await operator.page.action(tap('REVOKE'));
  assert.equal(operator.posted.length, 0);
  const h = fixture({
    desired: 'RUNNING',
    workspacePatch: {
      capabilities: { providerReady: true, canManage: true, canExecute: false, blockers: [] },
    },
    modalAnswers: [false, true],
  });
  h.page.toggleMore();
  assert.match(h.render(), /data-type="REVOKE"[^>]*>撤销直播与录像授权/);
  h.page.setData({ pending: true });
  assert.match(h.render(), /data-type="REVOKE"[^>]*disabled/);
  h.page.setData({ pending: false });
  await h.page.action(tap('REVOKE'));
  assert.equal(h.posted.length, 0);
  await h.page.action(tap('REVOKE'));
  assert.deepEqual(
    h.posted.map((body) => body.type),
    ['REVOKE'],
  );
  assert.equal(h.posted[0].sessionId, 'current');
});

test('LIVEUI02 checks release the native preview before detaching it and cancel late authorization', async () => {
  const h = fixture({ desired: 'DRAFT' });
  const calls = [];
  h.wx.createLivePusherContext = () => ({
    startPreview: () => calls.push('start'),
    stopPreview: () => calls.push(h.page.data.checkOpen ? 'detached' : 'stop'),
  });
  await h.page.togglePreview();
  h.page.openCheck();
  assert.deepEqual(calls, ['start', 'stop']);
  assert.equal(h.page.data.previewing, false);
  assert.equal(h.page._preview, null);
  h.page.closeCheck();
  let allow;
  h.wx.authorize = ({ success }) => {
    allow = success;
  };
  const pending = h.page.togglePreview();
  h.page.openCheck();
  h.page.closeCheck();
  allow();
  await pending;
  assert.equal(h.page.data.previewing, false);
  assert.deepEqual(calls, ['start', 'stop']);
  assert.equal(h.posted.length, 0);
});

function scoreboard(version = 2, points = 21) {
  return {
    snapshot: {
      version,
      status: 'LIVE',
      home: { teamName: '主场村队' },
      away: { teamName: '客场村队' },
      totals: {
        home: { score: points, fouls: 0, timeouts: 0 },
        away: { score: 18, fouls: 0, timeouts: 0 },
      },
      rules: { regulationPeriods: 4 },
      clock: { period: 2, remainingMs: 125000, running: false },
      serverTime: '2026-12-21T12:10:00+08:00',
    },
  };
}

test('LIVEUI02 running clock advances between score polls without additional requests', async () => {
  const scoring = scoreboard();
  Object.assign(scoring.snapshot.clock, {
    running: true,
    remainingMs: 60000,
    anchorServerTime: scoring.snapshot.serverTime,
  });
  const h = fixture({ desired: 'RUNNING', scoring });
  await h.page.loadScore();
  assert.equal(h.page.data.score.clockLabel, '1:00');
  h.page.startScorePoll();
  let reads = 0;
  h.client.request = async () => {
    reads++;
    return { data: scoring };
  };
  const tick = h.intervals.get(h.page._scoreTick);
  assert.equal(typeof tick, 'function');
  h.page._scoreReceivedAt = Date.now() - 2000;
  tick();
  assert.equal(h.page.data.score.clockLabel, '0:58');
  assert.equal(reads, 0);
  scoring.snapshot.clock.running = false;
  scoring.snapshot.clock.remainingMs = 47000;
  await h.page.loadScore();
  tick();
  assert.equal(h.page.data.score.clockLabel, '0:47');
  h.page.stopScorePoll();
  assert.equal(h.intervals.size, 0);
});

test('LIVEUI02 leaving a pending recheck cannot hide a new capture session', async () => {
  const h = fixture({ desired: 'DRAFT' });
  h.page.openCheck();
  let finish;
  h.page.loadScore = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const check = h.page.recheck();
  await h.flush();
  h.page.closeCheck();
  h.page.apply({ ...h.workspace, sessions: [sessionOf('RUNNING')] });
  h.page.setData({ pushUrl: 'synthetic-preview' });
  finish();
  await check;
  assert.equal(h.page.data.checkOpen, false);
  assert.match(h.render(), /id="basketball-source"/);
  h.page.openCheck();
  assert.equal(h.page.data.checkOpen, false);
  h.page.stopScorePoll();
  assert.equal(h.posted.length, 0);
});

test('LIVEUI02 a late score or error cannot replace a newer scoreboard', async () => {
  const h = fixture({ desired: 'RUNNING' });
  const requests = [];
  h.client.request = () => new Promise((resolve, reject) => requests.push({ resolve, reject }));
  const old = h.page.loadScore();
  const failed = h.page.loadScore();
  const latest = h.page.loadScore();
  requests[2].resolve({ data: scoreboard(3, 22) });
  await latest;
  assert.equal(h.page.data.score.homeScore, '22');
  requests[0].resolve({ data: scoreboard(2, 20) });
  await old;
  assert.equal(h.page.data.score.homeScore, '22');
  requests[1].reject(Error('延迟失败'));
  await failed;
  assert.equal(h.page.data.score.homeScore, '22');
  const stopped = h.page.loadScore();
  h.page.stopScorePoll();
  requests[3].resolve({ data: scoreboard(4, 23) });
  await stopped;
  assert.equal(h.page.data.score.homeScore, '22');
});

test('LIVEUI02 the monitor headline follows the observed state even while running is requested', () => {
  const h = fixture({ desired: 'RUNNING' });
  for (const [observed, label] of [
    ['STARTING', '云端连接中'],
    ['PARTIAL', '部分平台异常'],
    ['INTERRUPTED', '采集已中断'],
    ['UNKNOWN', '云端状态待核对'],
    ['LIVE', '云端推送中'],
  ]) {
    h.workspace.sessions[0].observed = observed;
    h.page.apply(h.workspace);
    const html = h.render(320);
    const header = html.slice(html.indexOf('live-monitor-line'), html.indexOf('live-deck'));
    assert.ok(header.includes(label), observed);
    assert.equal(header.includes('class="live-dot"'), observed === 'LIVE');
  }
});

test('LIVEUI02 monitor overlay is read-only and landscape keeps one capture session', async () => {
  const scoring = scoreboard();
  const h = fixture({ desired: 'RUNNING', scoring });
  await h.page.loadScore();
  assert.equal(h.page.data.score.homeScore, '21');
  assert.equal(h.page.data.score.awayScore, '18');
  const html = h.render(844, 390);
  assert.match(html, /主场村队/);
  assert.match(html, /21/);
  assert.match(html, /18/);
  assert.doesNotMatch(html, /data-mini-bindtap="score"|修改比分/);
  h.page.onResize({ size: { windowWidth: 844, windowHeight: 390 } });
  assert.equal(h.page.data.landscape, true);
  assert.equal(h.page.data.session.id, 'current');
  assert.equal(h.posted.length, 0);
});

test('LIVEUI02 one platform can stop while the other stays connected and reconnect requires STOPPED', async () => {
  const running = sessionOf('RUNNING');
  running.targets[1].state = 'STOPPED';
  const h = fixture({
    desired: 'RUNNING',
    workspacePatch: { sessions: [running] },
  });
  h.page.apply(h.workspace);
  const html = h.render(844, 390);
  assert.match(html, /微信视频号/);
  assert.match(html, /重连抖音|已停止|已确认停止/);
  await h.page.target(tap('RECONNECT_TARGET', 'video'));
  assert.equal(h.posted.length, 0);
  h.client.reply = async (body) => {
    h.workspace.sessions[0].version++;
    return { data: { session: h.workspace.sessions[0] } };
  };
  await h.page.target(tap('RECONNECT_TARGET', 'douyin'));
  assert.equal(h.posted[0].type, 'RECONNECT_TARGET');
  assert.equal(h.posted[0].channelId, 'douyin');
});

test('LIVEUI02 unknown stop, hide and public entry withdrawal stay target-scoped', async () => {
  const running = sessionOf('RUNNING');
  running.targets[0].state = 'UNKNOWN';
  running.observed = 'PARTIAL';
  const h = fixture({ desired: 'RUNNING', workspacePatch: { sessions: [running] } });
  h.page.apply(h.workspace);
  assert.match(h.render(), /停止结果未知，仍占用频道|状态未知/);
  await h.page.target(tap('RECONNECT_TARGET', 'video'));
  assert.equal(h.posted.length, 0);
  h.workspace.sessions[0].targets[1].platformState = 'MANUALLY_VERIFIED';
  h.workspace.sessions[0].targets[1].verifiedAt = new Date().toISOString();
  h.page.apply(h.workspace);
  h.page.toggleTarget({ currentTarget: { dataset: { id: 'douyin' } } });
  assert.match(h.render(), /撤回观赛入口/);
  h.page.onHide();
  await h.flush();
  assert.equal(h.page.data.capturing, false);
});

test('LIVEUI02 stop requires confirmation and scoring failure does not rewrite the live session', async () => {
  const h = fixture({ desired: 'RUNNING', scoring: 'fail', modalAnswers: [false] });
  await h.page.loadScore();
  assert.equal(h.page.data.score.ready, false);
  assert.equal(h.page.data.session.desired, 'RUNNING');
  await h.page.action(tap('STOP'));
  assert.equal(h.posted.length, 0);
});

test('LIVEUI02 platform states distinguish capture, relay and manual verification', () => {
  const connected = studio.sessionRow(
    sessionOf('RUNNING', [
      {
        channelId: 'video',
        platform: 'WECHAT_CHANNELS',
        label: '视频号',
        epoch: 1,
        state: 'CONNECTED',
        platformState: 'UNKNOWN',
        publicAccountName: '公开账号',
      },
    ]),
  );
  assert.equal(connected.targets[0].viewState, 'PENDING_VERIFY');
  connected.targets[0].platformState = 'MANUALLY_VERIFIED';
  const verified = studio.sessionRow({
    ...sessionOf('RUNNING'),
    targets: [
      {
        channelId: 'video',
        platform: 'WECHAT_CHANNELS',
        label: '视频号',
        epoch: 1,
        state: 'CONNECTED',
        platformState: 'MANUALLY_VERIFIED',
        publicAccountName: '公开账号',
        verifiedAt: new Date().toISOString(),
      },
    ],
  });
  assert.equal(verified.targets[0].viewState, 'VERIFIED_LIVE');
});
