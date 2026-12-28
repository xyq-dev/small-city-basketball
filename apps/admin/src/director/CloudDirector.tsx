import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Layers,
  Mic,
  MicOff,
  Monitor,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  ScanLine,
  Send,
  Smartphone,
  Video,
  X,
} from 'lucide-react';
import type { CloudAction, CloudDesk, CloudSlot } from '@small-city-basketball/contracts';
import { ApiError, type ApiClient } from '../api/client';
import { CameraFeed } from './camera-phone';
import { CloudRoom, labels, slots, type Tracks } from './cloud-rtc';
import './cloud.css';

const states = {
  IDLE: '待推流',
  STARTING: '云端启动中',
  ACCEPTED: '云端已受理 · 待验流',
  RECEIVING: '测试端已收流',
  UNKNOWN: '状态未知 · 待核对',
  STOPPING: '正在停止',
  STOPPED: '已停止',
};
type Props = { client: ApiClient; orgId: string; matchId: string };
type Invite = NonNullable<CloudDesk['invite']>;
type Confirm = { type: 'START' | 'STOP'; version: number };

function useCloud({ client, orgId, matchId }: Props) {
  const path =
    '/v1/orgs/' +
    encodeURIComponent(orgId) +
    '/matches/' +
    encodeURIComponent(matchId) +
    '/cloud-director';
  const [data, setData] = useState<CloudDesk>();
  const hasData = useRef(false);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tracks, setTracks] = useState<Tracks>({});
  const [watching, setWatching] = useState(false);
  const monitor = useRef<CloudRoom | undefined>(undefined);
  const active = useRef(false);
  const pending = useRef<AbortController | undefined>(undefined);
  const writing = useRef(false);

  const disconnect = useCallback(() => {
    monitor.current?.close();
    monitor.current = undefined;
    setWatching(false);
    setTracks({});
  }, []);

  const send = useCallback(
    async (action: CloudAction) => {
      const read = action.type === 'POLL';
      if (!active.current || writing.current || (read && pending.current)) return;
      pending.current?.abort();
      const request = new AbortController();
      pending.current = request;
      if (!read) {
        writing.current = true;
        setBusy(true);
        setError('');
      }
      const timer = window.setTimeout(() => request.abort(), read ? 7000 : 16000);
      try {
        const { data: reply } = await client.request<CloudDesk>(path, {
          method: 'POST',
          body: JSON.stringify(action),
          signal: request.signal,
        });
        if (!active.current || pending.current !== request) return;
        const { ticket, invite, ...next } = reply;
        if (!read || !hasData.current) setError('');
        hasData.current = true;
        setData(next);
        setOffline(false);
        if (
          !next.enabled ||
          next.state === 'STOPPED' ||
          next.state === 'STOPPING' ||
          next.state === 'UNKNOWN'
        )
          disconnect();
        monitor.current?.watch(next.peers);
        if (action.type === 'WATCH' && next.enabled) {
          if (!ticket) throw Error('no ticket');
          disconnect();
          const room: CloudRoom = new CloudRoom({
            disconnected: () => {
              if (monitor.current === room) {
                disconnect();
                setError('腾讯云监看已断开，请重新开启。');
              }
            },
            onTrack: (userId, stream) => {
              if (room === monitor.current) setTracks((prev) => ({ ...prev, [userId]: stream }));
            },
          });
          monitor.current = room;
          room.watch(next.peers);
          setWatching(true);
          void room.connect(ticket).catch(() => {
            if (room === monitor.current) {
              disconnect();
              setError('监看连接失败，请检查 TRTC 配置、网络和浏览器支持。');
            }
          });
        }
        return { invite, desk: next };
      } catch (e) {
        if (!active.current || pending.current !== request) return;
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          disconnect();
          hasData.current = false;
          setData(undefined);
        }
        if (read) {
          setOffline(true);
          disconnect();
        }
        if (!read || !hasData.current)
          setError(
            e instanceof ApiError && e.status !== 0
              ? e.message
              : read
                ? '暂时无法读取云导播状态'
                : '未收到操作回执，请先核对最新状态。',
          );
        if (!read && (!(e instanceof ApiError) || e.status === 0 || e.status >= 500))
          setOffline(true);
      } finally {
        clearTimeout(timer);
        if (pending.current === request) {
          pending.current = undefined;
          writing.current = false;
          if (active.current) setBusy(false);
        }
      }
    },
    [client, path, disconnect],
  );
  useEffect(() => {
    active.current = true;
    const poll = () => void send({ type: 'POLL' });
    poll();
    const timer = window.setInterval(poll, 2000);
    const hide = () => disconnect();
    window.addEventListener('pagehide', hide);
    return () => {
      active.current = false;
      window.clearInterval(timer);
      window.removeEventListener('pagehide', hide);
      pending.current?.abort();
      pending.current = undefined;
      writing.current = false;
      monitor.current?.close();
      monitor.current = undefined;
    };
  }, [send, disconnect]);
  return { data, error, offline, busy, tracks, watching, disconnect, send };
}

function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = el.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="cc-dialog" ref={el} aria-label={title} onCancel={close}>
      <header>
        <strong>{title}</strong>
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
function PairCode({ invite }: { invite: Invite }) {
  const [src, setSrc] = useState('');
  const [now, setNow] = useState(Date.now());
  const ttl = Math.max(0, Math.ceil((Date.parse(invite.expiresAt) - now) / 1000));
  useEffect(() => {
    let live = true;
    const href = window.location.origin + '/camera/cloud#' + invite.token;
    void QRCode.toDataURL(href, { width: 288, margin: 4, errorCorrectionLevel: 'M' })
      .then((v) => {
        if (live) setSrc(v);
      })
      .catch(() => {
        if (live) setSrc('error');
      });
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [invite.token]);
  return (
    <div className="cc-qr">
      {ttl > 0 && src && src !== 'error' ? (
        <img src={src} alt={'0' + invite.slot + ' 号机位一次性邀请'} />
      ) : (
        <ScanLine size={48} />
      )}
      <strong>
        {!ttl
          ? '二维码已失效'
          : src === 'error'
            ? '生成失败，请刷新'
            : '有效期　' + Math.floor(ttl / 60) + ':' + String(ttl % 60).padStart(2, '0')}
      </strong>
    </div>
  );
}
function View({
  slot,
  track,
  desk,
  program = false,
}: {
  slot?: CloudSlot;
  track?: MediaStream;
  desk: CloudDesk;
  program?: boolean;
}) {
  return (
    <section className={'cc-monitor ' + (program ? 'pgm' : 'pvw')}>
      {track ? (
        <CameraFeed stream={track} />
      ) : (
        <div className="cc-placeholder">
          <Video />
          {program ? '等待节目源画面' : '选择下方在线机位预选'}
        </div>
      )}
      <div>
        <b>{program ? '节目 PGM' : '预选 PVW'}</b>
        {slot && (
          <b>
            0{slot}　{labels[slot]}
          </b>
        )}
        {program && (
          <em>
            <Cloud />
            合成预览
          </em>
        )}
      </div>
      {program && desk.score && desk.scoreText && <strong>{desk.scoreText}</strong>}
      {program && desk.ad && desk.adText && <span>{desk.adText}</span>}
    </section>
  );
}

export default function CloudDirector(props: Props) {
  const { data, send, error, offline, busy, watching, disconnect, tracks } = useCloud(props);
  const [preview, select] = useState<CloudSlot>();
  const [pair, pick] = useState<CloudSlot>();
  const [invite, issue] = useState<Invite>();
  const [confirm, ask] = useState<Confirm>();
  const [link, showLink] = useState(false);
  const [watch, askWatch] = useState(false);
  const online = (slot: CloudSlot) =>
    data?.peers.find((p) => p.slot === slot && p.state === 'ONLINE');
  const track = (slot?: CloudSlot) => (slot ? tracks[online(slot)?.userId ?? ''] : undefined);
  const active = !!data && !['IDLE', 'STOPPED'].includes(data.state);
  const block =
    !data?.enabled ||
    offline ||
    busy ||
    ['STARTING', 'UNKNOWN', 'STOPPED', 'STOPPING'].includes(data.state);
  const edit = !!data && !block && ['IDLE', 'ACCEPTED', 'RECEIVING'].includes(data.state);
  const startable = !!data && edit && !active && !!online(1) && !!online(data.program);
  const stopAllowed = active && !offline && !busy && data?.state !== 'STOPPING';
  const canCut = (slot?: CloudSlot) => edit && !!slot && slot !== data?.program && !!track(slot);
  const selected = preview && online(preview) && preview !== data?.program ? preview : undefined;
  useEffect(() => {
    if (
      invite &&
      (!data?.enabled || data.state === 'STOPPED' || data.peers.some((p) => p.slot === invite.slot))
    )
      issue(undefined);
  }, [data, invite]);
  function cut(slot?: CloudSlot) {
    if (!data || !slot || !canCut(slot)) return;
    const before = data.program;
    void send({ type: 'CUT', slot, version: data.version }).then((result) => {
      if (result?.desk.program === slot && result.desk.state !== 'UNKNOWN') select(before);
    });
  }
  useEffect(() => {
    function hotkey(event: KeyboardEvent) {
      if (
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        document.querySelector('dialog[open]')
      )
        return;
      if (/^[1-4]$/.test(event.key)) {
        const slot = Number(event.key) as CloudSlot;
        if (track(slot) && slot !== data?.program) select(slot);
      } else if (
        event.code === 'Space' &&
        !(event.target instanceof HTMLButtonElement && !event.target.closest('.cc-rack>div'))
      ) {
        event.preventDefault();
        cut(selected);
      }
    }
    window.addEventListener('keydown', hotkey);
    return () => window.removeEventListener('keydown', hotkey);
  });
  if (!data)
    return (
      <main className="cc-desk cc-load">
        <Radio />
        <h1>云端导播台</h1>
        <p role={error ? 'alert' : 'status'}>{error || '正在读取场次和云端任务…'}</p>
        <Link to="?">返回本机导播台</Link>
      </main>
    );
  const { peers, match, program, state } = data;
  const count = slots.filter(online).length;
  const pending = peers.find((p) => p.state === 'PENDING');
  const peer = peers.find((p) => p.slot === pair);
  const alert = offline ? '云端状态未确认，正在重新查询…' : error || data.message;
  function pairCamera(slot: CloudSlot) {
    pick(slot);
    if (invite?.slot !== slot) issue(undefined);
    if (
      !peers.some((p) => p.slot === slot) &&
      (invite?.slot !== slot || Date.parse(invite.expiresAt) <= Date.now())
    )
      void requestCode(slot);
  }
  async function requestCode(slot: CloudSlot) {
    issue(undefined);
    const result = await send({ type: 'INVITE', slot });
    if (result?.invite) issue(result.invite);
  }
  function action(cmd: CloudAction) {
    void send(cmd).then((result) => {
      if (result) {
        issue(undefined);
        pick(undefined);
        ask(undefined);
        askWatch(false);
      }
    });
  }
  const flows = [
    [ScanLine, '手机扫码接入', count > 0],
    [Cloud, '腾讯云 TRTC 中转', Object.values(tracks).some(Boolean)],
    [Monitor, '网页切换机位', !!track(program)],
    [Layers, '云端画面合成', state === 'RECEIVING' || state === 'ACCEPTED'],
    [Send, '测试地址推流', state === 'RECEIVING'],
  ] as const;
  const mix = (score: boolean, ad: boolean) =>
    void send({ type: 'LAYERS', score, ad, version: data.version });
  return (
    <main className="cc-desk">
      <div className="cc-board">
        <header className="cc-brand">
          <Link to="/broadcast">
            <img alt="" src="/favicon.svg" />
            小城市篮球
          </Link>
          <h1>云端导播台</h1>
          <Link to="/broadcast" title={match.eventName}>
            <span>
              {match.eventName}　·　{match.homeTeamName} vs {match.awayTeamName}
            </span>
            <ChevronDown />
          </Link>
          <b className="cc-badge">
            <i />
            测试模式
          </b>
          <button
            className="primary"
            disabled={!startable}
            onClick={() => ask({ type: 'START', version: data.version })}
          >
            开始推流
          </button>
          <button
            className="danger"
            disabled={!stopAllowed}
            onClick={() => ask({ type: 'STOP', version: data.version })}
          >
            停止推流
          </button>
        </header>
        <div className="cc-flow">
          {flows.map(([Icon, text, done], i) => (
            <span key={text}>
              <Icon />
              <i className={done ? 'ok' : ''} />
              {text}
              {i < 4 && <ArrowRight />}
            </span>
          ))}
        </div>
        <div className="cc-monitors">
          <View desk={data} slot={selected} track={track(selected)} />
          <div className="cc-cut">
            <button className="orange" disabled={!canCut(selected)} onClick={() => cut(selected)}>
              <ArrowRight />
              <strong>切换</strong>CUT
            </button>
            <button
              disabled={block && !watching}
              onClick={() => (watching ? disconnect() : askWatch(true))}
            >
              <Monitor />
              {watching ? '关闭监看' : '开启监看'}
            </button>
            <button disabled={!canCut(1)} onClick={() => cut(1)}>
              <Repeat />
              回主机位
            </button>
          </div>
          <View
            desk={data}
            slot={data.state === 'UNKNOWN' ? undefined : program}
            track={data.state === 'UNKNOWN' ? undefined : track(program)}
            program
          />
        </div>
        <section className="cc-rack">
          <header>
            <h2>机位监看</h2>
            <span className="ok">
              <i />
              {count}/4 在线
            </span>
            <button
              disabled={block}
              onClick={() => pairCamera(pending?.slot ?? slots.find((s) => !online(s)) ?? 1)}
            >
              <Plus />
              {pending ? '待核对 0' + pending.slot : '手机接入'}
            </button>
          </header>
          <div>
            {slots.map((slot) => {
              const p = peers.find((camera) => camera.slot === slot);
              const live = online(slot);
              const programSource = state !== 'UNKNOWN' && program === slot && live;
              const stateText =
                p?.state === 'PENDING'
                  ? '待核对'
                  : p?.state === 'APPROVED'
                    ? '连接中'
                    : live
                      ? '在线'
                      : '待接入';
              const media = track(slot);
              return (
                <button
                  key={slot}
                  className={programSource ? 'pgm' : slot === selected ? 'pvw' : !p ? 'empty' : ''}
                  disabled={block}
                  aria-label={
                    '0' +
                    slot +
                    ' ' +
                    labels[slot] +
                    ' ' +
                    (p?.state === 'PENDING' ? '待核对' : media ? '预选' : stateText)
                  }
                  onClick={() =>
                    p && !media && live && !watching
                      ? askWatch(true)
                      : media && !programSource
                        ? select(slot)
                        : pairCamera(slot)
                  }
                >
                  <div>
                    {media ? (
                      <CameraFeed stream={media} />
                    ) : live ? (
                      <>
                        <Monitor />
                        {watching ? '等待监看画面' : '开启监看'}
                      </>
                    ) : p ? (
                      <>
                        <Smartphone />
                        {stateText}
                      </>
                    ) : (
                      <>
                        <ScanLine />
                        手机扫码接入
                      </>
                    )}
                  </div>
                  <footer>
                    <Smartphone />
                    <b>0{slot}</b>
                    {labels[slot]}
                    <span>{programSource ? '节目' : slot === selected ? '预选' : stateText}</span>
                  </footer>
                </button>
              );
            })}
          </div>
        </section>
        <div className="cc-controls">
          <section>
            <header>
              <h2>现场声音</h2>
              <span className={online(1)?.audio ? 'ok' : ''}>
                <i />
                {online(1)?.audio ? '已开启' : '未开启'}
              </span>
            </header>
            <div>
              {online(1)?.audio ? <Mic /> : <MicOff />}现场声<strong>01 全场主机位</strong>
            </div>
            <div>
              <Radio />
              混音策略<strong>切换画面时保留主机位声音</strong>
            </div>
            <p>请在 01 号手机试拍前选择是否采集声音</p>
          </section>
          <section>
            <header>
              <Cloud />
              <h2>云端合成</h2>
              <span>{active ? '节目输出' : '合成预览'}</span>
            </header>
            <div>
              <Monitor />
              比分条
              <button
                disabled={!edit}
                role="switch"
                aria-checked={data.score}
                onClick={() => mix(!data.score, data.ad)}
                aria-label="比分条"
              />
              <small>{data.scoreText ? '记分台已同步' : '等待比分'}</small>
            </div>
            <div>
              <Layers />
              广告角标
              <button
                className="orange"
                disabled={!edit || (!data.ad && !data.adText)}
                onClick={() => mix(data.score, !data.ad)}
              >
                {data.ad ? '撤下角标' : data.adText ? '播放角标' : '未配置角标'}
              </button>
            </div>
            <p>TRTC 云端合成　·　网页仅监看与控制</p>
          </section>
          <section>
            <header>
              <h2>测试地址推流</h2>
              <button onClick={() => showLink(true)}>查看详情</button>
            </header>
            <div>
              <Send />
              <span>{data.target || '未配置测试地址'}</span>
              <strong className={state === 'RECEIVING' ? 'ok' : 'warn'}>{states[state]}</strong>
            </div>
            <div>
              <CheckCircle2 />
              任务时限
              <strong>
                {data.endsAt
                  ? '截止 ' + new Date(data.endsAt).toLocaleTimeString()
                  : data.maxSeconds + ' 秒'}
              </strong>
            </div>
            <p>关闭网页不停止云端任务，结束请点「停止推流」</p>
          </section>
        </div>
        <footer>
          <Cloud />
          <span role={alert ? 'alert' : 'status'}>
            {alert ||
              (busy
                ? '正在等待云端回执…'
                : pending
                  ? '请核对 0' + pending.slot + ' 号机位的申请。'
                  : !count
                    ? '点击机位生成一次性邀请，手机扫码后先试拍。'
                    : !watching
                      ? '点击「开启监看」订阅手机画面。'
                      : '点击机位或按 1–4 预选，按空格或 CUT 切换节目。')}
          </span>
          <button disabled={busy} onClick={() => void send({ type: 'POLL' })}>
            <RefreshCw />
            刷新
          </button>
          <Link to="?">
            本机导播台 <ArrowRight />
          </Link>
        </footer>
      </div>
      {pair && (
        <Dialog
          title={'0' + pair + '　' + labels[pair] + ' · 手机扫码接入'}
          close={() => pick(undefined)}
        >
          <p>
            {match.eventName}　/　{match.homeTeamName} vs {match.awayTeamName}
          </p>
          <nav>
            {slots.map((slot) => (
              <button
                key={slot}
                disabled={block}
                aria-pressed={slot === pair}
                onClick={() => pairCamera(slot)}
              >
                0{slot} {labels[slot]}
              </button>
            ))}
          </nav>
          {peer ? (
            peer.state === 'PENDING' ? (
              <>
                <p>请与拍摄者核对手机显示的六位数字。批准后手机将通过腾讯云回传，可能产生费用。</p>
                <output>{peer.code}</output>
                <footer>
                  <button
                    disabled={block}
                    onClick={() => action({ type: 'REJECT', peerId: peer.peerId })}
                  >
                    拒绝接入
                  </button>
                  <button
                    className="primary"
                    disabled={block}
                    onClick={() => action({ type: 'APPROVE', peerId: peer.peerId })}
                  >
                    批准接入
                  </button>
                </footer>
              </>
            ) : (
              <>
                <p>
                  {peer.state === 'ONLINE' ? '已接入腾讯云' : '已批准，正在等待手机回传。'}　
                  {peer.audio ? '现场声已开启' : '麦克风关闭'}
                </p>
                <p>移除后需要重新扫码。推流期间请保留主机位和当前节目源。</p>
                <footer>
                  <button
                    disabled={block || (active && (pair === 1 || pair === program))}
                    onClick={() => action({ type: 'REMOVE', peerId: peer.peerId })}
                  >
                    移除本机位
                  </button>
                  <button className="primary" onClick={() => pick(undefined)}>
                    返回导播台
                  </button>
                </footer>
              </>
            )
          ) : (
            <>
              <div className="cc-pair">
                {invite?.slot === pair ? (
                  <PairCode key={invite.expiresAt} invite={invite} />
                ) : (
                  <span>{busy ? '生成邀请中…' : '请刷新二维码'}</span>
                )}
                <ol>
                  <li>用本机位的手机浏览器扫码</li>
                  <li>检查比赛、机位并授权试拍</li>
                  <li>发送申请，由导播核对六位码</li>
                </ol>
              </div>
              <footer>
                <button
                  disabled={busy || !invite}
                  onClick={() => action({ type: 'REVOKE', slot: pair })}
                >
                  取消邀请
                </button>
                <button className="primary" disabled={block} onClick={() => void requestCode(pair)}>
                  刷新二维码
                </button>
              </footer>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
      {watch && (
        <Dialog title="开启腾讯云监看" close={() => askWatch(false)}>
          <p>本页将订阅最多四路视频，可能产生 TRTC 费用。关闭监看仅退出本机订阅。</p>
          {error && <p role="alert">{error}</p>}
          <footer>
            <button onClick={() => askWatch(false)}>取消</button>
            <button className="primary" disabled={block} onClick={() => action({ type: 'WATCH' })}>
              确认开启监看
            </button>
          </footer>
        </Dialog>
      )}
      {confirm && (
        <Dialog
          title={confirm.type === 'START' ? '确认启动测试推流' : '确认停止测试推流'}
          close={() => ask(undefined)}
        >
          <p>
            {match.homeTeamName} vs {match.awayTeamName}　/　0{program} {labels[program]}
          </p>
          <p>
            测试目标　{data.target}　·　{states[state]}
          </p>
          {confirm.type === 'START' ? (
            <>
              <p>
                {online(1)?.audio ? '主机位现场声开启' : '未开启现场声，节目可能无声'}　·　
                {data.score ? '比分开启' : '比分关闭'}　·　{data.ad ? '角标开启' : '角标关闭'}
              </p>
              <p>
                任务时限 {data.maxSeconds} 秒。将通过 RTMP 明文向腾讯云 CSS
                测试地址推流，可能产生费用。关闭网页不会停止云端任务。
              </p>
            </>
          ) : (
            <p>
              请核对场次。停止会释放手机机位，停止后还需等待云端回执，再核验测试端断流及资源释放。
            </p>
          )}
          {confirm.version !== data.version && (
            <p role="alert">节目状态已变更，请取消并重新核对。</p>
          )}
          {error && <p role="alert">{error}</p>}
          <footer>
            <button onClick={() => ask(undefined)}>取消</button>
            <button
              className={confirm.type === 'START' ? 'primary' : 'danger'}
              disabled={
                confirm.version !== data.version ||
                (confirm.type === 'START' ? !startable : !stopAllowed)
              }
              onClick={() => action({ ...confirm, confirm: true })}
            >
              {confirm.type === 'START' ? '确认开始推流' : '确认停止推流'}
            </button>
          </footer>
        </Dialog>
      )}
      {link && (
        <Dialog title="腾讯云 TRTC 中转与测试输出" close={() => showLink(false)}>
          {slots.map((slot) => (
            <p key={slot}>
              0{slot}　{labels[slot]}　·　
              {!online(slot) ? '未回传' : track(slot) ? '在线，监看中' : '在线，未收到监看画面'}
            </p>
          ))}
          <p>
            目标　{data.target || '尚未配置'}　·　{states[state]}
          </p>
          {data.evidence?.lastVideoAt && (
            <p>
              最近验流　{new Date(data.evidence.lastVideoAt).toLocaleTimeString()}　·　成功{' '}
              {data.evidence.samples} 次
              <br />
              无导播请求期间，连续验流成功最长跨度 {data.evidence.quietSeconds} 秒（每约 10 秒抽检）
            </p>
          )}
          <p>节目窗使用选中机位的本地监看和图层预览。请在独立测试收流端核对实际节目画面与声音。</p>
          <footer>
            <button className="primary" onClick={() => showLink(false)}>
              回导播台
            </button>
          </footer>
        </Dialog>
      )}
    </main>
  );
}
