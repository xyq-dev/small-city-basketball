import { useEffect, useReducer, useRef, useState } from 'react';
import { ArrowRight, Grid2X2, Layers, Maximize, Repeat, Smartphone, Video } from 'lucide-react';
import type { useCameras } from './camera';
import { CameraFeed } from './camera-phone';
import { useInputs } from './sources';
import { cameras, Studio } from './studio';

function Source({ id, studio, stream }: { id: number; studio: Studio; stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => studio.bind(id, video.current!, stream), [id, studio, stream]);
  return <video muted playsInline autoPlay ref={video} />;
}
const name = (n: number) => (n ? '0' + n + '　' + cameras[n] : '');

export function useSwitchboard() {
  const [studio] = useState(() => new Studio());
  const canvas = useRef<HTMLCanvasElement>(null);
  const pending = useRef(0);
  const [, update] = useReducer((v) => v + 1, 0);
  const inputs = useInputs(studio);
  useEffect(() => {
    const stop = studio.start(canvas.current!);
    const timer = setInterval(() => {
      if (pending.current && studio.ready.includes(pending.current)) {
        studio.select(pending.current);
        pending.current = 0;
      }
      update();
    }, 180);
    function keydown(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.repeat ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,select,[contenteditable=true]'))
      )
        return;
      if (/^[1-4]$/.test(e.key)) {
        pending.current = 0;
        studio.select(+e.key);
      } else if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) studio.cut();
      else if (e.code === 'KeyH') studio.home();
      else return;
      e.preventDefault();
      update();
    }
    const leave = (e: BeforeUnloadEvent) => {
      if (studio.live) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('beforeunload', leave);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('beforeunload', leave);
      clearInterval(timer);
      stop();
    };
  }, [studio]);
  return { studio, inputs, canvas, pending, update };
}

export function Monitors({
  board,
  phones,
  onAir,
  streams,
  activeLabel = '播出',
}: {
  board: ReturnType<typeof useSwitchboard>;
  phones: ReturnType<typeof useCameras>;
  onAir: boolean;
  streams: Partial<Record<number, MediaStream>>;
  activeLabel?: string;
}) {
  const { studio, inputs, canvas, pending, update } = board;
  const { preview, program: pgm, ready } = studio;
  return (
    <>
      <section className="sd-monitors">
        <div className="sd-screen sd-pvw">
          {preview ? <CameraFeed stream={streams[preview]} /> : <span>点击下方机位预选画面</span>}
          <div>
            <b>预选 PVW</b>
            {preview > 0 && <b>{name(preview)}</b>}
          </div>
        </div>
        <div className="sd-cut">
          <button disabled={!preview} onClick={() => studio.cut()}>
            <ArrowRight />
            <strong>切换</strong>CUT
          </button>
          <button disabled={!preview} onClick={() => studio.cut(true)}>
            <Layers />
            淡入淡出<span>0.5 s</span>
          </button>
          <button onClick={() => studio.home()}>
            <Repeat />
            <strong>回全场</strong>
          </button>
        </div>
        <div className="sd-screen sd-pgm">
          <canvas width="1920" height="1080" ref={canvas} aria-label="节目画面" />
          <div>
            <b>{onAir ? activeLabel : '节目'} PGM</b>
            {!!pgm && <b>{studio.replay ? '精彩回放' : name(pgm)}</b>}
          </div>
          {!pgm && (
            <button className="sd-main sd-connect" onClick={phones.open}>
              扫码接入机位
            </button>
          )}
          <button
            className="sd-full"
            aria-label="节目全屏"
            onClick={() =>
              void canvas.current?.requestFullscreen().catch(() => {
                studio.notice = '无法进入全屏';
              })
            }
          >
            <Maximize />
          </button>
        </div>
      </section>
      <section className="sd-sources sd-box">
        <header>
          <strong>机位监看</strong>
          <span className="sd-green">●　{ready.length}/4 在线</span>
          <i />
          <button onClick={phones.open}>
            <Grid2X2 />
            手机接入
          </button>
        </header>
        <div>
          {[1, 2, 3, 4].map((id) => {
            const ok = ready.includes(id),
              s = streams[id];
            return (
              <button
                key={id}
                data-source={id}
                className={'sd-card ' + (id === pgm ? 'sd-air' : id === preview ? 'sd-chosen' : '')}
                onClick={(e) => {
                  e.currentTarget.blur();
                  pending.current = 0;
                  if (ok) studio.select(id);
                  else phones.open();
                  update();
                }}
              >
                <div>{s ? <Source studio={studio} id={id} stream={s} /> : '＋ 扫码接入'}</div>
                <span>
                  {id === 1 && inputs.streams.video ? <Video /> : <Smartphone />}
                  <b>{id}</b>
                  {cameras[id]}
                  {(id === pgm || id === preview) && (
                    <em>{id === preview ? '预选' : onAir ? activeLabel : '节目'}</em>
                  )}
                  <i />
                  {ok ? (
                    <span className="sd-bars" title="有视频信号">
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : s ? (
                    '检测中'
                  ) : (
                    '离线'
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}
