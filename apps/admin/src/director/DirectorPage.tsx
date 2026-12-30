import { lazy, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Check, ChevronDown, Grid2X2 } from 'lucide-react';
import type { ApiClient } from '../api/client';
import { useCameras } from './camera';
import { Monitors, useSwitchboard } from './Switchboard';
import { DualPlatform, useDualPlatform } from './dual-platform';
import { useProgram } from './program';
import { useData, Sound } from './sources';
import { AdPanel, Popup } from './AdPanel';
import { useReplay } from './replay';
import './director.css';
import { activeAudio, type BroadcastPanel } from './broadcast';
import { BroadcastControls } from './BroadcastControls';
import { PlatformTitle } from './platform-preview';

const CloudDirector = lazy(() => import('./CloudDirector'));

type Props = { client: ApiClient; orgId: string };
const status = {
  IDLE: '待推流',
  CONNECTED: '推流已连接',
  STARTING: '连接中',
  FAILED: '推流失败',
  STOPPING: '停止中',
  STOPPED: '已停止',
  UNKNOWN: '待核对',
};
function Desk({ client, orgId, matchId }: Props & { matchId: string }) {
  const board = useSwitchboard();
  const { studio, inputs, canvas, pending, update } = board;
  const [keys, help] = useState(false);
  useData(studio, client, orgId, matchId);
  const [room, roomReady] = useState(false);
  const [platformsOpen, showPlatforms] = useState(false);
  const [panel, show] = useState<BroadcastPanel>(null);
  const openPlatforms = () => {
    show(null);
    showPlatforms(true);
  };
  const review = (action: BroadcastPanel) => {
    showPlatforms(false);
    show(action);
  };
  const sound =
    activeAudio(inputs.streams.field, studio.audio.gains.field) ||
    activeAudio(inputs.streams.mic, studio.audio.gains.mic);
  const program = useProgram({
    monitoring: platformsOpen || !!panel,
    review,
    api: client,
    orgId,
    matchId,
    ready: room && !!studio.program,
    getStream: () => {
      if (studio.ads.slot && (!studio.live || studio.ads.slot.liveAt === null))
        throw Error('请先撤下预演广告');
      return studio.capture();
    },
  });
  const match = program.workspace?.match;
  // The director heartbeat validates this match and role every second, independently of cloud upload.
  const dual = useDualPlatform(
    studio,
    program,
    room && program.workspace?.capabilities.canExecute !== false,
  );
  const onAir = program.live || dual.dy || dual.localWechat;
  const leaveDesk = (event: React.MouseEvent) => {
    if (
      (program.active || dual.output.active) &&
      !window.confirm('离开将中断本机节目输出。请先核对官方直播和云任务。仍要离开？')
    )
      event.preventDefault();
  };
  const phones = useCameras({
    client,
    orgId,
    matchId,
    main: inputs.streams.video,
    inputBusy: inputs.busy,
    match,
    program:
      onAir && !studio.replay && studio.ads.slot?.placement !== '节间全屏' ? studio.program : 0,
    monitor: studio.program,
    preview: studio.preview,
    onPreview: (id) => {
      pending.current = id;
    },
  });
  const replay = useReplay(
    studio,
    program.live && !!program.session?.recordingApproved && !!program.session.recordEnabled,
    phones.streams[1] ?? inputs.streams.video,
  );
  const streams: Partial<Record<number, MediaStream>> = {
    1: inputs.streams.video,
    ...phones.streams,
  };
  useLayoutEffect(() => {
    roomReady(phones.ready);
    studio.live = onAir;
  }, [studio, phones.ready, onAir]);
  const { program: pgm, ads } = studio;
  const synced = !!ads.score?.value.score && performance.now() - ads.score.at < 4500;
  const message = program.error || phones.error || studio.notice;
  useEffect(() => {
    if (!onAir) {
      ads.plan = null;
      if (ads.slot?.liveAt != null) ads.remove();
    }
  }, [onAir, ads]);
  const targets = dual.local ? [] : (program.session?.targets ?? []);
  const platforms = [...new Set(['DOUYIN', 'WECHAT_CHANNELS', ...targets.map((t) => t.platform)])];
  return (
    <main className="sd-desk">
      <div className="sd-board">
        <header className="sd-head">
          <Link to="/broadcast" onClick={leaveDesk} title="返回直播工作台">
            <img src="/favicon.svg" alt="" />
            小城市篮球
          </Link>
          <h1>多角度导播台</h1>
          <Link
            className="sd-event"
            to="/broadcast"
            onClick={leaveDesk}
            title={match?.homeTeamName + ' vs ' + match?.awayTeamName}
          >
            <span>{match?.eventName ?? ads.score?.value.eventName ?? '读取本场比赛…'}</span>
            <ChevronDown />
          </Link>
          <BroadcastControls
            panel={panel}
            show={review}
            studio={studio}
            program={program}
            dual={dual}
            sound={sound}
            synced={synced && !!ads.score?.value.clock}
            settings={inputs.settings}
            platforms={openPlatforms}
          />
        </header>
        <Monitors board={board} phones={phones} onAir={onAir} streams={streams} />
        <div className="sd-controls">
          <section className="sd-box sd-local">
            <header>
              <strong>现场控制</strong>
              <i />
              <span className={synced ? 'sd-green' : 'sd-orange'}>
                ●　{synced ? '记分台已同步' : '等待比分同步'}
              </span>
            </header>
            <Sound
              studio={studio}
              bus="mic"
              connected={!!inputs.streams.mic}
              settings={inputs.settings}
            />
            <Sound
              studio={studio}
              bus="field"
              connected={!!inputs.streams.field}
              settings={inputs.settings}
            />
            <div className="sd-line sd-local-buttons">
              {replay}
              <button
                role="switch"
                aria-checked={ads.scoreVisible}
                onClick={() => {
                  ads.scoreVisible = !ads.scoreVisible;
                  update();
                }}
              >
                比分条 <span />
              </button>
            </div>
          </section>
          <AdPanel
            ads={ads}
            ready={!!pgm && !studio.replay && ((!program.active && !program.busy) || onAir)}
            live={onAir}
            enableAudio={() => studio.audio.enable()}
          />
          <section className="sd-box sd-targets">
            <header>
              <button onClick={openPlatforms}>
                <strong>双平台开播设置</strong>
              </button>
              <i />
              {program.session?.desired === 'RUNNING' ||
              program.request?.action === 'stop' ||
              dual.count > 0 ? (
                <button
                  className="sd-detail"
                  onClick={
                    dual.local
                      ? openPlatforms
                      : () => show(program.request?.action === 'stop' ? 'stop' : 'status')
                  }
                >
                  查看详情
                </button>
              ) : null}
              <button onClick={program.open}>管理渠道</button>
            </header>
            <div>
              {platforms.map((p) => {
                const t = dual.local ? undefined : targets.find((v) => v.platform === p);
                const local =
                  p === 'DOUYIN'
                    ? dual.dy
                    : p === 'WECHAT_CHANNELS' && (dual.wx || dual.localWechat);
                const independent =
                  (p === 'DOUYIN' || (dual.local && p === 'WECHAT_CHANNELS')) && dual.output.active;
                const checked = p === 'DOUYIN' ? dual.captureChecked : dual.wxChecked;
                return (
                  <button
                    className="sd-line"
                    key={p}
                    onClick={
                      p === 'DOUYIN' || p === 'WECHAT_CHANNELS' ? openPlatforms : program.open
                    }
                  >
                    {p === 'DOUYIN' || p === 'WECHAT_CHANNELS' ? (
                      <span className={p === 'DOUYIN' ? 'dp-dy' : 'dp-wx'}>
                        <PlatformTitle lane={p === 'DOUYIN' ? 'dy' : 'wx'}>
                          {p === 'DOUYIN' ? '抖音' : '微信视频号'}
                        </PlatformTitle>
                      </span>
                    ) : (
                      t?.label
                    )}
                    <i />
                    <span
                      className={
                        t?.state === 'CONNECTED' || (independent && checked)
                          ? 'sd-green'
                          : t?.state === 'FAILED'
                            ? 'sd-orange'
                            : ''
                      }
                    >
                      ●　
                      {t
                        ? status[t.state]
                        : independent
                          ? checked
                            ? '已采集'
                            : '窗口已打开'
                          : '未接入'}
                    </span>
                    {local && <small className="sd-green">人工确认</small>}
                    {t?.platformState === 'MANUALLY_VERIFIED' ? (
                      <>
                        <Check className="sd-green" />
                        已核验
                      </>
                    ) : (
                      !local && (
                        <small>
                          {independent || t?.state === 'CONNECTED' ? '待核对' : '未核验'}
                        </small>
                      )
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
        <footer className="sd-line">
          {message ? (
            <span role="alert" className="sd-orange">
              {message}
            </span>
          ) : (
            <>
              <span>{program.active ? '节目上传中' : '局域网直连 · 本机合成'}</span>
              <span>1080p　目标 30 fps</span>
              <span>
                {program.sentKbps
                  ? '上行 ' + (program.sentKbps / 1000).toFixed(1) + ' Mbps'
                  : dual.local
                    ? '官方客户端推流'
                    : '未测得上行码率'}
              </span>
              <span>
                {inputs.streams.mic || inputs.streams.field ? '已接入音源' : '未接入现场音源'}
              </span>
            </>
          )}
          <i />
          <Link to="?mode=cloud" onClick={leaveDesk}>
            云端导播台
          </Link>
          <button onClick={() => help(true)}>
            <Grid2X2 />
            快捷键
          </button>
        </footer>
        {keys && (
          <Popup title="快捷键" close={() => help(false)}>
            <p>1–4　预选机位</p>
            <p>空格　切换到预选画面</p>
            <p>H　撤下广告、退出回放并回全场</p>
            <p>01 是全场主机位，其他手机接入后先预选。比分在现场记分台修改。</p>
          </Popup>
        )}
        {createPortal(
          <>
            {program.dialog}
            {phones.dialog}
          </>,
          document.body,
        )}
        {inputs.dialog(phones.mainPaired)}
      </div>
      {platformsOpen && (
        <DualPlatform
          client={client}
          orgId={orgId}
          studio={studio}
          program={program}
          dual={dual}
          canvas={canvas}
          streams={streams}
          synced={synced}
          audio={!!(inputs.streams.field || inputs.streams.mic)}
          close={() => showPlatforms(false)}
          settings={inputs.settings}
        />
      )}
    </main>
  );
}

export default function DirectorPage(props: Props) {
  const { matchId } = useParams();
  const { search } = useLocation();
  if (matchId && new URLSearchParams(search).get('mode') === 'cloud')
    return <CloudDirector key={props.orgId + '/' + matchId} {...props} matchId={matchId} />;
  return matchId ? <Desk key={props.orgId + '/' + matchId} {...props} matchId={matchId} /> : null;
}
