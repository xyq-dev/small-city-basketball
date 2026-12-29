import type { LiveSessionData, StreamingWorkspace } from '@small-city-basketball/contracts';

import { sameRelayProtocol } from '../api/channelProfile';

export type Review = 'check' | 'end' | 'wechat';
export type BroadcastPanel = Review | 'start' | 'status' | 'stop' | 'summary' | null;
export type RequestRecord = {
  action: 'start' | 'stop';
  sessionId: string;
  matchId: string;
  sourceEpoch: number;
  requestId: string;
  at: number;
  result?: LiveSessionData;
  expectedVersion?: number;
  before?: LiveSessionData['desired'];
  missing?: boolean;
  uncertain?: boolean;
};

export function sameSource(request: RequestRecord, s?: LiveSessionData | null) {
  return (
    !!s &&
    s.id === request.sessionId &&
    s.matchId === request.matchId &&
    s.sourceEpoch === request.sourceEpoch
  );
}

export function replaced(req: RequestRecord | null, s: LiveSessionData | null) {
  return (
    !!req &&
    !!s &&
    (s.matchId !== req.matchId || s.id !== req.sessionId || s.sourceEpoch > req.sourceEpoch)
  );
}
export function observedRequest(
  request: RequestRecord | null,
  workspace: StreamingWorkspace | null,
) {
  if (
    !request ||
    replaced(request, workspace?.sessions.find((s) => s.observed !== 'ENDED') ?? null)
  )
    return;
  const current = workspace?.sessions.find((s) => sameSource(request, s));
  const reply = request.result;
  if (!current) return reply;
  if (reply && (reply.observed === 'ENDED' || reply.version > current.version)) return reply;
  return current;
}

// Only after an explicit receipt lookup plus a fresh, unchanged workspace read.
export function canReviewAgain(req: RequestRecord | null, s: LiveSessionData | null) {
  return !!(
    req?.uncertain &&
    req.missing &&
    !req.result &&
    s &&
    s.id === req.sessionId &&
    s.matchId === req.matchId &&
    s.version === req.expectedVersion &&
    s.desired === req.before &&
    s.sourceEpoch + (req.action === 'start' ? 1 : 0) === req.sourceEpoch
  );
}
export function stopped(s?: LiveSessionData | null) {
  return s?.desired === 'STOPPED' && s.observed === 'ENDED';
}
export function mayStart(s: LiveSessionData) {
  return (
    ((s.desired === 'DRAFT' && s.observed === 'IDLE') ||
      (s.desired === 'PAUSED' && s.observed === 'INTERRUPTED')) &&
    s.targets.every((t) => t.state === 'IDLE' || t.state === 'STOPPED')
  );
}
export function elapsed(start?: string | null, now = Date.now()) {
  const at = Date.parse(start ?? '');
  if (!Number.isFinite(at)) return '--:--:--';
  const sec = Math.max(0, Math.floor((now - at) / 1000));
  return [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

type Conditions = {
  workspace: StreamingWorkspace | null;
  session: LiveSessionData | null;
  ready: boolean;
  sound: boolean;
  synced: boolean;
  previewAd: boolean;
  captured: boolean;
  wechatOnly: boolean;
};
export function preflight({
  workspace,
  session: s,
  ready,
  sound,
  synced,
  previewAd,
  captured,
  wechatOnly,
}: Conditions) {
  const cap = workspace?.capabilities;
  const target = s?.targets[0];
  const channel = workspace?.channels.find(
    (c) =>
      c.id === target?.channelId &&
      sameRelayProtocol(c.protocol, target?.protocol) &&
      c.platform === 'WECHAT_CHANNELS' &&
      c.matchId === workspace.match.id &&
      !c.revoked &&
      Date.parse(c.verifiedUntil) > Date.now(),
  );
  const access = !!cap?.canExecute;
  const permission = !workspace
    ? '未能读取本场权限，请重新检查'
    : !access
      ? '请联系赛事管理员授予直播权限'
      : s?.approvedByMe
        ? '审批人不能启动自己批准的任务'
        : '';
  const signal = !ready
    ? '请接入有信号的节目源并等待导播就绪'
    : !sound
      ? '请接入并开启至少一个有效音源'
      : previewAd
        ? '请先撤下预演广告或退出回放'
        : '';
  const issue =
    !cap?.providerReady || cap.blockers.length
      ? cap?.blockers[0] || '云推流服务未就绪'
      : !s
        ? '请配置本场渠道并提交推流申请'
        : s.matchId !== workspace?.match.id ||
            s.targets.length !== 1 ||
            target?.platform !== 'WECHAT_CHANNELS'
          ? '存在其他任务，请先到管理渠道核实'
          : !channel
            ? '本场渠道无效或已过期，请核实密钥'
            : !mayStart(s)
              ? '原任务未停妥，请先查询状态'
              : !s.approved
                ? '请另一位管理员核对授权与预算并审批'
                : !(s.budgetFen > 0 && s.maximumSeconds > 0)
                  ? '本场费用或时长上限无效'
                  : '';
  return [
    { label: '场次与权限', error: permission, ok: '已授权' },
    { label: '节目与声音', error: signal, ok: '正常' },
    { label: '记分台', error: synced ? '' : '等待本场比分和比赛时钟同步', ok: '已同步' },
    {
      label: '抖音直播伴侣',
      error: captured || wechatOnly ? '' : '请采集独立节目窗口并核对声音',
      ok: wechatOnly ? '不启用' : '已就绪',
    },
    { label: '微信视频号', error: issue, ok: '已批准' },
  ];
}
export function activeAudio(stream: MediaStream | undefined, gain: number) {
  return (
    gain > 0 &&
    !!stream?.getAudioTracks().some((t) => t.enabled && !t.muted && t.readyState === 'live')
  );
}
