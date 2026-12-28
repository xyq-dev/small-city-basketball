import { useEffect, useRef, useState, type RefObject, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Info,
  LockKeyhole,
  Mic,
  Monitor,
  Radio,
  RefreshCw,
  Settings,
  Volume2,
} from 'lucide-react';
import type { ApiClient } from '../api/client';
import { sameRelayProtocol } from '../api/channelProfile';
import { CameraFeed } from './camera-phone';
import { cameras, type Studio } from './studio';
import type { useProgram } from './program';
import { useOutputWindow } from './output-window';
import { Preview, PlatformTitle } from './platform-preview';
import { WechatPush } from './wechat-push';
import logo from './platform-assets/logo.png';
import windows from './platform-assets/windows.svg';
import online from './platform-assets/online.svg';
import waiting from './platform-assets/waiting.svg';
import scanWait from './platform-assets/scan-wait.svg';
import wxSample from './platform-assets/wx-sample.svg';
import dySample from './platform-assets/dy-sample.svg';
import wechat from './platform-assets/wechat.svg';
import dyCenter from './platform-assets/dy-sample-icon.svg';
import dyCenterBack from './platform-assets/dy-sample-bg.svg';
import './dual-platform.css';

type Lane = 'dy' | 'wx';
type Canvas = RefObject<HTMLCanvasElement | null>;
export type Program = ReturnType<typeof useProgram>;
const official = { dy: 'https://streamingtool.douyin.com/', wx: 'https://channels.weixin.qq.com/' };
const names = { dy: '抖音直播伴侣', wx: '视频号助手' };

export function useDualPlatform(studio: Studio, program: Program, authorized: boolean) {
  const output = useOutputWindow(studio);
  const [captureChecked, checkCapture] = useState(false);
  const [douyin, confirmDy] = useState(false);
  const [wechatStarted, setWechatStarted] = useState(false);
  const [ack, remember] = useState('');
  const [trouble, help] = useState<Lane | null>(null);
  const session = program.session;
  const wechatChannel = program.workspace?.channels.find(
    (c) =>
      c.matchId === program.workspace?.match.id && c.platform === 'WECHAT_CHANNELS' && !c.revoked,
  );
  const target = session?.targets.find(
    (t) => t.channelId === wechatChannel?.id && t.platform === 'WECHAT_CHANNELS',
  );
  // The local marks never change the authoritative public platform state.
  const identity =
    authorized &&
    program.live &&
    session?.leaseOwned &&
    session.targets.length === 1 &&
    target?.state === 'CONNECTED' &&
    sameRelayProtocol(target.protocol, wechatChannel?.protocol)
      ? [
          session.id,
          session.sourceEpoch,
          target.channelId,
          target.epoch,
          target.protocol ?? 'rtmps',
        ].join('/')
      : '';
  const close = output.close;
  useEffect(() => {
    if (!authorized) {
      close();
      setWechatStarted(false);
      help(null);
    }
    if (!output.active || !authorized) {
      checkCapture(false);
      confirmDy(false);
    }
  }, [authorized, output.active, close]);
  useEffect(() => {
    remember('');
  }, [identity]);
  const dy = authorized && output.active && douyin;
  const wx = !!identity && identity === ack;
  return {
    authorized,
    dy,
    wx,
    count: Number(dy) + Number(wx),
    target,
    wechatChannel,
    output,
    captureChecked,
    checkCapture,
    confirmDy,
    wechatStarted,
    setWechatStarted,
    confirmWx: (value: boolean) => remember(value ? identity : ''),
    trouble,
    help,
  };
}
export type Platforms = ReturnType<typeof useDualPlatform>;
type Props = {
  client: ApiClient;
  orgId: string;
  studio: Studio;
  program: Program;
  dual: Platforms;
  canvas: Canvas;
  streams: Partial<Record<number, MediaStream>>;
  synced: boolean;
  audio: boolean;
  close: () => void;
  settings: () => void;
};
function MonitorPanel({ canvas, studio, streams, synced, audio, dual, settings }: Props) {
  return (
    <div className="dp-box dp-monitor">
      <div className="dp-between">
        <b>节目输出 PGM</b>
        <span>1080p · 30 fps</span>
      </div>
      <button
        aria-label="在独立窗口查看节目"
        disabled={!!studio.program && !dual.authorized}
        onClick={studio.program ? dual.output.open : settings}
        className="dp-screen"
      >
        <Preview canvas={canvas} />
        {!studio.program && <small>接入主机位</small>}
      </button>
      <div className="dp-between">
        <strong>机位监看</strong>
        <span className="dp-success">
          <img src={online} alt="" />
          {studio.ready.length}/4 在线
        </span>
      </div>
      <div className="dp-sources">
        {cameras.slice(1).map((cam, index) => {
          const id = index + 1;
          return (
            <div key={cam} className={studio.program === id ? 'dp-pgm' : ''}>
              {streams[id] ? <CameraFeed stream={streams[id]} /> : <span>等待接入</span>}
              <b>
                0{id}　{cam}
              </b>
            </div>
          );
        })}
      </div>
      <div className="dp-sound">
        {(['mic', 'field'] as const).map((bus) => (
          <div key={bus}>
            {bus === 'mic' ? <Mic /> : <Volume2 />}
            <b>{bus === 'mic' ? '解说' : '现场声'}</b>
            <div
              role="meter"
              aria-label={bus === 'mic' ? '解说电平' : '现场声电平'}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(studio.audio.level[bus] * 100)}
            >
              <i
                style={{ clipPath: 'inset(0 ' + (1 - studio.audio.level[bus]) * 100 + '% 0 0)' }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="dp-flags">
        {[synced ? '比分已同步' : '等待比分同步', audio ? '音源已接入' : '未接入音源'].map(
          (s, i) => (
            <span key={s}>
              {(i === 0 ? synced : audio) ? <Check /> : <Info />}
              {s}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
function OfficialLink({ lane, children }: { lane: Lane; children: ReactNode }) {
  return (
    <a
      href={official[lane]}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={'打开' + names[lane] + (lane === 'dy' ? '官网' : '')}
    >
      {children}
    </a>
  );
}
function Login({ lane }: { lane: Lane }) {
  const dy = lane === 'dy';
  return (
    <div className="dp-login">
      <PlatformTitle lane={lane}>{dy ? '抖音' : '微信'}扫码登录</PlatformTitle>
      <OfficialLink lane={lane}>
        <span className="dp-code" aria-hidden="true">
          <img src={dy ? dySample : wxSample} alt="" />
          <span className={dy ? 'dp-symbol' : 'dp-symbol dp-wx-mark'}>
            {dy && <img src={dyCenterBack} alt="" />}
            <img src={dy ? dyCenter : wechat} alt="" />
          </span>
          <b>示意图 · 请在官方窗口扫码</b>
        </span>
        <strong>
          <img alt="" src={scanWait} />
          {dy ? '打开直播伴侣官网' : '打开视频号助手'}
          <ArrowUpRight />
        </strong>
      </OfficialLink>
      <p>{dy ? '在电脑启动直播伴侣，用抖音扫码登录' : '用微信扫码登录助手，选择本届视频号'}</p>
      <div className="dp-steps">
        <div>
          <b>2</b>
          <div>
            <strong>{dy ? '采集节目窗口' : '配置视频号推流'}</strong>
            <p>
              {dy ? '添加素材 → 窗口采集 → 节目输出 PGM' : '创建推流直播，回导播台选模板并填密钥'}
            </p>
          </div>
        </div>
        <div>
          <b>3</b>
          <div>
            <strong>{dy ? '在直播伴侣确认开播' : '在视频号助手确认开播'}</strong>
            <p>
              {dy ? '预览画面和声音后，点击「开始直播」' : '导播台推流后，返回助手点击「开始直播」'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
function Help({ lane, dual }: { lane: Lane; dual: Platforms }) {
  const dy = lane === 'dy';
  return (
    <>
      <div className="dp-content">
        <PlatformTitle lane={lane}>{names[lane]}</PlatformTitle>
        <h3>{dy ? '窗口采集排障' : '推流排障'}</h3>
        <p className="dp-alert">请先检查官方窗口，避免重复开播。</p>
        <p>1　登录码过期时，请在官方窗口刷新扫码并核对本场账号和开播权限。</p>
        <p>
          {dy
            ? '2　确保节目窗口可见，检查系统屏幕录制权限，再选择「节目输出 PGM」。'
            : '2　核对本届地址模板和当场密钥。无推流权限时，需向平台申请。'}
        </p>
        <p>
          {dy
            ? '3　核对预览和声源，避免重复采集。'
            : '3　连接中断时，先查询任务。确认旧任务已结束后，再更新凭据或重新推流。'}
        </p>
        <small>打开排障指引不会改变确认记录。</small>
      </div>
      <button className="dp-action" onClick={() => dual.help(null)}>
        返回当前步骤
      </button>
    </>
  );
}
function Douyin({ canvas, dual, settings, studio, program }: Props) {
  const { output, dy, captureChecked } = dual;
  if (!output.active)
    return (
      <>
        <Login lane="dy" />
        <button
          className="dp-action"
          disabled={!program.ready || !dual.authorized}
          onClick={output.open}
        >
          <ArrowUpRight />
          打开独立节目窗口
        </button>
      </>
    );
  return (
    <>
      <div className="dp-content">
        <PlatformTitle lane="dy">
          抖音直播伴侣<span>{dy ? '已确认' : '窗口采集'}</span>
        </PlatformTitle>
        <h3>{dy ? '抖音已人工确认' : captureChecked ? '回到直播伴侣开播' : '设置窗口采集'}</h3>
        <p>
          {dy
            ? '撤销只更正本次记录，不会结束官方直播。'
            : captureChecked
              ? '在伴侣点击「开始直播」，用观众端复核画面和声音。'
              : '扫码登录后，添加素材 → 窗口采集 → 节目输出 PGM'}
        </p>
        <button className="dp-preview" onClick={output.open} aria-label="聚焦节目窗口">
          <Preview canvas={canvas} />
        </button>
        <div className="dp-tools">
          <button onClick={output.toggleAudio}>
            {output.muted ? '开启窗口声音' : '静音节目窗口'}
          </button>
          <button onClick={settings}>音源设置</button>
          <button
            onClick={() => {
              if (window.confirm('请先在直播伴侣结束直播。确认关闭独立窗口？')) output.close();
            }}
          >
            关闭窗口
          </button>
        </div>
        <small>
          {studio.ads.slot && !program.live && !dy
            ? '请先撤下预演广告，再核对画面。'
            : output.muted
              ? '节目窗口静音。请另接伴侣音源，或开启窗口声音后采集系统音频。'
              : '已播放主混音。请勿重复采集，注意避免现场回声。'}
        </small>
      </div>
      <button
        className={'dp-action' + (dy ? ' dp-undo' : '')}
        disabled={!studio.program || (!dy && !!studio.ads.slot && !program.live)}
        title={studio.ads.slot && !program.live ? '请先撤下预演广告' : undefined}
        onClick={() => {
          if (!captureChecked) dual.checkCapture(true);
          else dual.confirmDy(!dy);
        }}
      >
        {captureChecked ? <Check /> : <Monitor />}
        {dy ? '撤销抖音确认' : captureChecked ? '我已在抖音确认开播' : '已扫码并核对采集与声音'}
      </button>
    </>
  );
}
export function DualPlatform(props: Props) {
  const { dual, program, close, settings } = props;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const match = program.workspace?.match;
  const notice =
    dual.output.error ||
    program.error ||
    (!program.ready && !program.session ? '请先接入节目源并等待本场导播就绪' : '');
  return (
    <dialog ref={ref} aria-label="双平台扫码开播" className="dp-dialog" onCancel={close}>
      <div className="dp-desk">
        <div className="dp-top">
          <div>
            <img src={logo} alt="" />
            小城市篮球<span>多角度导播台</span>
          </div>
          <button onClick={close} title="返回导播台核对比赛">
            <span>
              {match
                ? match.eventName + ' · ' + match.homeTeamName + ' vs ' + match.awayTeamName
                : '读取本场比赛…'}
            </span>
            <ChevronDown />
          </button>
          <div>
            <img src={dual.count === 2 ? online : waiting} alt="" />
            {dual.count
              ? '已确认 ' + dual.count + ' / 2'
              : program.session || dual.output.active
                ? '待确认'
                : '未开播'}
            <button onClick={settings} aria-label="采集与声音设置">
              <Settings />
            </button>
          </div>
        </div>
        <div className="dp-sub">
          <button onClick={close}>
            <ArrowLeft />
            返回导播台
          </button>
          <h2>双平台扫码开播</h2>
          <span>
            <LockKeyhole />
            登录与开播均在官方窗口完成
          </span>
        </div>
        <div className="dp-main">
          <MonitorPanel {...props} />
          {(['dy', 'wx'] as const).map((lane) => (
            <section key={lane} aria-label={names[lane]} className={'dp-box dp-lane dp-' + lane}>
              <div className="dp-window">
                <img src={windows} alt="" />
                <OfficialLink lane={lane}>
                  {names[lane]}
                  <ArrowUpRight />
                </OfficialLink>
              </div>
              {dual.trouble === lane ? (
                <Help lane={lane} dual={dual} />
              ) : lane === 'dy' ? (
                <Douyin {...props} />
              ) : !dual.wechatStarted && !program.session ? (
                <>
                  <Login lane="wx" />
                  <button
                    className="dp-action"
                    disabled={!match}
                    onClick={() => dual.setWechatStarted(true)}
                  >
                    <Radio />
                    设置视频号推流
                  </button>
                </>
              ) : (
                <WechatPush {...props} />
              )}
            </section>
          ))}
        </div>
        <div className="dp-footer">
          <span role={notice ? 'alert' : 'status'}>
            <Info />
            {notice || '两个平台分别开播，导播台只记录人工确认。'}
          </span>
          <button onClick={() => dual.help(dual.trouble === 'dy' ? null : 'dy')}>
            <RefreshCw />
            抖音排障
          </button>
          <button onClick={() => dual.help(dual.trouble === 'wx' ? null : 'wx')}>
            <RefreshCw />
            视频号排障
          </button>
          <strong aria-live="polite">
            已确认开播　<b>{dual.count}</b> / 2
          </strong>
        </div>
      </div>
    </dialog>
  );
}
