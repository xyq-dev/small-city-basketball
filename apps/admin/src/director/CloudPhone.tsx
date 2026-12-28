import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Mic, MicOff, Video } from 'lucide-react';
import type { CloudCamera, CloudCameraCommand } from '@small-city-basketball/contracts';
import { ApiError, createApiClient } from '../api/client';
import { CameraFeed } from './camera-phone';
import { failure, post, stopCapture } from './camera-rtc';
import { CloudRoom, labels } from './cloud-rtc';
import './cloud.css';

const client = createApiClient();
async function send(body: CloudCameraCommand) {
  return (
    await client.request<CloudCamera>(
      '/v1/cloud-director/camera',
      post(body, body.type === 'LEAVE'),
    )
  ).data;
}
function leave(token: string) {
  void send({ token, type: 'LEAVE' }).catch(() => {});
}

// The phone's device token and heartbeat are independent of the director's tab.
class PhoneSession {
  private room?: CloudRoom;
  private timer?: number;
  private stopped = false;
  private published = false;
  private pendingAck = false;
  private connected = false;
  private lastSuccess = Date.now();
  private lastAttempt = 0;

  constructor(
    private token: string,
    private source: MediaStream,
    private update: (snapshot: CloudCamera, status: string) => void,
    private end: (reason: string) => void,
    private updateError: () => void,
  ) {}

  private retry() {
    this.room?.close();
    this.room = undefined;
    this.published = false;
    this.pendingAck = false;
    this.connected = false;
  }
  private async enter() {
    const { ticket } = await send({ type: 'TICKET', token: this.token });
    if (this.stopped) return;
    if (!ticket) throw Error('missing ticket');
    this.lastAttempt = Date.now();
    const room: CloudRoom = new CloudRoom({
      source: this.source,
      disconnected: () => {
        if (room === this.room) this.retry();
      },
      onAir: (active) => {
        if (room === this.room) {
          if (!this.published && active) this.pendingAck = true;
          this.published = active;
        }
      },
    });
    this.room = room;
    void room
      .connect(ticket)
      .then(() => {
        if (room === this.room) {
          this.connected = true;
          this.pendingAck = true;
        }
      })
      .catch(() => {
        if (room === this.room) this.retry();
      });
  }

  async poll() {
    if (this.stopped) return;
    try {
      const acknowledge = this.connected && this.published && this.pendingAck;
      const current = this.room;
      const snap = await send(
        acknowledge
          ? {
              type: 'PUBLISH',
              token: this.token,
              audio: this.source.getAudioTracks().some((t) => t.readyState === 'live'),
            }
          : {
              type: 'POLL',
              token: this.token,
              publishing: this.lastAttempt ? this.published : undefined,
            },
      );
      if (this.stopped) return;
      if (acknowledge && current === this.room) this.pendingAck = false;
      if (snap.state === 'REJECTED' || snap.state === 'ENDED') {
        this.end(
          snap.state === 'REJECTED' ? '导播未通过申请，请重新扫码' : '本机位已结束，请重新扫码',
        );
        return;
      }
      this.lastSuccess = Date.now();
      const approved = snap.state === 'APPROVED' || snap.state === 'ONLINE';
      if (approved && !this.published && Date.now() - this.lastAttempt > 16000) this.retry();
      if (approved && !this.room) await this.enter();
      if (!this.stopped)
        this.update(
          snap,
          approved && (!this.published || snap.state !== 'ONLINE')
            ? '正在连接腾讯云，请保持前台…'
            : '',
        );
    } catch (e) {
      if (this.stopped) return;
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
        this.end(failure(e));
        return;
      }
      if (Date.now() - this.lastSuccess > 21000) {
        this.end('连接超时，已停止回传，请重新扫码');
        return;
      }
      this.updateError();
    }
    if (!this.stopped)
      this.timer = window.setTimeout(() => void this.poll(), this.pendingAck ? 900 : 2600);
  }

  close() {
    if (this.stopped) return;
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.retry();
    leave(this.token);
  }
}

export default function CloudPhone() {
  const [invite] = useState(() => window.location.hash.slice(1));
  const [info, setInfo] = useState<CloudCamera>();
  const [source, setSource] = useState<MediaStream>();
  const [error, setError] = useState('');
  const [terminal, setTerminal] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [mic, setMic] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const generation = useRef(0);
  const camera = useRef<MediaStream | undefined>(undefined);
  const session = useRef<PhoneSession | undefined>(undefined);
  const release = useCallback(() => {
    generation.current++;
    session.current?.close();
    session.current = undefined;
    stopCapture(camera.current);
    camera.current = undefined;
  }, []);
  const end = useCallback(
    (reason: string) => {
      release();
      setSource(undefined);
      setTerminal(reason);
    },
    [release],
  );

  useLayoutEffect(() => {
    window.history.replaceState(history.state, '', location.pathname);
    const onHide = () => end('已离开机位，重新加入请再次扫码。');
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      release();
    };
  }, [release, end]);
  useEffect(() => {
    if (!/^[\w-]{43}$/.test(invite)) {
      end('邀请无效，请重新扫码');
      return;
    }
    let active = true;
    void send({ type: 'INSPECT', token: invite })
      .then((data) => {
        if (active) setInfo(data);
      })
      .catch((e) => {
        if (active) end(failure(e));
      });
    return () => {
      active = false;
    };
  }, [invite, end]);

  useEffect(() => {
    if (!source || !navigator.wakeLock) return;
    let live = true;
    let lock: WakeLockSentinel | undefined;
    async function stayAwake() {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      const next = await navigator.wakeLock.request('screen').catch(() => undefined);
      if (live) lock = next;
      else void next?.release();
    }
    void stayAwake();
    document.addEventListener('visibilitychange', stayAwake);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', stayAwake);
      void lock?.release();
    };
  }, [source]);

  async function preview() {
    if (!info || busy) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      setError('请通过 HTTPS 在支持相机和 WebRTC 的浏览器中打开');
      return;
    }
    const id = ++generation.current;
    setError('');
    setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: info.slot === 1 && mic,
      });
      if (generation.current !== id) {
        stopCapture(stream);
        return;
      }
      camera.current = stream;
      for (const track of stream.getTracks())
        track.onended = () => {
          if (id === generation.current) end('相机或麦克风已关闭，请重新扫码');
        };
      setSource(stream);
    } catch {
      if (id === generation.current) setError('无法试拍，请检查相机、麦克风权限后重试。');
    } finally {
      if (generation.current === id) setBusy(false);
    }
  }

  async function submit() {
    if (!source || busy || session.current) return;
    const id = generation.current;
    setError('');
    setBusy(true);
    try {
      const { token, ...snap } = await send({ type: 'JOIN', token: invite });
      if (!token) throw Error('join');
      if (generation.current !== id) {
        leave(token);
        return;
      }
      setInfo(snap);
      const call = new PhoneSession(
        token,
        source,
        (data, text) => {
          setInfo(data);
          setStatus(text);
        },
        end,
        () => setStatus('网络不稳定，正在重试…'),
      );
      session.current = call;

      void call.poll();
    } catch (e) {
      if (generation.current === id) end(failure(e));
    } finally {
      if (generation.current === id) setBusy(false);
    }
  }

  const pending = info?.state === 'PENDING';
  const local = info?.state === 'INVITED';
  const view = source && local;
  const audio = !!source?.getAudioTracks().length;
  const lens = source?.getVideoTracks()[0]?.getSettings().facingMode;
  return (
    <main className="cc-phone">
      <header>
        <strong>
          <img alt="" src="/favicon.svg" />
          小城市篮球
        </strong>
        <span>云端测试</span>
        {info && (
          <div>
            {info.match.eventName}　/　{info.match.homeTeamName} vs {info.match.awayTeamName}
          </div>
        )}
      </header>
      <section>
        {terminal ? (
          <h1 role="alert">{terminal}</h1>
        ) : !info ? (
          <p role="status">正在核对邀请…</p>
        ) : (
          <>
            <h1>
              {!source
                ? '允许相机访问'
                : view
                  ? '确认取景'
                  : pending
                    ? '等待导播确认'
                    : status
                      ? '正在连接'
                      : info.program
                        ? '节目机位'
                        : '机位监看'}
            </h1>
            <p role="status">
              {status ||
                (!source
                  ? '请核对比赛和机位，仅在本机试拍。'
                  : view
                    ? '请横握手机，保持镜头稳定。'
                    : pending
                      ? '向现场导播出示下方核对码。'
                      : '请保持手机亮屏，勿切换应用或锁屏。')}
            </p>
            <div className="cc-phone-frame">
              {source ? <CameraFeed stream={source} /> : <Video size={48} />}
              <strong>
                0{info.slot}　{labels[info.slot]}
              </strong>
              <span>{audio ? <Mic size={18} /> : <MicOff size={18} />}</span>
              <b>{local || pending ? '本机预览' : status ? '连接中' : '正在回传'}</b>
            </div>
            <div className="cc-phone-row">
              {pending ? (
                <>
                  <strong>本场核对码</strong>
                  <output>{info.code}</output>
                </>
              ) : (
                <>
                  <strong>
                    {source
                      ? (lens === 'user'
                          ? '前置相机'
                          : lens === 'environment'
                            ? '后置相机'
                            : '摄像头') +
                        '　·　' +
                        (audio ? '现场声开启' : '麦克风关闭')
                      : '后置相机　·　横屏'}
                  </strong>
                  <p>
                    {view
                      ? '如画面过暗，请先调整场地灯光。'
                      : local
                        ? '确认权限后再开始本机取景。'
                        : '回传经腾讯云中转，退出只断开本机。'}
                  </p>
                </>
              )}
            </div>
            {!source && info.slot === 1 && (
              <label className="cc-phone-row">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={mic}
                  onChange={(e) => setMic(e.target.checked)}
                />{' '}
                同时采集现场声（仅主机位）
              </label>
            )}
            {(local || pending) && (
              <div className="cc-phone-row">
                <strong>准备接入 0{info.slot} 号机位</strong>
                <p>导播批准后回传腾讯云，可能产生费用。</p>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            <footer>
              {local ? (
                <>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => void (source ? submit() : preview())}
                  >
                    {busy ? '请稍候…' : source ? '发送接入申请' : '允许相机并试拍'}
                  </button>
                  {source && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        release();
                        setSource(undefined);
                      }}
                    >
                      返回
                    </button>
                  )}
                </>
              ) : confirm ? (
                <>
                  <p>退出将中断本机回传，请先通知导播切换画面。</p>
                  <button className="danger" onClick={() => end('已离开机位')}>
                    确认退出
                  </button>
                  <button onClick={() => setConfirm(false)}>继续拍摄</button>
                </>
              ) : (
                <button onClick={() => (pending ? end('已取消申请') : setConfirm(true))}>
                  {pending ? '取消申请' : '退出机位'}
                </button>
              )}
            </footer>
          </>
        )}
      </section>
    </main>
  );
}
