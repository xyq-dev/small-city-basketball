import { useEffect, useState, useRef } from 'react';
import type {
  LiveSessionData,
  StreamingWorkspace,
  StreamingCommand,
  StreamingCommandResult,
} from '@small-city-basketball/contracts';
import { replaced, mayStart, sameSource, type RequestRecord, type Review } from './broadcast';
import { ApiError, type ApiClient } from '../api/client';
import { prepareProgram, uploadProgram } from './program-upload';
import { relayLabel, sameRelayProtocol, relayWarning } from '../api/channelProfile';
import './program.css';

type Options = {
  api: ApiClient;
  orgId: string;
  matchId: string;
  getStream: () => MediaStream;
  ready: boolean;
  monitoring?: boolean;
  review: (action: Review) => void;
};
type Run = { id: string; epoch: number; close: () => void };
const post = (data: unknown) => ({
  method: 'POST',
  body: JSON.stringify(data),
  signal: AbortSignal.timeout(12_000),
});
const message = (e: unknown) => (e instanceof Error ? e.message : '操作未确认，请刷新并核对状态。');
const current = (w: StreamingWorkspace | null) =>
  w?.sessions.find((s) => s.observed !== 'ENDED') ?? null;
const price = (fen: number) => (fen / 100).toFixed(2);
const statusLabels = {
  STARTING: '连接中',
  CONNECTED: '已连接',
  STOPPING: '停止中',
  STOPPED: '已停',
  UNKNOWN: '待核对',
  FAILED: '异常',
  IDLE: '未启动',
};

export function useProgram({ api, orgId, matchId, getStream, ready, monitoring, review }: Options) {
  const base = '/v1/orgs/' + encodeURIComponent(orgId) + '/matches/' + encodeURIComponent(matchId);
  const [workspace, setWorkspace] = useState<StreamingWorkspace | null>(null);
  const [request, track] = useState<RequestRecord | null>(null);
  const [opened, setOpened] = useState(false);
  const [active, setActive] = useState(false);
  const [sentKbps, setRate] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [duration, setDuration] = useState('120');
  const [budget, setBudget] = useState('');
  const [reason, setReason] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const run = useRef<Run | null>(null);
  const pending = useRef(false);
  const fetchId = useRef(0);
  const scope = useRef(0);
  const popup = useRef<HTMLDialogElement>(null);
  const session = current(workspace);
  const control = workspace?.capabilities;
  const live =
    active &&
    !!session &&
    session.leaseOwned &&
    session.desired === 'RUNNING' &&
    (session.observed === 'LIVE' || session.observed === 'PARTIAL') &&
    session.targets.some((t) => t.state === 'CONNECTED');
  function shut() {
    run.current?.close();
    run.current = null;
    setActive(false);
    setRate(0);
  }
  function fail(detail: string) {
    shut();
    setError(detail);
  }
  function receive(w: StreamingWorkspace) {
    if (w.match.id !== matchId || w.sessions.some((s) => s.matchId !== matchId))
      throw Error('比赛与当前节目不匹配');
    const s = current(w),
      running = run.current;
    if (
      running &&
      (s?.id !== running.id ||
        s.sourceEpoch !== running.epoch ||
        !s.leaseOwned ||
        s.desired !== 'RUNNING' ||
        !w.capabilities.canExecute ||
        !w.capabilities.providerReady)
    ) {
      if (s?.id === running.id && s.desired === 'STOPPED') shut();
      else fail('本场授权或节目源已变更，已停止本机上传。');
    }
    setWorkspace(w);
  }
  useEffect(() => {
    if (replaced(request, session)) {
      track(null);
      setError('本场任务或节目源已切换，旧操作失效，请重新核对。');
    }
  }, [request, session]);
  async function reload() {
    const id = ++fetchId.current;
    try {
      const result = await api.request<StreamingWorkspace>(base + '/streaming', {
        signal: AbortSignal.timeout(7000),
      });
      if (fetchId.current === id) receive(result.data);
    } catch (e) {
      if (fetchId.current === id) {
        // A transient status read is not a stop instruction. Upload has its own
        // authenticated heartbeat and timeout; still fail closed on lost access.
        if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) setError(message(e));
        else fail(message(e));
        setWorkspace(null);
      }
    }
  }
  useEffect(() => {
    setWorkspace(null);
    track(null);
    setActive(false);
    setRate(0);
    setError('');
    setOpened(false);
    setBusy(false);
    setChosen([]);
    setBudget('');
    setReason('');
    pending.current = false;
    return () => {
      scope.current++;
      fetchId.current++;
      run.current?.close();
      run.current = null;
    };
  }, [base, api]);
  useEffect(() => {
    let disposed = false;
    let timer: number;
    async function poll() {
      if (!pending.current) await reload();
      if (!disposed) timer = window.setTimeout(poll, active || opened || monitoring ? 3000 : 12000);
    }
    void poll();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [base, api, active, opened, monitoring]);
  useEffect(() => {
    if (opened && !popup.current?.open) popup.current?.showModal();
  }, [opened]);
  useEffect(() => {
    if (!ready && active) fail('节目输出已不可用，上传已停止。');
  }, [ready, active]);

  async function act(fn: (valid: () => boolean) => Promise<void>) {
    if (pending.current) return;
    const epoch = scope.current;
    const valid = () => epoch === scope.current;
    fetchId.current++;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await fn(valid);
    } catch (e) {
      if (valid()) setError(message(e));
    } finally {
      if (valid()) {
        await reload();
        if (valid()) {
          pending.current = false;
          setBusy(false);
        }
      }
    }
  }
  async function command(cmd: Omit<StreamingCommand, 'clientRequestId'>) {
    await act(async (valid) => {
      const result = await api.request<StreamingCommandResult>(
        base + '/streaming/commands',
        post({
          clientRequestId: crypto.randomUUID(),
          ...(session ? { sessionId: session.id, expectedVersion: session.version } : {}),
          ...cmd,
        }),
      );
      if (valid() && result.data.session.desired === 'STOPPED') setOpened(false);
    });
  }
  // The server keeps command receipts. A lost response must never trigger a second POST.
  async function send(action: 'start' | 'stop', s: LiveSessionData, valid: () => boolean) {
    const entry: RequestRecord = {
      action,
      sessionId: s.id,
      matchId,
      sourceEpoch: s.sourceEpoch + (action === 'start' ? 1 : 0),
      requestId: crypto.randomUUID(),
      expectedVersion: s.version,
      before: s.desired,
      at: Date.now(),
    };
    track(entry);
    try {
      const { data } = await api.request<StreamingCommandResult & { grant?: string }>(
        base + (action === 'start' ? '/program/start' : '/streaming/commands'),
        post({
          sessionId: s.id,
          expectedVersion: s.version,
          clientRequestId: entry.requestId,
          ...(action === 'stop' ? { type: 'STOP', reason: '导播确认结束本场云推流' } : {}),
        }),
      );
      if (!valid()) return;
      if (
        !sameSource(entry, data.session) ||
        data.session.desired !== (action === 'start' ? 'RUNNING' : 'STOPPED')
      )
        throw Error('任务或节目源已变更，请核对原任务。');
      track({ ...entry, result: data.session });
      return data;
    } catch (e) {
      if (valid()) {
        const rejected = e instanceof ApiError && [400, 401, 403, 404, 409, 422].includes(e.status);
        track(rejected ? null : { ...entry, uncertain: true });
      }
      throw e;
    }
  }
  async function queryReceipt() {
    if (!request) return refresh();
    await act(async (valid) => {
      let data: StreamingCommandResult;
      try {
        ({ data } = await api.request<StreamingCommandResult>(
          base + '/streaming/receipts/' + encodeURIComponent(request.requestId),
          { signal: AbortSignal.timeout(7000) },
        ));
      } catch (e) {
        if (valid() && request.uncertain && e instanceof ApiError && e.status === 404) {
          track({ ...request, missing: true });
          throw Error('未查到原请求回执，请核实本场任务。');
        }
        throw e;
      }
      if (!valid()) return;
      if (!sameSource(request, data.session)) throw Error('原任务或节目源已变更，请核对本场渠道。');
      if (request.action === 'stop' && data.session.desired !== 'STOPPED')
        throw Error('未确认停流，请核实原任务。');
      track({ ...request, uncertain: false, result: data.session });
    });
  }
  const refresh = () => act(async () => {});
  function reviewAction(action: Review) {
    setOpened(false);
    review(action);
  }
  async function begin(checked = false) {
    if (
      request?.action === 'stop' ||
      (request?.uncertain &&
        session?.id === request.sessionId &&
        session.sourceEpoch < request.sourceEpoch)
    )
      return;
    if (
      !checked &&
      session?.targets.length === 1 &&
      session.targets[0].platform === 'WECHAT_CHANNELS' &&
      workspace?.channels.some(
        (c) => c.id === session.targets[0].channelId && c.matchId === matchId,
      )
    ) {
      reviewAction('wechat');
      return;
    }
    if (
      active ||
      !ready ||
      !session ||
      !control?.providerReady ||
      !control.canExecute ||
      !mayStart(session) ||
      control.blockers.length > 0 ||
      !session.approved ||
      session.approvedByMe ||
      (!checked &&
        !window.confirm(
          '确认把当前节目画面、混音和广告推送至所选平台？将按本场时长和预算预留费用。',
        ))
    )
      return;
    await act(async (valid) => {
      track(null);
      const recorder = prepareProgram(getStream());
      let handedOff = false;
      try {
        const data = await send('start', session, valid);
        if (!data) return;
        if (
          data.session?.id !== session.id ||
          data.session.desired !== 'RUNNING' ||
          !data.session.leaseOwned ||
          !data.grant
        )
          throw Error('未取得有效节目源，请核对状态。');
        const close = uploadProgram(recorder, base + '/program', data.grant, setRate, fail);
        run.current = { id: session.id, epoch: data.session.sourceEpoch, close };
        handedOff = true;
        setActive(true);
        setOpened(false);
      } finally {
        if (!handedOff) recorder.stream.getTracks().forEach((t) => t.stop());
      }
    });
  }
  async function stop(checked = false) {
    if (request?.action === 'stop') return;
    if (
      !session ||
      pending.current ||
      session.desired === 'STOPPED' ||
      (!session.leaseOwned && !control?.canManage)
    )
      return;
    if (session.desired === 'DRAFT') {
      if (!checked && window.confirm('确认取消本次云推流申请？独立节目窗口保持打开。'))
        await command({ type: 'STOP', reason: '管理员取消推流申请' });
      return;
    }
    if (!checked) {
      reviewAction('end');
      return;
    }
    await act(async (valid) => {
      const data = await send('stop', session, valid);
      if (data) shut();
    });
  }
  const channels =
    workspace?.channels.filter(
      (c) => !c.revoked && c.protocol !== null && Date.parse(c.verifiedUntil) > Date.now(),
    ) ?? [];
  const fen = Math.round(Number(budget) * 100);
  const canCreate =
    chosen.length > 0 &&
    chosen.length <= 3 &&
    chosen.every((id) => channels.some((c) => c.id === id)) &&
    Number(duration) >= 1 &&
    Number(duration) <= 240 &&
    Number.isInteger(Number(duration)) &&
    /^\d{1,5}(\.\d{1,2})?$/.test(budget) &&
    fen > 0 &&
    fen <= 1000000;
  const targetsVerified = session?.targets.every((t) =>
    channels.some((c) => c.id === t.channelId && sameRelayProtocol(c.protocol, t.protocol)),
  );
  const ownMatchRequest =
    !!session?.createdByMe &&
    session.targets.some((t) =>
      workspace?.channels.some((c) => c.id === t.channelId && c.matchId === matchId),
    );
  const dialog = opened ? (
    <dialog
      className="scb-program"
      ref={popup}
      aria-label="推流设置"
      onClose={() => setOpened(false)}
    >
      <div className="scb-program-row">
        <h2>推流设置</h2>
        <button onClick={() => setOpened(false)}>关闭</button>
      </div>
      {workspace && (
        <p>
          {workspace.match.eventName} · {workspace.match.homeTeamName} vs{' '}
          {workspace.match.awayTeamName}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!workspace && !error && <p>正在核对本场权限与渠道…</p>}
      {control?.blockers.map((b) => (
        <p role="alert" key={b}>
          {b}
        </p>
      ))}
      {workspace && !session && (
        <>
          <h3>推流目标</h3>
          {!channels.length && <p>本机构暂无可用渠道。请管理员先配置并核验直播账号。</p>}
          {channels.map((c) => (
            <label key={c.id}>
              <input
                type="checkbox"
                checked={chosen.includes(c.id)}
                disabled={busy || (!chosen.includes(c.id) && chosen.length >= 3)}
                onChange={(e) =>
                  setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))
                }
              />
              {relayLabel(c.protocol)} · {c.label} · {c.platform}
            </label>
          ))}
          <div className="scb-program-row">
            <label>
              时长上限（分钟）
              <input
                type="number"
                min="1"
                max="240"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </label>
            <label>
              预算上限（元）
              <input
                type="number"
                min="0.01"
                max="10000"
                step="0.01"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="请填写"
              />
            </label>
          </div>
          {channels.some((c) => chosen.includes(c.id) && c.protocol === 'rtmp') && (
            <p role="alert">{relayWarning}</p>
          )}
          <p>创建后由赛事管理员批准，另一名授权人员开播。本场不启用云端录像。</p>
          <button
            className="primary"
            disabled={!canCreate || busy || !control?.canExecute}
            onClick={() =>
              void command({
                type: 'CREATE',
                channelIds: chosen,
                maximumSeconds: Number(duration) * 60,
                budgetFen: fen,
                record: false,
              })
            }
          >
            创建本场直播
          </button>
        </>
      )}
      {session && (
        <>
          <h3>
            本场渠道 · {session.maximumSeconds / 60} 分钟 · 预算 ¥{price(session.budgetFen)}
          </h3>
          {!targetsVerified && session.desired !== 'STOPPED' && (
            <p role="alert">请重新核验渠道协议及有效期。仍可停止原任务。</p>
          )}
          {session.targets.map((t) => (
            <div className="scb-program-row" key={t.channelId}>
              <span>
                {relayLabel(t.protocol)} · {t.label} · {statusLabels[t.state]} ·{' '}
                {t.platformState === 'MANUALLY_VERIFIED' ? '已核验' : '未核验'}
              </span>
              {session.desired === 'RUNNING' && (control?.canManage || session.leaseOwned) && (
                <>
                  {t.state === 'CONNECTED' && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const verified = t.platformState === 'MANUALLY_VERIFIED';
                        if (
                          window.confirm(
                            verified
                              ? '撤下该平台的公开入口？'
                              : '已在观众端核对本场直播画面和账号？确认后将按渠道规则显示公开入口。',
                          )
                        )
                          void command({
                            type: verified ? 'HIDE_TARGET' : 'VERIFY_TARGET',
                            channelId: t.channelId,
                          });
                      }}
                    >
                      {t.platformState === 'MANUALLY_VERIFIED' ? '撤下入口' : '核验画面'}
                    </button>
                  )}
                  {t.state === 'STOPPED' && (
                    <button
                      disabled={
                        busy ||
                        !channels.some(
                          (c) => c.id === t.channelId && sameRelayProtocol(c.protocol, t.protocol),
                        )
                      }
                      onClick={() => {
                        if (window.confirm('确认在剩余预算内重新连接该目标？'))
                          void command({ type: 'RECONNECT_TARGET', channelId: t.channelId });
                      }}
                    >
                      重连
                    </button>
                  )}
                  {['CONNECTED', 'UNKNOWN', 'FAILED', 'STARTING'].includes(t.state) && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('只停止这一路目标？'))
                          void command({ type: 'STOP_TARGET', channelId: t.channelId });
                      }}
                    >
                      单路停止
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
          {session.desired === 'STOPPED' ? (
            <p>已请求停止，正在等待云端确认。</p>
          ) : (
            <>
              {session.desired === 'RUNNING' ? (
                <p>
                  {active ? '本机正在上传合成节目。' : '会话正在运行，本机未上传。'}{' '}
                  连接状态需与平台实际观看画面分别核对。
                </p>
              ) : !session.approved ? (
                <>
                  <p>尚未批准。请赛事管理员核对渠道、拍摄权与费用上限。</p>
                  {ownMatchRequest && <p>本场视频号推流必须由另一位管理员审批。</p>}
                  {control?.canManage && !ownMatchRequest && (
                    <>
                      <label>
                        审批依据
                        <input
                          type="text"
                          maxLength={500}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          placeholder="至少四个字"
                        />
                      </label>
                      <button
                        disabled={busy || !targetsVerified || reason.trim().length < 4}
                        onClick={() => void command({ type: 'APPROVE', reason })}
                      >
                        批准直播
                      </button>
                    </>
                  )}
                </>
              ) : session.approvedByMe ? (
                <p>已批准，请另一名有权限的直播人员开播。</p>
              ) : (
                <>
                  {!ready && <p>请确认主机位画面及节目输出就绪。</p>}
                  <button
                    className="primary"
                    disabled={
                      busy ||
                      !targetsVerified ||
                      !ready ||
                      !control?.providerReady ||
                      !control.canExecute
                    }
                    onClick={() => void begin()}
                  >
                    开始推流
                  </button>
                </>
              )}
              {(session.leaseOwned || control?.canManage) && (
                <button className="danger" disabled={busy} onClick={() => void stop()}>
                  {session.desired === 'DRAFT' ? '取消推流申请' : '结束直播'}
                </button>
              )}
            </>
          )}
        </>
      )}
      <button disabled={busy} onClick={() => void act(async () => {})}>
        刷新状态
      </button>
    </dialog>
  ) : null;
  return {
    workspace,
    session,
    active,
    live,
    sentKbps,
    busy,
    error,
    dialog,
    command,
    begin,
    ready,
    refresh,
    request,
    queryReceipt,
    clearRequest: () => track(null),
    stop,
    open: () => setOpened(true),
  };
}
