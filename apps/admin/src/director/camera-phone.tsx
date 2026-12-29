import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, MicOff, Radio, ShieldCheck, Smartphone } from 'lucide-react';
import type { CameraSnapshot } from '@small-city-basketball/contracts';
import { CameraCall } from './camera-call';
import { cameraNames, failure, resolution, sendCamera, stopCapture } from './camera-rtc';

export function CameraFeed({
  stream,
  onFrame,
}: {
  stream?: MediaStream;
  onFrame?: (video: HTMLVideoElement) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const player = ref.current!;
    player.srcObject = stream ?? null;
    return () => {
      player.srcObject = null;
    };
  }, [stream]);
  function update(video: HTMLVideoElement) {
    if (video.srcObject === stream && video.videoWidth && video.readyState >= 2) onFrame?.(video);
  }
  return (
    <video
      ref={ref}
      muted
      playsInline
      autoPlay
      disablePictureInPicture
      onLoadedData={(e) => update(e.currentTarget)}
      onResize={(e) => update(e.currentTarget)}
    />
  );
}

const isCeremony = (match: CameraSnapshot['match']) =>
  match.homeTeamName === '开幕式' && match.awayTeamName === '现场';

const states = {
  INVITED: ['本机试拍', '未发送画面'],
  PENDING: ['等待导播确认', '仅导播可见'],
  READY: ['已接入 · 待命', '请保持横屏，等待导播预选'],
  PREVIEW: ['导播已预选', '即将使用本机画面，请保持横屏'],
  PROGRAM: ['正在直播', '本机画面已进入节目，请保持横屏'],
  REJECTED: ['申请未通过', '已停止发送画面'],
  ENDED: ['已断开', '已停止发送画面'],
} as const;

function RecordView({
  snapshot,
  source,
  status,
  submit,
  exit,
}: {
  snapshot: CameraSnapshot;
  source: MediaStream;
  status: string;
  submit: () => void;
  exit: () => void;
}) {
  const { state, slot, match, code } = snapshot;
  const [confirm, setConfirm] = useState(false);
  const local = state === 'INVITED';
  const ceremony = isCeremony(match);
  const pending = state === 'PENDING';
  const settings = source.getVideoTracks()[0].getSettings();
  const lens =
    settings.facingMode === 'user'
      ? '前置镜头'
      : settings.facingMode === 'environment'
        ? '后置镜头'
        : '摄像头';
  return (
    <main className="cam-ui cam-stage" data-state={status ? 'CONNECTING' : state}>
      <CameraFeed stream={source} />
      {local && <div className="cam-grid" />}
      <header>
        <b>0{slot}</b>
        <strong>{cameraNames[slot]}</strong>
        <span>{ceremony ? '开幕式现场' : match.homeTeamName + ' vs ' + match.awayTeamName}</span>
        <small>
          {resolution(source)} <MicOff size={17} />
          {!local && !status && <Radio size={18} />}
        </small>
      </header>
      {pending && (
        <div className="cam-match-code">
          核对码 <b>{code}</b>
        </div>
      )}
      <footer>
        <div role="status">
          <strong className="cam-led">
            {status || (ceremony && state === 'PROGRAM' ? '节目输出中' : states[state][0])}
          </strong>
          {local && !status ? (
            <p>
              {states[state][1]} · {lens} · 麦克风已关
            </p>
          ) : (
            <p>
              {pending && '核对码 ' + code + ' · '}
              {status ? '请保持页面打开' : states[state][1]}
            </p>
          )}
          <p className="cam-rotate">请将手机横放，保持页面在前台</p>
        </div>
        {local || pending ? (
          <button onClick={exit}>{pending || status ? '取消申请' : '返回'}</button>
        ) : (
          <button onClick={() => setConfirm(true)}>
            {state === 'PROGRAM' ? '申请退出' : '退出机位'}
          </button>
        )}
        {local && (
          <button className="cam-go" onClick={submit} disabled={!!status}>
            提交给导播
          </button>
        )}
      </footer>
      {confirm && (
        <div role="alertdialog" aria-label="确认退出机位" className="cam-confirm">
          <div>
            <h2>
              {state === 'PROGRAM'
                ? ceremony
                  ? '本机正在输出，请先联系导播切换机位'
                  : '本机正在直播，请先联系导播切换机位'
                : '确定退出机位？'}
            </h2>
            <p>确认后将立即停止发送画面。如需再次接入，请重新扫码。</p>
            <button onClick={() => setConfirm(false)}>继续拍摄</button>
            <button className="cam-danger" onClick={exit}>
              确认退出
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export default function CameraJoinPage() {
  const [invite] = useState(() => location.hash.slice(1));
  const [snapshot, setSnapshot] = useState<CameraSnapshot>();
  const [source, setSource] = useState<MediaStream>();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [terminal, setTerminal] = useState('');
  const call = useRef<CameraCall | undefined>(undefined);
  const capture = useRef<MediaStream | undefined>(undefined);
  const generation = useRef(0);

  const stop = useCallback(() => {
    generation.current++;
    call.current?.close();
    call.current = undefined;
    stopCapture(capture.current);
    capture.current = undefined;
  }, []);
  const end = useCallback(
    (message: string) => {
      stop();
      setTerminal(message);
      setSource(undefined);
    },
    [stop],
  );

  useLayoutEffect(() => {
    history.replaceState(history.state, '', location.pathname + location.search);
    const onHide = () => end('机位已退出');
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      stop();
    };
  }, [end, stop]);

  useEffect(() => {
    let active = true;
    if (!/^[\w-]{43}$/.test(invite)) setTerminal('接入码无效，请重新扫码');
    else {
      void sendCamera({ type: 'INSPECT', token: invite }).then(
        (info) => {
          if (active) setSnapshot(info);
        },
        (error) => {
          if (active) setTerminal(failure(error));
        },
      );
    }
    return () => {
      active = false;
    };
  }, [invite]);

  useEffect(() => {
    if (!source || !navigator.wakeLock) return;
    let active = true;
    let lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      const next = await navigator.wakeLock.request('screen').catch(() => undefined);
      if (!active) void next?.release();
      else lock = next;
    }
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [source]);

  async function preview() {
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      setProblem('请使用支持相机和 WebRTC 的浏览器，通过 HTTPS 打开此页。');
      return;
    }
    setBusy(true);
    setProblem('');
    const id = ++generation.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
      if (id !== generation.current) {
        stopCapture(stream);
        return;
      }
      capture.current = stream;
      stream.getVideoTracks()[0].onended = () => {
        if (id === generation.current) end('摄像头已关闭，机位连接结束');
      };
      setSource(stream);
    } catch {
      if (id === generation.current)
        setProblem('无法打开摄像头。请允许相机权限，并关闭其他正在使用摄像头的应用后重试。');
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }

  function submit() {
    if (call.current || !source) return;
    call.current = new CameraCall(
      source,
      (text, info) => {
        if (info) setSnapshot(info);
        setStatus(text);
      },
      end,
    );
    void call.current.run(invite);
  }

  const ceremony = snapshot && isCeremony(snapshot.match);
  if (source && snapshot)
    return (
      <RecordView
        source={source}
        snapshot={snapshot}
        status={status}
        submit={submit}
        exit={() => {
          if (call.current) end('机位已退出');
          else {
            stop();
            setSource(undefined);
          }
        }}
      />
    );

  return (
    <main className="cam-ui cam-phone">
      <header>
        <img src="/favicon.svg" alt="" />
        <b>小城市篮球</b>
        <span>手机机位</span>
        <Smartphone size={19} />
      </header>
      <div className="cam-join">
        <div className="cam-steps">
          <b>01 核对场次</b>
          <b>02 试拍</b>
          <b>03 接入</b>
        </div>
        {terminal ? (
          <div role="status">
            <h1>{terminal}</h1>
            <p>如需接入，请向导播获取新的接入码。</p>
          </div>
        ) : !snapshot ? (
          <p role="status">正在核对接入码…</p>
        ) : (
          <>
            <h1>确认接入机位</h1>
            <p>{ceremony ? '请核对开幕式所属赛事和机位编号。' : '请核对赛事、对阵和机位编号。'}</p>
            <section className="cam-event">
              <span>{snapshot.match.eventName}</span>
              <div>
                <strong>
                  {ceremony
                    ? '开幕式现场'
                    : snapshot.match.homeTeamName + '　VS　' + snapshot.match.awayTeamName}
                </strong>
                <small>{snapshot.match.courtName}</small>
              </div>
            </section>
            <section className="cam-slot">
              <b>0{snapshot.slot}</b>
              <div>
                <strong>{cameraNames[snapshot.slot]}</strong>
                <p>手机机位　·　后置摄像头</p>
              </div>
              <Smartphone size={24} />
            </section>
            <aside>
              <ShieldCheck size={22} />
              <div>
                <b>本机只向本场导播提供画面</b>
                <p>麦克风已关闭。试拍仅自己可见，提交并经导播确认后才可被选用。</p>
              </div>
            </aside>
            {problem && (
              <p className="cam-alert" role="alert">
                {problem}
              </p>
            )}
            <button className="cam-go" onClick={preview} disabled={busy}>
              <Camera size={21} />
              {busy ? '等待相机授权' : '确认场次，开始试拍'}
            </button>
            <button onClick={() => end('已退出接入')}>机位不对，退出</button>
          </>
        )}
      </div>
    </main>
  );
}
