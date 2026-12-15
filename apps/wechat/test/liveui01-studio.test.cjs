const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const studio = require('../pages/live-studio/studio.js');
const root = path.resolve(__dirname, '..');
const route = 'pages/live-studio/index';
const tap = (type, id = 'video') => ({ currentTarget: { dataset: { type, id } } });
const select = { detail: { value: ['video', 'douyin'] } };
function fixture(desired) {
  const channels = ['WECHAT_CHANNELS', 'DOUYIN'].map((platform, i) => ({
    platform,
    id: i ? 'douyin' : 'video',
    label: '赛场账号' + i,
    verifiedUntil: '2099-12-31T00:00:00Z',
  }));
  const session = {
    id: 'current',
    desired,
    version: 3,
    approved: true,
    maximumSeconds: 3600,
    budgetFen: 2499,
    sourceEpoch: 1,
    leaseOwned: desired === 'RUNNING',
    observed: desired === 'RUNNING' ? 'LIVE' : 'IDLE',
    targets: channels.map((c) => ({
      channelId: c.id,
      platform: c.platform,
      label: c.label,
      epoch: 1,
      platformState: 'UNKNOWN',
      publicAccountName: '公开' + c.label,
      state: desired === 'RUNNING' ? 'CONNECTED' : 'IDLE',
    })),
  };
  const workspace = {
    match: {
      eventName: '石鼓镇渔网杯',
      homeTeamName: '主场村队',
      awayTeamName: '客场村队',
      courtName: '镇篮球场',
    },
    channels,
    sessions: desired ? [session] : [],
    capabilities: { providerReady: true, canManage: false, canExecute: true, blockers: [] },
  };
  const posted = [],
    device = [];
  const wx = createWx({ modalAnswers: Array(10).fill(true) });
  wx.authorize = ({ scope, success }) => {
    device.push(scope);
    success();
  };
  wx.createLivePusherContext = (id) => ({
    start: ({ success }) => {
      device.push('start:' + id);
      success();
    },
    stop: () => device.push('stop'),
    switchCamera: ({ success }) => {
      device.push('switchCamera');
      success();
    },
  });
  const client = {
    viewerId: () => 'actor',
    sessionRevision: () => 1,
    hasSession: () => true,
    request: async (url, method, body) => {
      if (method !== 'POST') return { data: structuredClone(workspace) };
      posted.push(structuredClone(body));
      if (client.reply) return client.reply(body);
      throw Error('合成网络中断');
    },
  };
  const h = loadPage({
    root,
    route,
    wx,
    modules: { [path.join(root, 'utils/api.js')]: { getClient: () => client, uuid: (v) => v } },
  });
  const { page } = h;
  Object.assign(page, { _alive: true, _visible: true, org: 'org', match: 'match' });
  page.apply(workspace);
  page.onReady();
  const render = (width = 390, height = 844) => {
    const { phone } = buildPreview({ root, route, width, height, data: page.data });
    return phone.slice(phone.indexOf('<body>'));
  };
  return { ...h, session, workspace, posted, client, device, render };
}

test('LIVEUI01 one CREATE carries both destinations, exact yuan conversion and recording off by default', async () => {
  const h = fixture();
  assert.equal(h.page.data.record, false);
  h.page.selectChannels(select);
  for (const width of [320, 390, 430]) {
    const html = h.render(width);
    assert.match(html, /石鼓镇渔网杯/);
    assert.match(html, /主场村队/);
    assert.match(html, /微信视频号/);
    assert.match(html, /抖音/);
    assert.match(html, /已选 2 个平台/);
    assert.doesNotMatch(html, /\{\{|本次申请包含录制/);
  }
  for (const invalid of ['1.001', '1e3', '-1', '0', '10000.01', '1元', '']) {
    h.page.setData({ budgetYuan: invalid });
    await h.page.create();
  }
  assert.equal(h.posted.length, 0);
  assert.equal(studio.parseBudget('10000.00'), 1000000);
  assert.equal(studio.parseBudget('0.01'), 1);
  assert.equal(studio.parseBudget('1.2'), 120);
  h.page.setData({ budgetYuan: '0.29', minutes: '80' });
  await h.page.create();
  assert.equal(h.posted.length, 1);
  assert.deepEqual(h.posted[0], {
    type: 'CREATE',
    channelIds: ['video', 'douyin'],
    budgetFen: 29,
    maximumSeconds: 4800,
    record: false,
    clientRequestId: h.posted[0].clientRequestId,
  });
  await h.page.retry();
  assert.deepEqual(h.posted[1], h.posted[0]);
});

test('LIVEUI01 expiring an account blocks the whole selection until the operator chooses again', async () => {
  const h = fixture();
  h.page.selectChannels(select);
  h.workspace.channels[1].verifiedUntil = '2000-01-01T00:00:00Z';
  h.page.apply(h.workspace);
  assert.deepEqual(h.page.data.selected, []);
  assert.match(h.render(), /授权已过期/);
  h.page.selectChannels(select);
  await h.page.create();
  assert.equal(h.posted.length, 0);
});

test('LIVEUI01 no START or actual camera activation by the approver, without approval or after permission refusal', async () => {
  const h = fixture('DRAFT');
  h.session.approvedByMe = true;
  h.page.apply(h.workspace);
  await h.page.action(tap('START'));
  Object.assign(h.session, { approvedByMe: false, approved: false });
  h.page.apply(h.workspace);
  await h.page.action(tap('START'));
  assert.deepEqual(h.device, []);
  h.session.approved = true;
  h.page.apply(h.workspace);
  h.wx.authorize = ({ scope, success, fail }) => (scope === 'scope.camera' ? success() : fail());
  await h.page.action(tap('START'));
  assert.deepEqual(h.posted, []);
  assert.equal(h.page.data.deviceDenied, true);
  assert.match(h.render(), /打开摄像头与麦克风设置/);
});

test('LIVEUI01 dual monitoring keeps one leased camera, reports measured network state and ignores a stale heartbeat', async () => {
  const h = fixture('PAUSED');
  const source = {
    sourceEpoch: 2,
    pushUrl: 'rtmps://example.org/test?synthetic=1',
    leaseToken: 'synthetic-token',
  };
  let delay;
  h.client.reply = async (body) => {
    if (body.type === 'HEARTBEAT')
      return new Promise((resolve) => {
        delay = resolve;
      });
    if (body.type === 'START') {
      Object.assign(h.session, {
        desired: 'RUNNING',
        observed: 'LIVE',
        leaseOwned: true,
        sourceEpoch: 2,
        version: 4,
        startedAt: new Date().toISOString(),
      });
      return { data: { session: h.session, source } };
    }
    assert.equal(body.type, 'PAUSE');
    Object.assign(h.session, { desired: 'PAUSED', observed: 'STOPPING', version: 6 });
    return { data: { session: h.session } };
  };
  await h.page.action(tap('START'));
  await h.flush();
  assert.deepEqual(h.device, ['scope.camera', 'scope.record', 'start:basketball-source']);
  assert.equal(h.page.data.capturing, true);
  assert.equal(h.page.data.networkText, '');
  assert.match(h.page.data.elapsed, /^00:00:\d\d$/);
  h.page.netStatus({ detail: { info: { videoBitrate: 2560, videoFPS: 30 } } });
  assert.equal(h.page.data.networkText, '2.56 Mbps · 30 fps');
  h.page.toggleMute();
  h.page.switchCamera();
  assert.equal(h.page.data.muted, true);
  assert.equal(h.device.at(-1), 'switchCamera');
  const stale = structuredClone(h.session);
  h.session.version = 5;
  Object.assign(h.session.targets[0], {
    state: 'CONNECTED',
    platformState: 'MANUALLY_VERIFIED',
    verifiedAt: new Date().toISOString(),
  });
  h.page.apply(h.workspace);
  delay({ data: { session: stale, source } });
  await h.flush();
  assert.equal(h.page.data.session.version, 5);
  assert.match(h.render(844, 400), /人工核验/);
  assert.equal(h.page.data.capturing, true);
  h.page.onHide();
  await h.flush();
  assert.equal(h.posted.at(-1).type, 'PAUSE');
  assert.equal(h.posted.at(-1).expectedVersion, 5);
  assert.equal(h.page.data.pushUrl, '');
  assert.equal(h.intervals.size, 0);
  assert.doesNotMatch(JSON.stringify([...h.wx.storage.values()]), /synthetic-token|rtmps/);
});

test('LIVEUI01 opening one audience entry requires a fresh confirmation of its public account, picture and sound', async () => {
  const h = fixture('RUNNING');
  h.page.toggleTarget(tap('VERIFY_TARGET'));
  const html = h.render();
  assert.match(html, /平台待核验/);
  assert.match(html, /核验开播并开放入口/);
  assert.doesNotMatch(html, /人工核验/);
  assert.match(html, /本机未采集/);
  const delayed = h.page.target(tap('VERIFY_TARGET'));
  h.session.targets[0].publicAccountName = '新公开账号';
  h.page.apply(h.workspace);
  await delayed;
  assert.equal(h.posted.length, 0);
  h.session.leaseOwned = false;
  h.page.apply(h.workspace);
  await h.page.target(tap('VERIFY_TARGET'));
  assert.equal(h.posted.length, 0);
  h.workspace.capabilities.canManage = true;
  h.page.apply(h.workspace);
  await h.page.target(tap('VERIFY_TARGET'));
  const modal = h.wx.calls.filter((c) => c.type === 'showModal').at(-1);
  assert.match(modal.content, /微信视频号.*新公开账号.*画面.*声音.*许可/);
  assert.deepEqual(h.posted[0], {
    type: 'VERIFY_TARGET',
    sessionId: 'current',
    channelId: 'video',
    expectedVersion: 3,
    clientRequestId: h.posted[0].clientRequestId,
  });
  assert.doesNotMatch(JSON.stringify(h.posted), /新公开账号/);
});

test('LIVEUI01 withdrawal, stop and reconnection each use only the chosen target and the current version', async () => {
  const h = fixture('RUNNING');
  const target = h.session.targets[1];
  target.publicAccountName = '';
  h.page.apply(h.workspace);
  await h.page.target(tap('VERIFY_TARGET', 'douyin'));
  await h.page.target(tap('RECONNECT_TARGET', 'douyin'));
  await h.page.target(tap('HIDE_TARGET', 'douyin'));
  assert.equal(h.posted.length, 0);
  Object.assign(target, {
    publicAccountName: '合成账号',
    platformState: 'MANUALLY_VERIFIED',
    verifiedAt: new Date().toISOString(),
  });
  h.page.apply(h.workspace);
  h.client.reply = async (body) => {
    if (body.type === 'HIDE_TARGET') target.platformState = 'UNKNOWN';
    if (body.type === 'STOP_TARGET') target.state = 'STOPPED';
    h.session.version++;
    return { data: { session: h.session } };
  };
  for (const type of ['HIDE_TARGET', 'STOP_TARGET', 'RECONNECT_TARGET']) {
    await h.page.target(tap(type, 'douyin'));
    await h.flush();
  }
  assert.deepEqual(
    h.posted.map((body) => [body.type, body.channelId, body.expectedVersion]),
    [
      ['HIDE_TARGET', 'douyin', 3],
      ['STOP_TARGET', 'douyin', 4],
      ['RECONNECT_TARGET', 'douyin', 5],
    ],
  );
});

test('LIVEUI01 manual local preview uses only the camera and closes without sending a stream or a command', async () => {
  const h = fixture('DRAFT');
  h.wx.createLivePusherContext = () => ({
    startPreview: () => h.device.push('preview'),
    stopPreview: () => h.device.push('stopPreview'),
  });
  assert.match(h.render(), /本机试镜 · 不推流/);
  await h.page.togglePreview();
  assert.deepEqual(h.device, ['scope.camera', 'preview']);
  assert.match(h.render(), /本机试镜 · 未推流/);
  assert.equal(h.page.data.pushUrl, '');
  assert.equal(h.page.data.capturing, false);
  h.page.onHide();
  assert.deepEqual(h.device, ['scope.camera', 'preview', 'stopPreview']);
  assert.equal(h.page.data.previewing, false);
  assert.deepEqual(h.posted, []);
});

test('LIVEUI01 backgrounding while a target write is in flight pauses the same source with the resulting version', async () => {
  const h = fixture('RUNNING');
  h.page._lease = { sourceEpoch: 1, sessionId: h.session.id };
  h.page.setData({ capturing: true });
  let release;
  h.client.reply = async (body) => {
    if (body.type === 'VERIFY_TARGET')
      await new Promise((resolve) => {
        release = resolve;
      });
    h.session.version++;
    if (body.type === 'PAUSE') h.session.desired = 'PAUSED';
    return { data: { session: h.session } };
  };
  const command = h.page.target(tap('VERIFY_TARGET'));
  await h.flush();
  h.page.onHide();
  assert.equal(h.page.data.capturing, false);
  release();
  await command;
  await h.flush();
  assert.deepEqual(
    h.posted.map((b) => [b.type, b.expectedVersion]),
    [
      ['VERIFY_TARGET', 3],
      ['PAUSE', 4],
    ],
  );
  assert.equal(h.page.data.session.desired, 'PAUSED');
});

test('LIVEUI01 losing a source lease clears the local camera, even during a target write', async () => {
  const h = fixture('RUNNING');
  h.page._lease = { sourceEpoch: 1, sessionId: h.session.id, leaseToken: 'test-token' };
  h.page._pusher = h.wx.createLivePusherContext('basketball-source');
  h.page.setData({ capturing: true, pushUrl: 'rtmps://example.org/synthetic', busy: true });
  h.client.reply = async () => {
    throw { code: 'STREAM_SOURCE_FENCED' };
  };
  await h.page.beat();
  assert.equal(h.page.data.capturing, false);
  assert.equal(h.page.data.pushUrl, '');
  assert.equal(h.page._lease, null);
  assert.match(h.page.data.error, /采集续租失败/);
  assert.deepEqual(h.device, ['stop']);
  assert.doesNotMatch(JSON.stringify([...h.wx.storage.values()]), /test-token/);
});

test('LIVEUI01 no platform is advertised as verified when the account data is unavailable', () => {
  const channel = studio.channelRow({ platform: 'DOUYIN', revoked: false });
  assert.doesNotMatch(channel.statusText, /已核验/);
  const h = fixture('RUNNING');
  Object.assign(h.session.targets[0], {
    platformState: 'MANUALLY_VERIFIED',
    publicAccountName: '',
  });
  h.page.apply(h.workspace);
  assert.equal(h.page.data.session.targets[0].verified, false);
});
