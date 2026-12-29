import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check, Radio, RefreshCw, LockKeyhole } from 'lucide-react';
import type { ApiClient } from '../api/client';
import {
  channelProfile,
  sameRelayProtocol,
  relayLabel,
  relayWarning,
  type ChannelProfile,
} from '../api/channelProfile';
import { PlatformTitle, Preview } from './platform-preview';
import type { Program, Platforms } from './dual-platform';

type Props = {
  client: ApiClient;
  orgId: string;
  program: Program;
  dual: Platforms;
  canvas: RefObject<HTMLCanvasElement | null>;
};
function KeyEditor({ client, orgId, program, dual, cancel }: Props & { cancel: () => void }) {
  const { match } = program.workspace!;
  const [profile, setProfile] = useState<ChannelProfile>();
  const [template, setTemplate] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, retry] = useState(0);
  const request = useRef<AbortController | null>(null);
  const secret = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setProfile(undefined);
    setTemplate('');
    setError('');
    void channelProfile(
      client,
      orgId,
      match.eventId,
      AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    ).then(
      (data) => {
        if (!controller.signal.aborted) setProfile(data);
      },
      () => {
        if (!controller.signal.aborted) setError('读取失败，请核对赛事管理权限并重试。');
      },
    );
    return () => controller.abort();
  }, [client, orgId, match.eventId, revision]);
  const protocol = profile?.templates.find((t) => t.key === template)?.protocol;
  const available =
    profile?.version &&
    profile.matches.some((m) => m.id === match.id) &&
    profile.templates.length > 0;
  async function save() {
    const signal = request.current?.signal;
    const input = secret.current;
    if (!profile || !signal || signal.aborted || !input || !available || !template || busy) return;
    const publishKey = input.value;
    input.value = '';
    if (
      !publishKey ||
      publishKey.length > 1024 ||
      /[\u0000-\u0020\\#]/.test(publishKey) ||
      publishKey.includes('://')
    ) {
      setError('请单独粘贴本场密钥，不要包含空格或推流地址。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { version, name, finderUserName, enabled } = profile;
      await channelProfile(
        client,
        orgId,
        match.eventId,
        AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        {
          expectedVersion: version,
          name,
          finderUserName,
          enabled,
          push: { matchId: match.id, templateKey: template, publishKey, protocol },
        },
      );
      if (signal.aborted) return;
      await program.refresh();
      if (!signal.aborted) cancel();
    } catch {
      if (!signal.aborted) {
        setProfile(undefined);
        setError('保存未确认，密钥已清空。请重新读取本场配置与权限。');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <div className="dp-content">
        <PlatformTitle lane="wx">
          微信视频号<span>推流设置</span>
        </PlatformTitle>
        <h3>设置视频号推流</h3>
        <p>在视频号助手扫码登录，创建推流直播。仅使用本场主办方已核验的地址。</p>
        {profile &&
          (available ? (
            <>
              <p className="dp-label">
                {profile.name}　·　{match.homeTeamName} vs {match.awayTeamName}
              </p>
              <label>
                推流地址模板
                <select
                  disabled={busy}
                  value={template}
                  onChange={(e) => {
                    setTemplate(e.target.value);
                    if (secret.current) secret.current.value = '';
                    setError('');
                  }}
                >
                  <option value="">选择本届已核验地址</option>
                  {profile.templates.map((t) => (
                    <option key={t.key} value={t.key}>
                      {relayLabel(t.protocol)} · {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                本场推流密钥
                <input
                  ref={secret}
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder="粘贴视频号助手提供的密钥"
                  disabled={busy || !template}
                />
              </label>
              <small>
                {protocol === 'rtmp' ? (
                  <span role="alert">{relayWarning}</span>
                ) : (
                  <>
                    <LockKeyhole /> 仅写入本场，保存后不回显。更换模板会清空输入。
                  </>
                )}
              </small>
            </>
          ) : (
            <p className="dp-alert">
              本场尚无匹配的已核验模板，请核对赛事视频号、场次与平台权限。
              <a href="/live" target="_blank" rel="noopener noreferrer">
                打开直播管理 ↗
              </a>
            </p>
          ))}
        {!profile && !error && <p>正在读取本场渠道…</p>}
        {error && (
          <p role="alert" className="dp-alert">
            {error}
          </p>
        )}
        <div className="dp-tools">
          <button disabled={busy} onClick={cancel}>
            {dual.wechatChannel ? '取消更换' : '返回登录指引'}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              retry((n) => n + 1);
              void program.refresh();
            }}
          >
            重新读取
          </button>
        </div>
      </div>
      <button
        className="dp-action"
        disabled={busy || program.busy || !available || !template}
        onClick={() => void save()}
      >
        <Check />
        {busy ? '正在保存…' : '保存本场推流设置'}
      </button>
    </>
  );
}

function Setup(props: Props) {
  const { program, dual } = props;
  const { capabilities: control } = program.workspace!;
  const [edit, setEdit] = useState(false);
  const [minutes, duration] = useState('');
  const [yuan, budget] = useState('');
  const channel = dual.wechatChannel;
  const valid =
    !!channel && channel.protocol !== null && Date.parse(channel.verifiedUntil) > Date.now();
  const fen = Math.round(Number(yuan) * 100);
  const canApply =
    valid &&
    control.canExecute &&
    /^\d{1,3}$/.test(minutes) &&
    +minutes >= 1 &&
    +minutes <= 240 &&
    /^\d{1,5}(\.\d{1,2})?$/.test(yuan) &&
    fen > 0 &&
    fen <= 1000000;
  if (control.canManage && (!valid || edit))
    return (
      <KeyEditor
        {...props}
        cancel={() => {
          if (!valid) dual.setWechatStarted(false);
          setEdit(false);
        }}
      />
    );
  return (
    <>
      <div className="dp-content">
        <PlatformTitle lane="wx">申请视频号推流</PlatformTitle>
        {valid ? (
          <>
            <h3>
              {relayLabel(channel.protocol)} · {channel.label}
            </h3>
            <p>
              本场已配置密钥。请按实际需要填写上限，由另一位管理员独立审批。本场不启用云端录像。
            </p>
            <label>
              时长上限（分钟）
              <input
                value={minutes}
                inputMode="numeric"
                placeholder="1 至 240"
                onChange={(e) => duration(e.target.value)}
              />
            </label>
            <label>
              预算上限（元）
              <input
                value={yuan}
                inputMode="decimal"
                placeholder="0.01 至 10000.00"
                onChange={(e) => budget(e.target.value)}
              />
            </label>
            {control.canManage && (
              <div className="dp-tools">
                <button disabled={program.busy} onClick={() => setEdit(true)}>
                  更换密钥
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="dp-alert">请赛事管理员先为本场配置有效的视频号模板与密钥，再刷新状态。</p>
        )}
        <div className="dp-tools">
          <button onClick={() => dual.setWechatStarted(false)}>返回登录指引</button>
          <button disabled={program.busy} onClick={() => void program.refresh()}>
            刷新状态
          </button>
        </div>
      </div>
      <button
        className="dp-action"
        disabled={!canApply || program.busy}
        onClick={() =>
          valid &&
          void program.command({
            type: 'CREATE',
            channelIds: [channel.id],
            maximumSeconds: +minutes * 60,
            budgetFen: fen,
            record: false,
          })
        }
      >
        <Radio />
        提交推流申请
      </button>
    </>
  );
}

function Session({ program, dual, canvas }: Props) {
  const session = program.session!;
  const { capabilities: control } = program.workspace!;
  const [reason, setReason] = useState('');
  const { target, wx, wechatChannel } = dual;
  if (!target || session.targets.length !== 1)
    return (
      <>
        <div className="dp-content">
          <PlatformTitle lane="wx">已有推流任务</PlatformTitle>
          <p>本场已有其他渠道或多目标任务，不能在此重复申请。请到「管理渠道」单独核对。</p>
        </div>
        <button className="dp-action" onClick={program.open}>
          管理渠道
        </button>
      </>
    );
  const preparing = session.desired === 'DRAFT' || session.desired === 'PAUSED';
  const reviewing = preparing && !session.approved;
  const matches = !!wechatChannel && sameRelayProtocol(target.protocol, wechatChannel.protocol);
  const canApprove = matches && control.canManage && session.createdByMe === false;
  const canStart =
    matches &&
    program.ready &&
    control.canExecute &&
    control.providerReady &&
    !session.approvedByMe &&
    !program.active &&
    Date.parse(wechatChannel!.verifiedUntil) > Date.now();
  const connected =
    matches &&
    dual.authorized &&
    program.live &&
    session.leaseOwned &&
    target.state === 'CONNECTED';
  const title = !matches
    ? '请重新核验推流协议'
    : reviewing
      ? '等待独立审批'
      : preparing
        ? '开播前核对'
        : connected
          ? wx
            ? '视频号已人工确认'
            : '回视频号助手开播'
          : session.desired === 'STOPPED'
            ? '正在核对停止状态'
            : target.state === 'FAILED'
              ? '推流失败'
              : target.state === 'UNKNOWN' || !program.active
                ? '请核对当前任务'
                : '等待推流连接';
  return (
    <>
      <div className="dp-content">
        <PlatformTitle lane="wx">
          微信视频号<span>{wx ? '已确认' : connected ? '已连接' : '推流设置'}</span>
        </PlatformTitle>
        <h3>{title}</h3>
        <p className="dp-label">
          {relayLabel(target.protocol)} · {target.label}　·　{session.maximumSeconds / 60}{' '}
          分钟　·　上限 ¥{(session.budgetFen / 100).toFixed(2)}
        </p>
        {!matches ? (
          <p>当前渠道与任务的协议无法核对，请先结束或取消原任务，重新配置渠道。</p>
        ) : reviewing ? (
          <>
            {canApprove ? (
              <label>
                审批说明（至少 4 个字）
                <input
                  placeholder="核对赛事授权、账号和预算后填写"
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            ) : (
              <p>请另一位赛事管理员登录本场导播台，核对信息后审批。审批人不能启动推流。</p>
            )}
          </>
        ) : preparing ? (
          <>
            <p>
              {session.approvedByMe
                ? '审批已通过，请另一位有权限的导播启动。'
                : '审批已通过，请核对节目画面、主混音、授权与预算。启动后会预留费用。'}
            </p>
            {!canStart && !session.approvedByMe && (
              <small className="dp-alert">
                {control.blockers.join(' ') || '请检查推流权限、节目源与密钥有效期。'}
              </small>
            )}
          </>
        ) : connected ? (
          <>
            <div className="dp-preview">
              <Preview canvas={canvas} />
            </div>
            <p>
              {wx
                ? '撤销只更正人工记录，推流继续。'
                : '上方是本机节目。请在助手核对画面和声音，点击「开始直播」，再用观众端复核。'}
            </p>
          </>
        ) : (
          <p>请先查询服务端任务和官方直播间，避免重复开播。可到「管理渠道」处理异常与重连。</p>
        )}
        <div className="dp-tools">
          <button disabled={program.busy} onClick={() => void program.refresh()}>
            <RefreshCw />
            刷新状态
          </button>
          {!preparing && !connected && <button onClick={program.open}>管理渠道</button>}
          {(control.canManage || session.leaseOwned) && session.desired !== 'STOPPED' && (
            <button disabled={program.busy} onClick={() => void program.stop()}>
              {session.desired === 'DRAFT' ? '取消任务' : '结束直播'}
            </button>
          )}
        </div>
      </div>
      {reviewing ? (
        <button
          className="dp-action"
          disabled={program.busy || !canApprove || reason.trim().length < 4}
          onClick={() => void program.command({ type: 'APPROVE', reason: reason.trim() })}
        >
          {canApprove ? '批准本场推流' : '等待管理员审批'}
        </button>
      ) : preparing ? (
        <button
          className="dp-action"
          disabled={program.busy || !canStart}
          onClick={() => void program.begin()}
        >
          <Radio />
          启动视频号推流
        </button>
      ) : (
        <button
          className={'dp-action' + (wx ? ' dp-undo' : '')}
          disabled={program.busy || !connected}
          onClick={() => dual.confirmWx(!wx)}
        >
          <Check />
          {wx ? '撤销视频号确认' : '我已在视频号确认开播'}
        </button>
      )}
    </>
  );
}
export function WechatPush(props: Props) {
  const { program, dual } = props;
  if (!program.workspace) return <div className="dp-content">等待核对本场权限…</div>;
  if (program.session) return <Session key={program.session.id} {...props} />;
  return (
    <Setup
      key={[
        props.orgId,
        program.workspace.match.eventId,
        program.workspace.match.id,
        dual.wechatChannel?.id,
        dual.wechatChannel?.version,
        program.workspace.capabilities.canManage,
      ].join('/')}
      {...props}
    />
  );
}
