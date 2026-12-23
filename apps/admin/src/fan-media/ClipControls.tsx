import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import {
  Check,
  Maximize,
  Pause,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Timeline, type CutMark } from './Timeline';
import { previewFrames } from './PreviewFrame';
import { clock } from './workbench';

type Range = { startMs: number; endMs: number | null };
export type ClipDraft = Range & { positionMs: number };
export interface ClipOptions {
  initialRange?: Range;
  marks?: CutMark[];
  draft?: ClipDraft;
  onDraftChange?: (draft: ClipDraft) => void;
  editingIndex?: number;
  onUpdateShot?: (startMs: number, endMs: number | null) => void;
  lockMarks?: boolean;
  playingSequence?: boolean;
  onSequenceEnd?: () => void;
  onSequenceStop?: (message?: string) => void;
}

interface ClipProps extends ClipOptions {
  sampleUrl?: string;
  sampleBlob?: Blob;
  video: RefObject<HTMLVideoElement | null>;
  fps?: number;
  duration: number;
  enabled: boolean;
  add: (startMs: number, endMs: number | null) => void;
}

function stamp(ms: number) {
  const part = ms % 1000;
  return (clock(ms) || '00:00') + '.' + String(part).padStart(3, '0');
}

const strips = new WeakMap<Blob, Map<number, HTMLCanvasElement>>();
// Playback fills the strip for all files. On small visible clips, fill gaps at idle
// using the preview queue without seeking the main player or downloading originals.
function Filmstrip({
  video,
  duration,
  sampleUrl,
  sampleBlob,
  zoom,
}: Pick<ClipProps, 'video' | 'duration' | 'sampleUrl' | 'sampleBlob'> & { zoom: number }) {
  const columns = sampleBlob ? 8 * zoom : 8;
  const ticks = 6 * zoom;
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const player = video.current,
      canvasEl = canvas.current;
    if (!player || !canvasEl || !duration) return;
    const cached = sampleBlob && strips.get(sampleBlob)?.get(columns);
    if (cached) {
      canvasEl.getContext('2d')?.drawImage(cached, 0, 0);
      return;
    }
    const filled = new Set<number>();
    function draw(player: HTMLVideoElement) {
      if (!canvasEl || player.seeking) return;
      const pos = Math.min(1, Math.max(0, (player.currentTime * 1000) / duration));

      const index = Math.min(columns - 1, Math.floor(pos * columns));
      const { videoWidth: w, videoHeight: h } = player;
      if (player.readyState < 2 || !w || !h || filled.has(index)) return;
      const scale = Math.max(144 / w, 128 / h);
      const sw = 144 / scale,
        sh = 128 / scale;
      try {
        const ctx = canvasEl.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(player, (w - sw) / 2, (h - sh) / 2, sw, sh, index * 144, 0, 144, 128);
        filled.add(index);
        if (sampleBlob && filled.size === columns) {
          const copy = document.createElement('canvas');
          copy.width = canvasEl.width;
          copy.height = canvasEl.height;
          const target = copy.getContext('2d');
          if (!target) return;
          target.drawImage(canvasEl, 0, 0);
          const cache = strips.get(sampleBlob) ?? new Map<number, HTMLCanvasElement>();
          cache.set(columns, copy);
          strips.set(sampleBlob, cache);
        }
      } catch {
        // Some native decoders do not allow reading frames. Keep the time ruler usable.
      }
    }
    const sample = () => draw(player);
    sample();
    let cancel: (() => void) | undefined;
    let timer: number | undefined;
    const io =
      sampleUrl &&
      duration >= 1000 &&
      duration <= (sampleBlob ? 120000 : 90000) &&
      window.IntersectionObserver
        ? new IntersectionObserver(([entry]) => {
            clearTimeout(timer);
            cancel?.();
            if (entry.isIntersecting && !document.hidden) {
              timer = window.setTimeout(() => {
                const points = Array.from({ length: columns }, (_, i) => i)
                  .filter((i) => !filled.has(i))
                  .map((i) => Math.round(((i + 0.5) * duration) / columns));
                if (points.length) cancel = previewFrames(sampleUrl, points, draw);
              }, 500);
            }
          })
        : undefined;
    io?.observe(canvasEl);
    const events = ['loadeddata', 'timeupdate', 'seeked'];
    for (const name of events) player.addEventListener(name, sample);
    return () => {
      io?.disconnect();
      clearTimeout(timer);
      cancel?.();
      for (const name of events) player.removeEventListener(name, sample);
    };
  }, [video, duration, sampleUrl, sampleBlob, columns]);
  return (
    <>
      <canvas key={sampleUrl} ref={canvas} width={144 * columns} height={128} aria-hidden="true" />
      {!!duration && (
        <div className="fp-cut-ruler" aria-hidden="true">
          {Array.from({ length: ticks + 1 }, (_, i) => i).map((i) => (
            <span key={i}>
              {duration < 1000 * ticks
                ? stamp(Math.floor((duration * i) / ticks)).slice(0, -1)
                : clock(Math.floor((duration * i) / ticks)) || '00:00'}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function valid(range: Range, duration: number) {
  const end = range.endMs ?? duration;
  return (
    Number.isSafeInteger(range.startMs) &&
    Number.isSafeInteger(end) &&
    range.startMs >= 0 &&
    range.startMs < end &&
    end <= duration
  );
}

export function ClipControls({
  video,
  sampleUrl,
  sampleBlob,
  marks,
  fps,
  duration,
  enabled,
  add,
  initialRange,
  draft,
  onDraftChange,
  editingIndex,
  onUpdateShot,
  lockMarks = false,
  playingSequence = false,
  onSequenceEnd,
  onSequenceStop,
}: ClipProps) {
  const saved = initialRange ?? { startMs: 0, endMs: null };
  const restore =
    !playingSequence &&
    draft &&
    valid(draft, duration) &&
    Number.isSafeInteger(draft.positionMs) &&
    draft.positionMs >= 0 &&
    draft.positionMs <= duration
      ? draft
      : undefined;
  const mismatch = !!duration && !valid(saved, duration);
  const base = restore ?? (!duration || mismatch ? { startMs: 0, endMs: null } : saved);
  const [start, setStart] = useState(base.startMs);
  const [end, setEnd] = useState(base.endMs ?? duration);
  const [position, setPosition] = useState(restore?.positionMs ?? base.startMs);
  const [warning, warn] = useState(mismatch ? '原片时长与标记不符，请重新选取片段' : '');
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [muted, setMuted] = useState(false);
  const interactive = duration > 0 && !playingSequence && !lockMarks;
  const step = fps && fps > 0 ? 1000 / fps : 40;
  const marked = start > 0 || end < duration;
  const editing = editingIndex !== undefined;
  const canSave =
    enabled && !playingSequence && (!initialRange || (duration > 0 && (!mismatch || marked)));

  function record(ms: number, nextStart = start, nextEnd = end) {
    if (!interactive) return;
    setPosition(ms);

    onDraftChange?.({
      startMs: nextStart,
      endMs: nextStart > 0 || nextEnd < duration ? nextEnd : null,
      positionMs: ms,
    });
  }
  function seek(ms: number, nextStart = start, nextEnd = end) {
    const v = video.current;
    if (!v || !interactive) return;
    v.pause();
    const point = Math.round(Math.max(0, Math.min(duration, ms)));
    v.currentTime = point / 1000;
    record(point, nextStart, nextEnd);
  }
  function move(out: boolean, ms: number) {
    if (!interactive) return;
    const point = out
      ? Math.min(duration, Math.max(start + 1, ms))
      : Math.max(0, Math.min(end - 1, ms));
    warn('');
    (out ? setEnd : setStart)(point);
    seek(point, out ? start : point, out ? point : end);
  }
  function mark(out: boolean) {
    const v = video.current;
    if (!v || !interactive) return;
    const point = Math.max(0, Math.min(duration, Math.round(v.currentTime * 1000)));
    if (out ? point <= start : point >= end) {
      warn(out ? '出点应晚于入点，请向后定位' : '入点应早于出点，请向前定位');
      return;
    }
    warn('');
    (out ? setEnd : setStart)(point);
    record(point, out ? start : point, out ? point : end);
  }
  function nudge(delta: number) {
    const v = video.current;
    if (v) seek(v.currentTime * 1000 + delta * step);
  }
  function togglePlay() {
    const v = video.current;
    if (!v || !duration) return;
    if (playingSequence) return onSequenceStop?.();
    if (!v.paused) {
      v.pause();
      return;
    }
    if (v.currentTime * 1000 >= end || v.currentTime * 1000 < start) v.currentTime = start / 1000;
    void v.play().catch(() => warn('播放失败，请检查网络或浏览器权限'));
  }
  const current = useEffectEvent(() => ({
    start,
    end,
    position,
    loop,
    record,
    togglePlay,
    onSequenceStop,
    onSequenceEnd,
  }));
  useEffect(() => {
    const v = video.current;
    if (!v || !duration) return;
    let stopped = false,
      played = false,
      frame = 0,
      lastWrite = -Infinity;
    function fail() {
      if (stopped) return;
      stopped = true;
      current().onSequenceStop?.('无法播放该片段，连播已停止');
    }
    if (playingSequence && mismatch) {
      fail();
      return;
    }
    const initial = current();
    v.currentTime = (playingSequence ? initial.start : initial.position) / 1000;
    // RAF stops close to the precise boundary; timeupdate/ended cover background tabs.
    function tick() {
      if (!v || stopped) return;
      const ms = Math.max(0, Math.min(duration, Math.round(v.currentTime * 1000)));
      const state = current();
      if ((playingSequence || !v.paused || v.ended) && (v.ended || ms >= state.end)) {
        if (!playingSequence && state.loop) {
          v.currentTime = state.start / 1000;
          if (v.paused) void v.play().catch(() => warn('循环播放失败'));
          return;
        }
        if (playingSequence) stopped = true;
        if (!v.paused) v.pause();
        if (ms !== state.end || (v.ended && state.end < duration)) v.currentTime = state.end / 1000;
        setPosition(state.end);
        if (playingSequence) state.onSequenceEnd?.();
        return;
      }
      setPosition(ms);
      if (!playingSequence && !v.paused && performance.now() - lastWrite >= 250) {
        state.record(ms);
        lastWrite = performance.now();
      }
    }
    function draw() {
      tick();
      if (!stopped && !v?.paused) frame = requestAnimationFrame(draw);
    }
    function play() {
      played = true;
      setPlaying(true);

      if (typeof requestAnimationFrame === 'function') {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(draw);
      }
    }
    function pause() {
      if (frame) cancelAnimationFrame(frame);
      if (stopped) return;
      setPlaying(false);
      if (!playingSequence && played && v && v.hasAttribute('src'))
        current().record(Math.min(duration, Math.round(v.currentTime * 1000)));
    }
    function press() {
      current().togglePlay();
    }
    v.addEventListener('click', press);
    v.addEventListener('timeupdate', tick);
    v.addEventListener('ended', tick);
    v.addEventListener('play', play);
    v.addEventListener('pause', pause);
    if (playingSequence) void v.play().catch(fail);
    return () => {
      stopped = true;
      if (frame) cancelAnimationFrame(frame);
      v.removeEventListener('click', press);
      v.removeEventListener('timeupdate', tick);
      v.removeEventListener('ended', tick);
      v.removeEventListener('play', play);
      v.removeEventListener('pause', pause);
      if (!v.paused) v.pause();
    };
  }, [duration, video, playingSequence, mismatch]);

  const hotkey = useEffectEvent((e: KeyboardEvent) => {
    if (
      !interactive ||
      e.defaultPrevented ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.isComposing ||
      e.keyCode === 229 ||
      e.repeat ||
      document.fullscreenElement ||
      (e.target instanceof Element &&
        e.target.closest(
          'nav,aside,input,select,textarea,dialog,[contenteditable],[role=textbox]',
        )) ||
      document.querySelector('dialog[open],[role=dialog][aria-modal=true],.fp-cut details[open]')
    )
      return;
    const key = e.key.toLowerCase();
    if (key === 'i' || key === 'o') mark(key === 'o');
    else if (key === ',' || key === '.') nudge(key === ',' ? -1 : 1);
    else if (
      (e.code === 'Space' || key === ' ') &&
      !(e.target instanceof Element && e.target.closest('a,button,video,summary'))
    )
      togglePlay();
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    document.addEventListener('keydown', hotkey);
    return () => document.removeEventListener('keydown', hotkey);
  }, []);

  const pct = (ms: number) => (duration ? (100 * ms) / duration : 0) + '%';
  return (
    <>
      <div className="fp-cut-tools">
        <span className="fp-cut-where">
          {stamp(position)}
          <span> / {duration ? stamp(duration) : '—'}</span>
        </span>
        <div>
          <button
            aria-label="前一帧"
            title={fps ? '按平均帧率后退一帧（,）' : '帧率未知，后退约 40 毫秒（,）'}
            disabled={!interactive}
            onClick={() => nudge(-1)}
          >
            <StepBack />
          </button>
          <button
            className="fp-cut-play"
            aria-label={playingSequence ? '停止连播' : playing ? '暂停' : '播放'}
            disabled={!duration}
            onClick={togglePlay}
            aria-keyshortcuts="Space"
          >
            {playingSequence || playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <button
            aria-label="后一帧"
            title={fps ? '按平均帧率前进一帧（.）' : '帧率未知，前进约 40 毫秒（.）'}
            disabled={!interactive}
            onClick={() => nudge(1)}
          >
            <StepForward />
          </button>
          {!fps && <small>约 40 ms/步</small>}
        </div>
        <div>
          <select
            aria-label="播放速度"
            defaultValue="1"
            disabled={!interactive}
            onChange={(e) => {
              if (video.current) video.current.playbackRate = Number(e.currentTarget.value);
            }}
          >
            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>
          <button
            aria-label="循环片段"
            title="循环片段"
            aria-pressed={loop}
            disabled={!interactive}
            onClick={() => setLoop(!loop)}
          >
            <Repeat2 />
          </button>
          <button
            aria-label={muted ? '取消静音' : '静音'}
            disabled={!duration}
            onClick={() => {
              if (video.current) video.current.muted = !muted;
              setMuted(!muted);
            }}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button
            aria-label="全屏预览"
            title="全屏预览"
            disabled={!interactive}
            onClick={() => {
              const target = video.current?.closest('.fp-cut');
              if (document.fullscreenElement) void document.exitFullscreen();
              else if (target?.requestFullscreen)
                void target.requestFullscreen().catch(() => warn('浏览器未允许全屏预览'));
              else warn('当前浏览器不支持全屏预览');
            }}
          >
            <Maximize />
          </button>
        </div>
      </div>
      <Timeline
        duration={duration}
        position={position}
        interactive={interactive}
        marks={marks}
        seek={seek}
        blob={sampleBlob}
        handles={[false, true].map((out) => {
          const value = out ? end : start;
          return (
            <input
              key={String(out)}
              type="range"
              min={0}
              max={duration}
              disabled={!interactive}
              value={value}
              aria-label={out ? '出点' : '入点'}
              aria-valuetext={stamp(value)}
              onChange={(e) => move(out, e.currentTarget.valueAsNumber)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  move(out, Math.round(value + (e.key === 'ArrowRight' ? step : -step)));
                }
              }}
            />
          );
        })}
      >
        {(zoom) => (
          <>
            <Filmstrip
              video={video}
              duration={duration}
              sampleUrl={sampleUrl}
              sampleBlob={sampleBlob}
              zoom={zoom}
            />
            <span className="fp-cut-cursor" style={{ left: pct(position) }} />
            <span
              className="fp-cut-span"
              style={{ left: pct(start), right: pct(duration - end) }}
            />
          </>
        )}
      </Timeline>
      {warning && (
        <p className="fp-cut-warning" role="alert">
          {warning}
        </p>
      )}

      <div className="fp-cut-commands">
        <div>
          <button
            disabled={!interactive}
            onClick={() => mark(false)}
            aria-keyshortcuts="I"
            aria-label={'入点 I ' + stamp(start)}
            title="以当前播放位置为入点"
          >
            <kbd>I</kbd>入点 <b>{stamp(start)}</b>
          </button>
          <button
            disabled={!interactive}
            onClick={() => mark(true)}
            aria-keyshortcuts="O"
            aria-label={'出点 O ' + stamp(end)}
            title="以当前播放位置为出点"
          >
            <kbd>O</kbd>出点 <b>{duration ? stamp(end) : '—'}</b>
          </button>
          <button
            aria-label="重置入出点"
            title="重置为整段视频"
            disabled={!interactive || !marked}
            onClick={() => {
              setStart(0);
              setEnd(duration);
              warn('');
              record(position, 0, duration);
            }}
          >
            <RotateCcw />
          </button>
          <span>
            时长 <b>{((end - start) / 1000).toFixed(3)}</b> 秒
          </span>
        </div>
        <div>
          <button
            aria-label={editing ? '另存新镜头' : '加入清单'}
            disabled={!canSave}
            className={editing ? '' : 'fp-primary'}
            onClick={() => add(start, marked ? end : null)}
            title={marked ? '加入选中片段' : '加入整段视频'}
          >
            <Plus />
            {editing ? '另存新镜头' : '加入清单'}
          </button>
          {editing && (
            <button
              className="fp-primary"
              disabled={!canSave || !interactive || !onUpdateShot}
              onClick={() => onUpdateShot?.(start, marked ? end : null)}
            >
              <Check />
              更新镜头 {String(editingIndex + 1).padStart(2, '0')}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
