import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, RefreshCw, Smartphone, Video, X } from 'lucide-react';
import QRCode from 'qrcode';
import type { CameraSlot, CameraSnapshot, DirectorInvite } from '@small-city-basketball/contracts';
import type { ApiClient } from '../api/client';
import { CameraFeed } from './camera-phone';
import { cameraNames, cameraSlots, failure, resolution } from './camera-rtc';
import {
  CameraSession,
  liveSlot,
  peerAction,
  type Selection,
  type SessionView,
  type Source,
} from './camera-session';
import './camera.css';
export { default } from './camera-phone';

type Options = Selection & {
  orgId: string;
  matchId: string;
  scope?: 'match' | 'ceremony';
  client: ApiClient;
  main?: MediaStream;
  inputBusy?: boolean;
  match?: CameraSnapshot['match'];
  onPreview: (slot: number) => void;
};

const blank: SessionView = { ready: false, error: '', sources: [] };

export function useCameras(options: Options) {
  const { orgId, matchId, client, scope = 'match' } = options;
  const latest = useRef(options);
  const session = useRef<CameraSession | undefined>(undefined);
  const [view, setView] = useState(blank);
  const [visible, show] = useState(false);
  const [preselect, select] = useState<string>();
  useLayoutEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    show(false);
    setView(blank);
    select(undefined);
    if (!orgId || !matchId) return;
    if (!crypto.randomUUID || typeof RTCPeerConnection === 'undefined') {
      setView({ ...blank, error: '请使用支持 WebRTC 的浏览器，通过 HTTPS 打开导播台' });
      return;
    }
    const base = '/v1/orgs/' + encodeURIComponent(orgId);
    const id = encodeURIComponent(matchId);
    const path =
      scope === 'ceremony'
        ? base + '/events/' + id + '/ceremony-director'
        : base + '/matches/' + id + '/director';
    const room = new CameraSession(
      client,
      path,
      () => latest.current,
      (next) => {
        setView((prev) => (sameView(prev, next) ? prev : next));
      },
    );
    session.current = room;
    void room.start();
    const close = () => room.close();
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('pagehide', close);
      room.close();
      session.current = undefined;
    };
  }, [orgId, matchId, client, scope]);

  const streams = useMemo(() => {
    const result: Partial<Record<number, MediaStream>> = {};
    for (const peer of view.sources) {
      if (peer.approved && peer.stream) result[peer.slot] = peer.stream;
    }
    return result;
  }, [view.sources]);

  // Wait for the caller to have the new stream before selecting it. Reconnection never selects a source.
  useEffect(() => {
    if (!preselect) return;
    const source = view.sources.find((p) => p.peerId === preselect);
    if (source?.approved && source.stream && !liveSlot(latest.current, source.slot))
      latest.current.onPreview(source.slot);
    select(undefined);
  }, [preselect, view.sources]);
  const open = useCallback(() => show(true), []);
  const dialog =
    visible && session.current ? (
      <PairDialog
        options={options}
        view={view}
        room={session.current}
        close={() => show(false)}
        approved={select}
      />
    ) : null;
  return {
    streams,
    dialog,
    open,
    error: view.error,
    ready: view.ready,
    mainPaired: view.sources.some((p) => p.slot === 1 && p.approved),
  };
}

function sameView(a: SessionView, b: SessionView) {
  return (
    a.ready === b.ready &&
    a.error === b.error &&
    a.sources.length === b.sources.length &&
    a.sources.every((p, i) => {
      const next = b.sources[i];
      return (
        p.peerId === next.peerId &&
        p.revision === next.revision &&
        p.approved === next.approved &&
        p.stream === next.stream
      );
    })
  );
}

function InviteCard({
  invite,
  renew,
  disabled,
}: {
  invite: DirectorInvite;
  renew: () => void;
  disabled: boolean;
}) {
  const [qr, setQr] = useState('');
  const [seconds, tick] = useState(0);
  const target = location.origin + '/camera/join#' + invite.token;
  useEffect(() => {
    let active = true;
    const countdown = () =>
      tick(Math.max(0, Math.ceil((Date.parse(invite.expiresAt) - Date.now()) / 1000)));
    countdown();
    const clock = window.setInterval(countdown, 1000);
    void QRCode.toDataURL(target, { margin: 4, width: 460, errorCorrectionLevel: 'M' }).then(
      (url) => {
        if (active) setQr(url);
      },
      () => {
        if (active) setQr('error');
      },
    );
    return () => {
      active = false;
      window.clearInterval(clock);
    };
  }, [target, invite.expiresAt]);
  return (
    <div className="cam-invite">
      <div className="cam-qr">
        {seconds > 0 && qr !== 'error' ? (
          <>
            {qr && (
              <a
                href={target}
                aria-label="打开手机接入页"
                target="_blank"
                rel="noopener noreferrer"
              >
                <img width="230" height="230" src={qr} alt="手机接入二维码" />
              </a>
            )}
            <b className="cam-led">
              等待扫码　0{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </b>
            <p>请使用手机相机扫码</p>
          </>
        ) : (
          <>
            <b>{qr === 'error' ? '生成二维码失败' : '接入码已过期'}</b>
            <button disabled={disabled} onClick={renew}>
              <RefreshCw size={16} />
              重新生成
            </button>
          </>
        )}
      </div>
      <div>
        <ol>
          <li>
            <strong>扫码核对机位</strong>
            <p>手机与导播电脑接入同一局域网，扫码后用浏览器打开。</p>
          </li>
          <li>
            <strong>横放手机试拍</strong>
            <p>允许相机权限，检查篮筐和人物取景。</p>
          </li>
          <li>
            <strong>导播核对后接入</strong>
            <p>
              {invite.slot === 1
                ? '核对画面和四位码。节目无信号时自动回到 01。'
                : '核对画面与四位核对码，接入后先预选。'}
            </p>
          </li>
        </ol>
        <b>仅本场有效　·　一次使用　·　2 分钟过期</b>
      </div>
    </div>
  );
}

function Review({
  source,
  old,
  seen,
}: {
  source: Source;
  old?: Source;
  seen: (stream: MediaStream) => void;
}) {
  const [quality, detect] = useState('');
  function frame(video: HTMLVideoElement) {
    if (!source.stream) return;
    seen(source.stream);
    detect(resolution(source.stream) || Math.min(video.videoWidth, video.videoHeight) + 'p');
  }
  return (
    <div className="cam-check">
      <div>
        <div className="cam-review-video">
          <CameraFeed stream={source.stream} onFrame={frame} />
          <b>新设备　·　仅导播可见</b>
        </div>
        <div className="cam-review-status">
          <strong>手机　/　视频机位</strong>
          <span className="cam-led">{source.stream ? '已连接' : '正在连接画面…'}</span>
        </div>
        <p>{quality && quality + '　|　'}麦克风已关</p>
      </div>
      <aside>
        <p>请与拍摄人员核对</p>
        <strong>{source.code}</strong>
        <p>当前设备　{old ? '手机 ' + old.code : '未接入'}</p>
        <b>新设备　　手机 {source.code}</b>
        <p>
          {old
            ? '确认后断开原设备并预选新设备。取消将保留原画面。'
            : source.slot === 1
              ? '确认后可作全场主机位。节目没有信号时将自动使用 01。'
              : '确认后仅进入预选，需在导播台手动切换节目画面。'}
        </p>
      </aside>
    </div>
  );
}

function PairDialog({
  options,
  view,
  room,
  close,
  approved,
}: {
  options: Options;
  view: SessionView;
  room: CameraSession;
  close: () => void;
  approved: (id: string) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [invite, setInvite] = useState<DirectorInvite>();
  const [reviewId, review] = useState<string>();
  const [error, report] = useState('');
  const [seen, mark] = useState<MediaStream>();
  const [busy, setBusy] = useState(false);
  const { sources, ready } = view;
  const { main, match, program, preview } = options;
  const ceremony = options.scope === 'ceremony';
  const count = sources.filter((p) => p.approved && p.stream).length + Number(!!main);
  const disabled = busy || !ready;
  const candidate = sources.find((p) => !p.approved && p.peerId === reviewId);
  const slot = candidate?.slot ?? invite?.slot;
  const old = sources.find((p) => p.approved && p.slot === slot);
  const title = candidate ? (old ? '确认更换' : '确认接入') : invite ? '扫码接入' : '手机接入';
  const protectedSlot = slot && liveSlot(options, slot);
  const occupied = slot === 1 && (main || options.inputBusy);

  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal?.();
    return () => dialog.close?.();
  }, []);
  useEffect(() => {
    if (!invite) return;
    const request = sources.find((p) => p.slot === invite.slot && !p.approved);
    if (request) {
      review(request.peerId);
      setInvite(undefined);
    }
  }, [invite, sources]);

  async function perform(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    report('');
    try {
      await operation();
    } catch (problem) {
      report(failure(problem));
    } finally {
      setBusy(false);
    }
  }
  function generate(slot: CameraSlot) {
    void perform(async () => {
      const data = await room.send({ type: 'INVITE', slot });
      setInvite(data?.invite);
    });
  }
  function cancel(dismiss: boolean) {
    void perform(async () => {
      if (invite && ready) await room.send({ type: 'REVOKE', slot: invite.slot });
      setInvite(undefined);
      if (dismiss) close();
    });
  }

  return (
    <dialog
      className="cam-ui cam-modal"
      ref={modal}
      aria-label="手机接入"
      onCancel={(event) => {
        event.preventDefault();
        cancel(true);
      }}
    >
      <header>
        <h2>
          <Smartphone size={30} />
          {title}
          {slot && ' · 0' + slot + ' ' + cameraNames[slot]}
        </h2>
        <button disabled={busy} onClick={() => cancel(true)}>
          <X size={17} />
          关闭
        </button>
      </header>
      <p>
        {candidate
          ? '核对手机显示的四位数字及画面，确认与本场机位一致。'
          : invite
            ? '手机和导播电脑需连接同一局域网。新设备经导播核对并确认前，旧设备继续工作。'
            : count + ' 个机位已在线。更换手机前，现有画面将继续保留。'}
      </p>
      {match && (
        <div className="cam-match">
          <img src="/favicon.svg" alt="" />
          <strong>{match.eventName}</strong>
          <b>{ceremony ? '开幕式现场' : match.homeTeamName + '　VS　' + match.awayTeamName}</b>
          <small>{match.courtName}</small>
        </div>
      )}
      {(error || view.error || occupied) && (
        <p role="alert" className="cam-alert">
          {error || view.error || '请先断开电脑视频采集，再核对 01 号手机。'}
        </p>
      )}
      {candidate ? (
        <Review key={candidate.peerId} source={candidate} old={old} seen={mark} />
      ) : invite ? (
        <InviteCard
          key={invite.token}
          invite={invite}
          renew={() => generate(invite.slot)}
          disabled={disabled || !!occupied || !!protectedSlot}
        />
      ) : (
        <div className="cam-list">
          <div className="cam-head">
            <b>机位</b>
            <b>来源</b>
            <b>状态</b>
            <b>操作</b>
          </div>
          {cameraSlots.map((index) => {
            const connected = sources.find((p) => p.slot === index && p.approved);
            const pending = sources.find((p) => p.slot === index && !p.approved);
            const card = index === 1 && !!main;
            const stream = card ? main : connected?.stream;
            const onAir = index === program;
            const locked = onAir || options.monitor === index;
            return (
              <div className="cam-row" data-camera-slot={index} key={index}>
                <strong>
                  <CameraFeed stream={stream} />0{index} {cameraNames[index]}
                </strong>
                <span>
                  {card ? (
                    <>
                      <Video size={20} />
                      本机采集
                    </>
                  ) : (
                    <>
                      <Smartphone size={19} />
                      手机 {connected?.code}
                    </>
                  )}
                </span>
                <b className={'cam-led ' + (stream ? (onAir ? 'cam-red' : 'cam-green') : '')}>
                  {stream
                    ? onAir
                      ? ceremony
                        ? '输出中'
                        : '直播中'
                      : index === preview
                        ? '预选'
                        : '待命'
                    : connected
                      ? '连接中'
                      : '未连接'}
                </b>
                <div>
                  {pending ? (
                    <button className="cam-go" onClick={() => review(pending.peerId)}>
                      核对申请
                    </button>
                  ) : locked ? (
                    <span>{onAir && !ceremony ? '直播保护中' : '节目保护中'}</span>
                  ) : card ? (
                    <span>已接电脑视频</span>
                  ) : (
                    <>
                      {connected && (
                        <button
                          disabled={disabled}
                          onClick={() => {
                            if (window.confirm('确认解绑 0' + index + ' 机位？此手机将立即断开。'))
                              void perform(async () => {
                                await room.send(peerAction('REMOVE', connected));
                              });
                          }}
                        >
                          解绑
                        </button>
                      )}
                      <button
                        disabled={disabled}
                        className="cam-go"
                        onClick={() => generate(index)}
                      >
                        {connected ? '更换设备' : '生成接入码'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <footer>
        {candidate ? (
          <>
            <button
              className="cam-danger"
              disabled={disabled}
              onClick={() =>
                void perform(async () => {
                  await room.send(peerAction('REJECT', candidate));
                  review(undefined);
                })
              }
            >
              拒绝申请
            </button>
            <button disabled={busy} onClick={() => review(undefined)}>
              返回机位列表
            </button>
            <button
              disabled={
                disabled ||
                !!occupied ||
                !candidate.stream ||
                candidate.stream !== seen ||
                !!protectedSlot
              }
              className="cam-go"
              onClick={() =>
                void perform(async () => {
                  const result = await room.send(peerAction('APPROVE', candidate));
                  if (result?.peers.some((p) => p.peerId === candidate.peerId && p.approved)) {
                    approved(candidate.peerId);
                    close();
                  }
                })
              }
            >
              <Check size={18} />
              {protectedSlot
                ? '请先切走节目'
                : old
                  ? '确认更换并预选'
                  : slot === 1
                    ? '确认接入主机位'
                    : '确认接入并预选'}
            </button>
          </>
        ) : invite ? (
          <>
            <button disabled={busy} onClick={() => cancel(false)}>
              撤销并返回
            </button>
            <button
              disabled={disabled || !!occupied || !!protectedSlot}
              onClick={() => generate(invite.slot)}
            >
              刷新接入码
            </button>
          </>
        ) : (
          <button className="cam-go" disabled={busy} onClick={close}>
            回到导播台
          </button>
        )}
      </footer>
    </dialog>
  );
}
