import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CircleAlert,
  CircleCheck,
  CircleStop,
  Eye,
  ListChecks,
  LockKeyhole,
  Play,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Square,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { Program, Platforms } from './dual-platform';
import type { Studio } from './studio';
import { cameras } from './studio';
import { relayLabel, sameRelayProtocol } from '../api/channelProfile';
import { PlatformTitle } from './platform-preview';
import {
  canReviewAgain,
  elapsed,
  observedRequest,
  preflight,
  stopped,
  type BroadcastPanel,
} from './broadcast';
import './broadcast.css';

type Props = {
  program: Program;
  dual: Platforms;
  studio: Studio;
  sound: boolean;
  synced: boolean;
  panel: BroadcastPanel;
  show: (panel: BroadcastPanel) => void;
  settings: () => void;
  platforms: () => void;
};
type Tone = 'red' | 'green' | 'yellow' | 'blue';
type ModalProps = {
  title: string;
  description: string;
  icon: ReactNode;
  tone: Tone;
  children: ReactNode;
  footer: ReactNode;
  close?: () => void;
};
function Modal({ title, description, icon, tone, children, footer, close }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[data-safe]')?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog
      className="bc-dialog"
      ref={ref}
      aria-labelledby="bc-title"
      aria-describedby="bc-description"
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      onClickCapture={(e) => {
        // A double click may land on a different action after the dialog changes.
        if (e.detail > 1 && e.target instanceof Element && e.target.closest('button')) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && tone === 'red') e.preventDefault();
      }}
    >
      <header>
        <span className={'bc-icon ' + tone}>{icon}</span>
        <div>
          <h2 id="bc-title">{title}</h2>
          <p id="bc-description">{description}</p>
        </div>
        {close && (
          <button className="bc-x" type="button" aria-label="关闭" onClick={close}>
            <X />
          </button>
        )}
      </header>
      <section>{children}</section>
      <footer>{footer}</footer>
    </dialog>,
    document.body,
  );
}
function Note({ children, tone = 'yellow' }: { children: ReactNode; tone?: Tone }) {
  return (
    <div className={'bc-note ' + tone} role={tone === 'red' ? 'alert' : 'status'}>
      <CircleAlert />
      {children}
    </div>
  );
}
function Preflight({
  program: p,
  dual: d,
  studio,
  sound,
  synced,
  panel,
  show,
  settings,
  platforms,
}: Props) {
  const [initial, setInitial] = useState(true);
  const [wxOnly] = useState(() => panel === 'wechat' && !d.output.active);
  useEffect(() => {
    let done = false;
    void p.refresh().finally(() => {
      if (!done) setInitial(false);
    });
    return () => {
      done = true;
    };
  }, []);
  const checking = initial || p.busy,
    session = p.session;
  const rows = preflight({
    workspace: p.workspace,
    session,
    ready: p.ready && studio.ready.includes(studio.program),
    sound,
    synced,
    previewAd: !!studio.replay || (!!studio.ads.slot && studio.ads.slot.liveAt === null),
    captured: d.authorized && d.output.active && d.captureChecked,
    wechatOnly: wxOnly,
  });
  const score = studio.ads.score?.value;
  const ok = [
    p.workspace?.match.homeTeamName +
      ' vs ' +
      p.workspace?.match.awayTeamName +
      ' · 具备本场导播权限',
    '0' + studio.program + ' ' + cameras[studio.program] + ' · 已接入有效混音',
    '第 ' + score?.clock?.period + ' 节 · ' + score?.score?.home + ' – ' + score?.score?.away,
    wxOnly ? '仅启动视频号推流，不打开抖音窗口' : '节目窗口与声音已人工核对',
    '本场 ' + relayLabel(session?.targets[0]?.protocol) + ' 渠道 · 已获独立审批',
  ];
  const failed = rows.filter((r) => r.error).length;
  const ready = !checking && !failed && !!session && !p.active;
  const back = () => show(null);
  const setup = () => {
    back();
    if (rows[1].error) {
      if (!studio.ads.slot && !studio.replay) settings();
      return;
    }
    if (rows[3].error || rows[4].error) platforms();
  };
  const detail = checking
    ? '正在检查本场权限、节目和两路输出'
    : 5 -
      failed +
      ' / 5 项通过   ·   ' +
      (failed ? '请先处理未通过的检查项' : '请确认本场授权额度');
  return (
    <Modal
      title="开播前检查"
      description={detail}
      icon={ready ? <ShieldCheck /> : <ListChecks />}
      tone={checking ? 'blue' : ready ? 'green' : 'yellow'}
      close={back}
      footer={
        <>
          <span>{ready ? (wxOnly ? '仅视频号' : '仅启动节目输出') : '尚未启动推流'}</span>
          <button data-safe onClick={back}>
            返回导播台
          </button>
          {ready ? (
            <button
              className="positive"
              onClick={() => {
                show('start');
                void p.begin(true);
              }}
            >
              <Play />
              确认启动输出
            </button>
          ) : (
            <>
              <button disabled={checking} onClick={() => void p.refresh()}>
                <RefreshCw />
                重新检查
              </button>
              {!checking &&
                !!p.workspace?.capabilities.canExecute &&
                (rows[1].error || rows[3].error || rows[4].error) && (
                  <button className="positive" onClick={setup}>
                    处理未通过项
                  </button>
                )}
            </>
          )}
        </>
      }
    >
      <div className="bc-checks">
        {rows.map((r, i) => (
          <div key={r.label} className={checking ? 'blue' : r.error ? 'yellow' : 'green'}>
            {checking ? <RefreshCw /> : r.error ? <CircleAlert /> : <CircleCheck />}
            <b>{r.label}</b>
            <span>{checking ? '正在核对…' : r.error || ok[i]}</span>
            <strong>{checking ? '检查中' : r.error ? '待处理' : r.ok}</strong>
          </div>
        ))}
      </div>
      <Note tone={checking ? 'blue' : 'yellow'}>
        {checking
          ? '检查期间不会启动推流或在平台公开直播。'
          : ready
            ? '视频号上限 ¥' +
              (session.budgetFen / 100).toFixed(2) +
              ' / ' +
              session.maximumSeconds / 60 +
              ' 分钟。启动可能计费，仍需在官方端开播。'
            : p.error ||
              d.output.error ||
              (!synced
                ? '请确认现场记分台在线并已同步比赛时钟。'
                : '核对采集与声音后，由另一位管理员审批本场视频号任务。')}
      </Note>
    </Modal>
  );
}

function Status({ program: p, dual: d, show, platforms, canEnd }: Props & { canEnd: boolean }) {
  const back = () => show(null);
  const match = p.workspace?.match;
  const wxReady =
    p.live &&
    d.authorized &&
    !!p.session?.leaseOwned &&
    p.session.targets.length === 1 &&
    d.target?.state === 'CONNECTED' &&
    sameRelayProtocol(d.target.protocol, d.wechatChannel?.protocol);
  const dyReady = d.authorized && d.output.active && d.captureChecked;
  const both = d.count === 2;
  const fault = d.target?.state === 'FAILED' || d.target?.state === 'UNKNOWN' || !!d.output.error;
  return (
    <Modal
      title={both ? '直播状态' : fault ? '分路信号异常' : '核对平台开播状态'}
      description={
        both
          ? '两路均由导播人工核对 · 本场输出 ' + elapsed(p.session?.startedAt)
          : '分别在官方端点「开始直播」，再用观众端检查画面和声音'
      }
      icon={both ? <Radio /> : <Eye />}
      tone={both ? 'green' : 'yellow'}
      close={back}
      footer={
        <>
          <span>{both ? '直播中 · 两路已核对' : (match?.eventName ?? '暂时无法读取本场')}</span>
          {canEnd && (
            <button className="warn" onClick={() => show('end')}>
              <Square />
              结束直播
            </button>
          )}
          <button disabled={p.busy} onClick={() => void p.refresh()}>
            查询状态
          </button>
          <button data-safe className={both ? 'positive' : ''} onClick={back}>
            {both ? '回到直播' : '返回导播台'}
          </button>
        </>
      }
    >
      {(['dy', 'wx'] as const).map((lane) => {
        const dy = lane === 'dy',
          confirmed = dy ? d.dy : d.wx,
          ready = dy ? dyReady : wxReady;
        const label = dy ? '抖音直播伴侣' : '微信视频号';
        const msg = ready
          ? dy
            ? '独立节目窗口已采集'
            : relayLabel(d.target?.protocol) + ' 已连接'
          : dy
            ? '请先打开并核对独立节目窗口'
            : d.target?.state === 'FAILED'
              ? '视频号已断流，请排查原任务'
              : p.active
                ? '尚未确认连接，请核对收流状态'
                : '本机未向视频号上传节目';
        return (
          <div key={lane} className={'bc-lane dp-' + lane + (confirmed ? ' checked' : '')}>
            <div>
              <PlatformTitle lane={lane}>{label}</PlatformTitle>
              <strong>
                {msg}
                {confirmed ? ' · 人工确认开播' : ready ? ' · 待人工确认' : ''}
              </strong>
              <p>
                {confirmed
                  ? '已从观众端确认画面和声音正常。'
                  : dy
                    ? '在直播伴侣开播后，用手机查看直播间。'
                    : '在视频号助手开播后，用微信查看直播间。'}
              </p>
            </div>
            <button
              disabled={p.busy}
              aria-label={label + (confirmed ? '撤销核对' : ready ? '我已核对' : '设置')}
              className={ready && !confirmed ? 'positive' : ''}
              onClick={() => {
                if (!ready) {
                  back();
                  platforms();
                  return;
                }
                if (dy) d.confirmDy(!confirmed);
                else d.confirmWx(!confirmed);
                if (!confirmed && d.count === 1) back();
              }}
            >
              {confirmed ? (
                '撤销核对'
              ) : ready ? (
                <>
                  <Check />
                  我已核对
                </>
              ) : (
                '处理渠道'
              )}
            </button>
          </div>
        );
      })}
      <div className="bc-progress">
        人工核对进度
        <progress max={2} value={d.count} />
        {d.count} / 2
      </div>
      <Note tone={both ? 'blue' : 'yellow'}>
        {p.error ||
          d.output.error ||
          (both
            ? '撤销只更正本机核对记录，不会停止平台直播或云推流。'
            : '连接不等于公开开播。请在对应直播间核实对外画面，勿提前勾选。')}
      </Note>
    </Modal>
  );
}

function End({
  platforms,
  program: p,
  dual: d,
  show,
  finish,
  canEnd,
}: Props & { finish: () => void; canEnd: boolean }) {
  const [dy, setDy] = useState(false),
    [wx, setWx] = useState(false);
  const touched = useRef(false);
  const s = p.session;
  const cancel = () => {
    if (touched.current) {
      d.confirmDy(false);
      d.confirmWx(false);
      if (d.local) platforms();
      else show('status');
    } else show(null);
  };
  const count = Number(dy) + Number(wx);
  const extra = s?.targets
    .filter((t) => !['WECHAT_CHANNELS', 'DOUYIN'].includes(t.platform))
    .map((t) => t.label)
    .join('、');
  const ready = count === 2 && canEnd && !p.busy;
  const match = p.workspace?.match;
  return (
    <Modal
      title="确认结束本场直播？"
      tone="red"
      icon={<CircleStop />}
      description={
        (match
          ? match.eventName + ' / ' + match.homeTeamName + ' vs ' + match.awayTeamName
          : '本机节目') + (s?.startedAt ? ' · 已输出 ' + elapsed(s.startedAt) : '')
      }
      close={cancel}
      footer={
        <>
          <span>已核对　{count} / 2</span>
          <button data-safe onClick={cancel}>
            {touched.current || d.count !== 2 ? '取消结束' : '取消，继续直播'}
          </button>
          <button
            className="danger"
            disabled={!ready}
            onClick={() => {
              if (ready) finish();
            }}
          >
            {ready ? <Square /> : <LockKeyhole />}确认结束直播
          </button>
        </>
      }
    >
      <div className="bc-impact red">
        <TriangleAlert />
        <div>
          <b>确认后将关闭独立节目窗口{s && s.desired !== 'DRAFT' ? '并停止本场所有云推流' : ''}</b>
          <p>
            {extra
              ? '请同时确认以下目标已关播：' + extra
              : '本场广告停止上屏，记分台继续工作。请先在官方端关播。'}
          </p>
        </div>
      </div>
      {(['dy', 'wx'] as const).map((lane) => {
        const dyRow = lane === 'dy',
          checked = dyRow ? dy : wx;
        const title = dyRow ? '抖音直播伴侣' : d.local ? 'Windows 微信直播' : '微信视频号助手';
        return (
          <label key={lane} className={'bc-lane dp-' + lane + (checked ? ' checked' : '')}>
            <div>
              <PlatformTitle lane={lane}>{title}</PlatformTitle>
              <p>{checked ? '已人工确认该平台未在直播。' : '请确认官方直播间已关闭或未开播。'}</p>
            </div>
            <input
              type="checkbox"
              checked={checked}
              aria-label={title + '已关闭或未开播'}
              onChange={(e) => {
                touched.current = true;
                (dyRow ? setDy : setWx)(e.target.checked);
              }}
            />
          </label>
        );
      })}
      <p>
        {!canEnd
          ? '任务已变化或当前无停流权限，请重新核对。'
          : ready
            ? '两路已核对。停止输出后，重新开播需再次检查。'
            : '勾选仅记录人工核对，未确认前不会停止输出。'}
      </p>
    </Modal>
  );
}

function Waiting({ program: p, dual: d, show, panel, canEnd }: Props & { canEnd: boolean }) {
  const stopping = panel === 'stop';
  const request = p.request?.action === panel ? p.request : null;
  const seen = request ? observedRequest(request, p.workspace) : p.session;
  const external = stopping && !request && seen?.desired === 'STOPPED';
  const [guarded, guard] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => guard(false), 400);
    return () => clearTimeout(timer);
  }, []);
  const justSent = !!request && guarded;
  const timeout = !!request && Date.now() - request.at > 15000;
  const unknown =
    !p.busy &&
    ((!request && !external) ||
      request?.uncertain ||
      timeout ||
      !!p.error ||
      (!stopping && (!p.active || d.target?.state === 'FAILED')));
  const rejected = !p.busy && !request && !external;
  const retry = !p.busy && canReviewAgain(request, p.session);
  const title = stopping
    ? unknown
      ? '尚未确认停止'
      : '正在结束直播'
    : unknown
      ? '暂时无法确认启动结果'
      : '正在启动节目输出';
  const accepted = stopping && seen?.desired === 'STOPPED';
  return (
    <Modal
      title={title}
      description={
        unknown ? '请查询原任务，避免重复启动或停止。' : '请保持导播台打开，等待服务端确认。'
      }
      icon={unknown ? <TriangleAlert /> : <RefreshCw />}
      tone={unknown ? 'yellow' : 'blue'}
      close={p.busy ? undefined : () => show(null)}
      footer={
        <>
          <span>{p.busy ? '请求处理中' : '以云端实际状态为准'}</span>
          {canEnd && !stopping && (
            <button className="warn" onClick={() => show('end')}>
              结束直播
            </button>
          )}
          {retry ? (
            <button
              onClick={() => {
                p.clearRequest();
                show(stopping ? 'end' : 'check');
              }}
            >
              返回重新确认
            </button>
          ) : (
            <button disabled={p.busy} onClick={() => show(null)}>
              返回导播台
            </button>
          )}
          <button
            className="positive"
            disabled={p.busy || justSent}
            onClick={() => void p.queryReceipt()}
          >
            <RefreshCw />
            {p.busy || justSent ? '等待回执' : '查询状态'}
          </button>
        </>
      }
    >
      <div className={'bc-impact ' + (unknown ? 'yellow' : 'blue')}>
        <Radio />
        <div>
          <b>
            {retry
              ? '未查到回执，原任务状态未变'
              : rejected
                ? '操作未完成，请按提示核对'
                : accepted
                  ? '停止请求已接受，等待云端停流'
                  : unknown
                    ? '尚未取得明确结果'
                    : stopping
                      ? '正在提交停止请求'
                      : '正在等待视频号首帧回执'}
          </b>
          <p>{p.error || '查询只读取原请求和本场任务，不会再次发起推流。'}</p>
        </div>
      </div>
      <div className="bc-info">
        <b>独立节目窗口</b>
        <span>{d.output.active ? '窗口已打开' : '窗口已关闭'}</span>
      </div>
      <div className="bc-info">
        <b>云端任务</b>
        <span>{accepted ? '停止中' : p.active ? '本机正在上传节目' : '请核对本场状态'}</span>
      </div>
      <Note>
        {stopping
          ? '未确认停流前仍可能产生费用。请以云端回执和实际账单为准。'
          : '推流可能产生费用。两个平台仍需在各自官方端开播。'}
      </Note>
    </Modal>
  );
}

type Summary = { duration: string; ads: number; cloud: boolean };
function SummaryDialog({ summary, done }: { summary: Summary; done: () => void }) {
  return (
    <Modal
      title="本场直播已结束"
      description={
        summary.cloud
          ? '官方端已人工核对 · 已收到云端停流回执'
          : '官方端已人工核对 · 本机节目窗口已关闭'
      }
      tone="green"
      icon={<CircleCheck />}
      footer={
        <>
          <span>记分台独立运行</span>
          <button className="positive" onClick={done}>
            <Check />
            完成并返回
          </button>
        </>
      }
    >
      <div className="bc-metrics">
        <span>
          输出时长（约）<b>{summary.duration}</b>
        </span>
        <span>
          本机广告上屏<b>{summary.ads} 次</b>
        </span>
        <span>
          云端费用<b>{summary.cloud ? '待核账' : '未启用'}</b>
        </span>
      </div>
      <div className="bc-info">
        <b>独立节目窗口</b>
        <span>已关闭</span>
      </div>
      <div className="bc-info">
        <b>本场云推流</b>
        <span>{summary.cloud ? '已确认停流' : '未启动'}</span>
      </div>
      <Note tone="blue">广告按本机本场上屏轮次统计，双平台不重复计数。费用以云端账单为准。</Note>
    </Modal>
  );
}

export function BroadcastControls(props: Props) {
  const { program: p, dual: d, show, panel, studio, settings } = props;
  const s = p.session,
    req = p.request;
  const observed = observedRequest(req, p.workspace);
  const stopping = req?.action === 'stop';
  const running = s?.desired === 'RUNNING' || p.active;
  const awaitingStop = stopping || s?.desired === 'STOPPED';
  const unresolvedStart = req?.action === 'start' && req.uncertain && !observed;
  const [summary, setSummary] = useState<Summary | null>(null);
  const [ending, setEnding] = useState<Summary | null>(null);

  const [dyWasLive, setDyWasLive] = useState(false);
  const [windowStart, markWindow] = useState<string>();
  useEffect(() => {
    markWindow(d.output.active ? new Date().toISOString() : undefined);
  }, [d.output.active]);
  useEffect(() => {
    if (!d.output.active) setDyWasLive(false);
    else if (d.dy) setDyWasLive(true);
  }, [d.output.active, d.dy]);
  const canEnd =
    !!p.workspace &&
    !awaitingStop &&
    !p.busy &&
    !unresolvedStart &&
    (s && s.desired !== 'DRAFT'
      ? s.leaseOwned || p.workspace.capabilities.canManage
      : d.dy || (d.output.active && (d.local || dyWasLive)));
  const canStart =
    !!p.workspace?.capabilities.canExecute &&
    !d.dy &&
    !d.localWechat &&
    !running &&
    !p.busy &&
    !awaitingStop &&
    !unresolvedStart &&
    !summary;
  const check = panel === 'check' || panel === 'wechat';
  const starting =
    panel === 'start' ||
    !!(running && s?.observed === 'STARTING' && p.active && d.target?.state === 'STARTING');
  const fault =
    !!d.output.error ||
    (!d.local && ['FAILED', 'UNKNOWN'].includes(d.target?.state ?? '')) ||
    s?.observed === 'INTERRUPTED' ||
    s?.observed === 'UNKNOWN' ||
    (s?.desired === 'RUNNING' && !p.active);
  const live = d.count === 2 && !fault && !awaitingStop;
  const state = summary
    ? '已结束'
    : awaitingStop
      ? req?.uncertain || !p.workspace
        ? '待核实'
        : '结束中'
      : unresolvedStart
        ? '待核实'
        : check
          ? p.busy
            ? '检查中'
            : '准备中'
          : fault
            ? '待核实'
            : starting
              ? '启动中'
              : live
                ? d.local
                  ? '已核对 2/2'
                  : '直播中'
                : d.count
                  ? '已核对 1/2'
                  : running
                    ? '待核对 0/2'
                    : !p.workspace
                      ? '待核实'
                      : !p.workspace.capabilities.canExecute
                        ? '仅查看'
                        : d.local && d.output.active
                          ? '窗口已开'
                          : '待开播';
  const closeLocal = () => {
    d.output.close();
    d.confirmDy(false);
    d.confirmWx(false);
    studio.ads.plan = null;
    studio.ads.remove();
    studio.endReplay();
  };
  const finish = () => {
    if (!canEnd) return;
    const cloud = !!s && s.desired !== 'DRAFT';
    const snapshot = {
      duration: elapsed(cloud ? s?.startedAt : windowStart),
      ads: studio.ads.log.filter((a) => a.confirmed).length,
      cloud,
    };
    if (!cloud) {
      closeLocal();
      setSummary({ ...snapshot, ads: studio.ads.log.filter((a) => a.confirmed).length });
      show('summary');
      return;
    }
    d.confirmDy(false);
    d.confirmWx(false);
    setEnding(snapshot);
    show('stop');
    void p.stop(true);
  };
  // Only the original session and source generation can release the independent output.
  const closedFor = useRef('');
  useEffect(() => {
    if (!stopping || observed?.desired !== 'STOPPED' || !ending) return;
    if (closedFor.current !== req.requestId) {
      closedFor.current = req.requestId;
      closeLocal();
      setEnding({ ...ending, ads: studio.ads.log.filter((a) => a.confirmed).length });
    }
    if (stopped(observed)) {
      setSummary({ ...ending, ads: studio.ads.log.filter((a) => a.confirmed).length });
      setEnding(null);
      show('summary');
    }
  }, [stopping, observed, ending]);
  useEffect(() => {
    if (panel === 'stop' && !stopping && !s && !p.busy && !ending && p.workspace) show(null);
    if (panel === 'start' && p.live && !p.busy) show('status');
    if (panel === 'stop' && !p.busy && !stopping) {
      setEnding(null);
    }
  }, [panel, p.live, p.busy, stopping, s?.id, ending]);
  const inspect = () =>
    d.local && !summary
      ? props.platforms()
      : show(
          summary
            ? 'summary'
            : awaitingStop
              ? 'stop'
              : unresolvedStart || starting
                ? 'start'
                : running || d.dy || fault
                  ? 'status'
                  : 'check',
        );
  return (
    <>
      <button
        className={'bc-state ' + (live ? 'red' : check || starting ? 'blue' : 'yellow')}
        onClick={inspect}
      >
        <i />
        {state}
        {s?.startedAt && running && <time>{elapsed(s.startedAt)}</time>}
      </button>
      <button className="bc-settings" onClick={settings} aria-label="采集与声音">
        <Settings />
      </button>
      <button
        className="bc-start"
        disabled={!canStart}
        onClick={() => (d.local ? props.platforms() : show('check'))}
      >
        <Play />
        {starting ? '启动中' : check && p.busy ? '检查中' : '开始直播'}
      </button>
      <button className="bc-end" disabled={!canEnd} onClick={() => show('end')}>
        <Square />
        {awaitingStop && !summary ? '结束中' : '结束直播'}
      </button>
      {check && <Preflight {...props} />}
      {panel === 'status' && <Status {...props} canEnd={canEnd} />}
      {panel === 'end' && (
        <End
          key={[s?.id, s?.sourceEpoch, s?.version, d.output.active].join(':')}
          {...props}
          finish={finish}
          canEnd={canEnd}
        />
      )}
      {(panel === 'start' || panel === 'stop') && <Waiting {...props} canEnd={canEnd} />}
      {panel === 'summary' && summary && (
        <SummaryDialog
          summary={summary}
          done={() => {
            p.clearRequest();
            setSummary(null);
            show(null);
          }}
        />
      )}
    </>
  );
}
