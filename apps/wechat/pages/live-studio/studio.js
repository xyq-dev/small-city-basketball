// Keep display data independent of the stored commands and private source lease.
const stream = require('../../utils/streaming');
const ui = require('../../utils/ui');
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

function channelRow(channel) {
  const expired =
    channel.verifiedUntil != null && !(Date.parse(channel.verifiedUntil) > Date.now());
  return {
    ...channel,
    platformText: labels[channel.platform] || channel.platform,
    disabled: !!channel.revoked || expired,
    statusText: channel.revoked
      ? '授权已撤销'
      : expired
        ? '授权已过期'
        : channel.verifiedUntil
          ? '已核验'
          : '待服务端核对',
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
    targets: current.targets.map((t) => {
      const verified =
        running &&
        t.state === 'CONNECTED' &&
        !!t.publicAccountName &&
        t.platformState === 'MANUALLY_VERIFIED';
      return {
        ...t,
        platformText: labels[t.platform] || t.platform,
        verified,
        verifiedText: verified ? '人工核验 ' + ui.timePart(t.verifiedAt) : '平台待核验',
        observationTime: ui.timePart(t.observedAt),
      };
    }),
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

module.exports = { channelRow, sessionRow, parseBudget, elapsed };
