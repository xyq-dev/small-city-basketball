// Keep display data independent of the stored commands and private source lease.
const stream = require('../../utils/streaming');
const ui = require('../../utils/ui');
const scoring = require('../../utils/scoring');
const labels = {
  DOUYIN: '抖音',
  WECHAT_CHANNELS: '微信视频号',
  KUAISHOU: '快手',
  BILIBILI: '哔哩哔哩',
};
const observations = {
  IDLE: '尚未采集',
  STARTING: '云端连接中',
  LIVE: '云端推送中',
  PARTIAL: '部分平台异常',
  STOPPING: '正在确认停流',
  INTERRUPTED: '采集已中断',
  ENDED: '系统推送已停止',
  UNKNOWN: '云端状态待核对',
};
const targetStates = {
  UNCONFIGURED: '未配置',
  PENDING_AUTH: '待授权',
  READY: '已就绪',
  STARTING: '正在连接',
  CONNECTED: '已连接',
  PENDING_VERIFY: '待人工核验',
  VERIFIED_LIVE: '已核验直播中',
  FAILED: '推送失败',
  STOPPING: '正在停止',
  STOPPED: '已停止',
  UNKNOWN: '状态未知',
};

function verified(channel) {
  return !channel.revoked && Date.parse(channel.verifiedUntil) > Date.now();
}

function channelRow(channel) {
  const valid = verified(channel);
  return {
    ...channel,
    platformText: labels[channel.platform] || channel.platform,
    disabled: !valid,
    statusText: channel.revoked
      ? '授权已撤销'
      : valid
        ? '已核验'
        : Number.isFinite(Date.parse(channel.verifiedUntil))
          ? '授权已过期'
          : '待服务端核对',
  };
}

function targetView(target, running) {
  const verified =
    running &&
    target.state === 'CONNECTED' &&
    !!target.publicAccountName &&
    target.platformState === 'MANUALLY_VERIFIED';
  let viewState = 'UNKNOWN';
  if (target.state === 'IDLE') viewState = 'READY';
  else if (target.state === 'STARTING') viewState = 'STARTING';
  else if (target.state === 'CONNECTED') viewState = verified ? 'VERIFIED_LIVE' : 'PENDING_VERIFY';
  else if (target.state === 'FAILED') viewState = 'FAILED';
  else if (target.state === 'STOPPING') viewState = 'STOPPING';
  else if (target.state === 'STOPPED') viewState = 'STOPPED';
  else if (target.state === 'UNKNOWN') viewState = 'UNKNOWN';
  return {
    ...target,
    platformText: labels[target.platform] || target.platform,
    verified,
    viewState,
    viewStateText: targetStates[viewState],
    verifiedText: verified ? '人工核验 ' + ui.timePart(target.verifiedAt) : '平台待核验',
    observationTime: ui.timePart(target.observedAt),
    canReconnect: target.state === 'STOPPED',
    canStop: !['STOPPED', 'STOPPING'].includes(target.state),
  };
}

function sessionRow(value) {
  const current = stream.session(value);
  const running = current.desired === 'RUNNING';
  return {
    ...current,
    duration: current.maximumSeconds / 60 + ' 分钟',
    budgetText: ui.money(current.budgetFen),
    startText: ui.timePart(current.startedAt),
    statusText: observations[current.observed] || '状态待核对',
    connected: current.targets.filter((t) => t.state === 'CONNECTED').length,
    verifiedCount: current.targets.filter(
      (t) =>
        running &&
        t.state === 'CONNECTED' &&
        t.publicAccountName &&
        t.platformState === 'MANUALLY_VERIFIED',
    ).length,
    failedCount: current.targets.filter((t) => ['FAILED', 'STOPPED', 'UNKNOWN'].includes(t.state))
      .length,
    targets: current.targets.map((t) => targetView(t, running)),
  };
}

function parseBudget(raw) {
  const match = /^(\d{1,5})(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  const fen = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  return fen > 0 && fen <= 1000000 ? fen : null;
}

function elapsed(startedAt) {
  const value = Date.parse(startedAt);
  if (!Number.isFinite(value)) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - value) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function phaseOf(session, checkOpen) {
  if (checkOpen) return 'check';
  if (!session || session.observed === 'ENDED') return 'apply';
  if (session.desired === 'RUNNING') return 'monitor';
  return 'prepare';
}

function scoreView(workbench, receivedAt, now = Date.now()) {
  const empty = {
    ready: false,
    overlay: false,
    label: '比分待同步',
    homeName: '',
    awayName: '',
    homeScore: '',
    awayScore: '',
    periodLabel: '',
    clockLabel: '',
  };
  if (!workbench || !workbench.snapshot) return empty;
  try {
    const board = scoring.board(workbench.snapshot, receivedAt, now);
    if (!board) return empty;
    return {
      ready: true,
      overlay: true,
      label: '记分台同步',
      homeName: board.home.name || '',
      awayName: board.away.name || '',
      homeScore: String(board.home.score),
      awayScore: String(board.away.score),
      periodLabel: board.periodLabel || '节次待确认',
      clockLabel: board.clockLabel || '',
    };
  } catch {
    return empty;
  }
}

function checkRows({ capabilities, channels, cameraReady, cameraAuth, micAuth, score }) {
  const list = channels || [];
  const usable = list.filter((c) => !c.disabled && verified(c));
  const wechat = usable.filter((c) => c.platform === 'WECHAT_CHANNELS');
  const douyin = usable.filter((c) => c.platform === 'DOUYIN');
  const rows = [
    {
      key: 'client',
      group: 'phone',
      title: '本机采集接口',
      ok: !!cameraReady,
      text: cameraReady ? '支持' : '当前微信不支持实时采集',
    },
    {
      key: 'pusher',
      group: 'phone',
      title: '小程序推流权限',
      ok: false,
      text: '待核对',
    },
    {
      key: 'devices',
      group: 'phone',
      title: '摄像头及麦克风权限',
      ok: cameraAuth === true && micAuth === true,
      text:
        cameraAuth === true && micAuth === true
          ? '已授权'
          : cameraAuth === false || micAuth === false
            ? '未授权'
            : '待检查',
    },
    {
      key: 'cloud',
      group: 'phone',
      title: '云端推流服务',
      ok: !!(capabilities && capabilities.providerReady),
      text: capabilities && capabilities.providerReady ? '已就绪' : '未就绪',
    },
    {
      key: 'score',
      group: 'phone',
      title: '记分台',
      ok: !!(score && score.ready),
      text: score && score.ready ? '已同步' : score && score.label ? score.label : '待同步',
    },
    {
      key: 'wechat',
      group: 'platform',
      title: '微信视频号账号',
      ok: wechat.length > 0,
      text: wechat.length
        ? '已核验'
        : list.some((c) => c.platform === 'WECHAT_CHANNELS')
          ? '待核对'
          : '未配置',
    },
    {
      key: 'douyin',
      group: 'platform',
      title: '抖音账号',
      ok: douyin.length > 0,
      text: douyin.length
        ? '已核验'
        : list.some((c) => c.platform === 'DOUYIN')
          ? '待核对'
          : '未配置',
    },
    {
      key: 'simulcast',
      group: 'platform',
      title: '双平台同播许可',
      ok: false,
      text: wechat.length && douyin.length ? '待核对' : '账号未齐',
    },
    {
      key: 'expiry',
      group: 'platform',
      title: '推流参数有效期',
      ok: usable.length > 0 && usable.every((c) => c.verifiedUntil),
      text: usable.length ? '以服务端核验时间为准' : '暂无有效参数',
    },
    {
      key: 'protocol',
      group: 'platform',
      title: '推流协议兼容性',
      ok: false,
      text: '待核对 RTMPS 入口',
    },
  ];
  return {
    rows,
    readyCount: rows.filter((r) => r.ok).length,
    total: rows.length,
    wechatReady: wechat.length > 0,
    douyinReady: douyin.length > 0,
    wechatIds: wechat.map((c) => c.id),
    platformReady: (wechat.length > 0 ? 1 : 0) + (douyin.length > 0 ? 1 : 0),
    platformTotal: 2,
  };
}

function startBlockers({ session, capabilities, cameraReady, pending, selected, channels }) {
  const reasons = [];
  if (pending) reasons.push('原操作结果待核对，不能重复开播。');
  if (!capabilities) reasons.push('直播资料尚未读取。');
  else {
    if (!capabilities.canExecute) reasons.push('当前身份无权开播。');
    if (!capabilities.providerReady) reasons.push('云端直播服务尚未就绪。');
  }
  if (!cameraReady) reasons.push('当前微信不支持实时采集。');
  if (!session) {
    if (!selected.length) reasons.push('请先选择可用平台并提交申请。');
    if (channels && selected.some((id) => !channels.some((c) => c.id === id && !c.disabled)))
      reasons.push('所选平台授权已变化。');
  } else {
    if (!session.approved) reasons.push('本场直播尚未获得独立批准。');
    if (session.approvedByMe) reasons.push('批准人不能同时开播，须由另一名有权人员操作。');
    if (['STOPPING', 'UNKNOWN'].includes(session.observed))
      reasons.push('停流结果尚未确认，不能重新开播。');
  }
  return reasons;
}

module.exports = {
  channelRow,
  sessionRow,
  parseBudget,
  elapsed,
  phaseOf,
  scoreView,
  checkRows,
  startBlockers,
  targetStates,
  labels,
};
