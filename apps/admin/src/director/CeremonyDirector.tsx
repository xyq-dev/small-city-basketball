import { useCallback, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { ChevronDown, Settings } from 'lucide-react';
import { ApiError, type ApiClient } from '../api/client';
import type { EventRecord, EventRepository } from '../domain/types';
import { ResourceState, useResource } from '../registration/shared';
import { activeAudio } from './broadcast';
import { useCameras } from './camera';
import { CeremonyEntrance } from './CeremonyEntrance';
import { useOutputWindow } from './output-window';
import { Sound } from './sources';
import { Monitors, useSwitchboard } from './Switchboard';
import './director.css';
import './ceremony.css';

type Scope = { client: ApiClient; orgId: string };
type Props = Scope & { repository: EventRepository };

export default function CeremonyDirector(props: Props) {
  const { eventId } = useParams();
  return eventId ? (
    <AuthorizedDesk key={props.orgId + '/' + eventId} {...props} eventId={eventId} />
  ) : null;
}

function AuthorizedDesk({ client, orgId, repository, eventId }: Props & { eventId: string }) {
  const read = useCallback(async () => {
    const event = await repository.get(eventId);
    if (event.id !== eventId || event.permissions?.canManageEvent !== true)
      throw new ApiError(
        403,
        'FORBIDDEN',
        '仅本届赛事管理员或机构负责人、管理员可使用开幕式导播。',
      );
    return event;
  }, [repository, eventId]);
  const event = useResource(read);
  if (!event.data)
    return (
      <>
        <ResourceState {...event} />
        <Link to="/live">返回直播管理</Link>
      </>
    );
  return <Desk client={client} orgId={orgId} event={event.data} />;
}

function Desk({ client, orgId, event }: Scope & { event: EventRecord }) {
  const board = useSwitchboard();
  const { studio, inputs, pending } = board;
  const output = useOutputWindow(studio);
  const phones = useCameras({
    client,
    orgId,
    scope: 'ceremony',
    matchId: event.id,
    match: {
      eventName: event.name,
      homeTeamName: '开幕式',
      awayTeamName: '现场',
      courtName: event.venueName ?? '',
    },
    main: inputs.streams.video,
    inputBusy: inputs.busy,
    program: output.active ? studio.program : 0,
    monitor: studio.program,
    preview: studio.preview,
    onPreview: (slot) => {
      pending.current = slot;
    },
  });
  const { close, active } = output;
  useLayoutEffect(() => {
    studio.ads.scoreVisible = false;
    studio.live = active;
    if (!phones.ready) close();
  }, [studio, phones.ready, active, close]);
  const sound =
    activeAudio(inputs.streams.field, studio.audio.gains.field) ||
    activeAudio(inputs.streams.mic, studio.audio.gains.mic);
  const message = output.error || phones.error || studio.notice;
  const back = '/live?eventId=' + encodeURIComponent(event.id);
  const leave = (e: React.MouseEvent) => {
    if (
      (active || studio.ready.length > 0) &&
      !window.confirm('离开将断开机位并关闭节目窗口。请先核对视频号直播与小程序入口。仍要离开？')
    )
      e.preventDefault();
  };
  return (
    <main className="sd-desk">
      <div className="sd-board">
        <header className="sd-head">
          <Link to={back} onClick={leave} title="返回直播管理">
            <img src="/favicon.svg" alt="" />
            小城市篮球
          </Link>
          <h1>开幕式导播</h1>
          <Link className="sd-event" to={back} onClick={leave} title="返回直播管理切换赛事">
            <span>{event.name}</span>
            <ChevronDown />
          </Link>
          <button onClick={inputs.settings}>
            <Settings />
            采集与声音
          </button>
          <button
            className={active ? 'bc-end' : 'bc-start'}
            disabled={!active && (!phones.ready || !studio.program)}
            onClick={active ? close : output.open}
          >
            {active ? '关闭节目窗口' : '打开节目窗口'}
          </button>
        </header>
        <Monitors
          board={board}
          phones={phones}
          onAir={active}
          streams={{ 1: inputs.streams.video, ...phones.streams }}
          activeLabel="输出"
        />
        <div className="sd-controls">
          <section className="sd-box sd-local">
            <header>
              <strong>现场收音</strong>
              <span className={sound ? 'sd-green' : 'sd-orange'}>
                {sound ? '音源已接入' : '电脑未接音源或已静音'}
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
              <button disabled={!active} onClick={output.toggleAudio}>
                {output.muted ? '开启窗口声音' : '关闭窗口声音'}
              </button>
            </div>
          </section>
          <section className="sd-box ceremony-panel">
            <header>
              <strong>微信视频号</strong>
              <span className={active ? 'sd-green' : ''}>
                {active ? '节目窗口已打开' : '本机彩排'}
              </span>
            </header>
            <p>
              手机只传画面，现场声请接电脑。打开节目窗口后，用视频号直播工具采集「节目输出 PGM」。
            </p>
            <p>窗口默认静音。核对音画后在微信端开播，打开窗口不代表视频号已开播。</p>
            <div className="sd-line">
              <button className="sd-outline" onClick={output.open} disabled={!active}>
                定位节目窗口
              </button>
              <a href="https://channels.weixin.qq.com/" target="_blank" rel="noopener noreferrer">
                视频号助手 ↗
              </a>
            </div>
          </section>
          <CeremonyEntrance client={client} orgId={orgId} event={event} />
        </div>
        <footer className="sd-line">
          {message ? (
            <span role="alert" className="sd-orange">
              {message}
            </span>
          ) : (
            <>
              <span>局域网直连 · 本机合成</span>
              <span>1080p　目标 30 fps</span>
              <span>1–4 预选　空格切换　H 回全场</span>
            </>
          )}
          <i />
          <Link to={back} onClick={leave}>
            返回直播管理
          </Link>
        </footer>
        {createPortal(phones.dialog, document.body)}
        {inputs.dialog(phones.mainPaired)}
      </div>
    </main>
  );
}
