import { useEffect, useRef, useState, type RefObject } from 'react';
import { Plus, RotateCcw, StepBack, StepForward } from 'lucide-react';
import { clock } from './workbench';

interface ClipProps {
  video: RefObject<HTMLVideoElement | null>;
  fps?: number;
  duration: number;
  enabled: boolean;
  initialRange?: { startMs: number; endMs: number | null };
  add: (startMs: number, endMs: number | null) => void;
}

function stamp(ms: number) {
  const part = ms % 1000;
  return (clock(ms) || '00:00') + (part ? '.' + String(part).padStart(3, '0') : '');
}

// Sample only frames decoded by the current player. No parallel video loads,
// off-screen seeks or persistent copies of restricted footage.
function Filmstrip({ video, duration }: Pick<ClipProps, 'video' | 'duration'>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cursor = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const player = video.current,
      canvasEl = canvas.current;
    if (!player || !canvasEl || !duration) return;
    const filled = new Set<number>();
    function sample() {
      if (!player || !canvasEl || !cursor.current || player.seeking) return;
      const pos = Math.min(1, Math.max(0, (player.currentTime * 1000) / duration));
      cursor.current.style.left = pos * 100 + '%';
      const index = Math.min(7, Math.floor(pos * 8));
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
      } catch {
        // Some native decoders do not allow reading frames. Keep the time ruler usable.
      }
    }
    sample();
    const events = ['loadeddata', 'timeupdate', 'seeked'];
    for (const name of events) player.addEventListener(name, sample);
    return () => {
      for (const name of events) player.removeEventListener(name, sample);
    };
  }, [video, duration]);
  return (
    <>
      <canvas ref={canvas} width={1152} height={128} aria-hidden="true" />
      {!!duration && (
        <div className="fp-cut-ruler" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i}>{clock(Math.floor((duration * i) / 4)) || '00:00'}</span>
          ))}
        </div>
      )}
      <span ref={cursor} className="fp-cut-cursor" />
    </>
  );
}

export function ClipControls({ video, fps, duration, enabled, add, initialRange }: ClipProps) {
  const a = initialRange?.startMs ?? 0;
  const b = initialRange?.endMs ?? duration;
  const mismatch = duration > 0 && (a >= duration || b <= a || b > duration);
  const [start, setStart] = useState(!duration || mismatch ? 0 : a);
  const [end, setEnd] = useState(!duration || mismatch ? duration : b);
  const [warning, warn] = useState(mismatch ? '原片时长与标记不符，请重新选取片段' : '');
  const active = duration > 0;
  const step = fps && fps > 0 ? 1000 / fps : 40;
  const marked = start > 0 || end < duration;

  function seek(ms: number) {
    const v = video.current;
    if (!v || !active) return;
    v.pause();
    v.currentTime = Math.max(0, Math.min(duration, ms)) / 1000;
  }
  function move(out: boolean, ms: number) {
    const point = out
      ? Math.min(duration, Math.max(start + 1, ms))
      : Math.max(0, Math.min(end - 1, ms));
    warn('');
    (out ? setEnd : setStart)(point);
    seek(point);
  }
  function mark(out: boolean) {
    const v = video.current;
    if (!v || !active) return;
    const point = Math.round(v.currentTime * 1000);
    if (out ? point <= start : point >= end) {
      warn(out ? '出点应晚于入点，请向后定位' : '入点应早于出点，请向前定位');
      return;
    }
    warn('');
    (out ? setEnd : setStart)(Math.min(duration, point));
  }
  function nudge(delta: number) {
    const v = video.current;
    if (v) seek(v.currentTime * 1000 + delta * step);
  }
  useEffect(() => {
    function hotkey(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.isComposing ||
        e.repeat ||
        (e.target instanceof Element &&
          e.target.closest('nav,aside,input,select,textarea,dialog,[contenteditable]')) ||
        document.querySelector('dialog[open],[role=dialog][aria-modal=true]')
      )
        return;
      const key = e.key.toLowerCase();
      if (key === 'i' || key === 'o') mark(key === 'o');
      else if (key === ',' || key === '.') nudge(key === ',' ? -1 : 1);
      else if (
        e.code === 'Space' &&
        video.current &&
        !(e.target instanceof Element && e.target.closest('a,button,video,summary'))
      ) {
        if (video.current.paused) void video.current.play().catch(() => {});
        else video.current.pause();
      } else return;
      e.preventDefault();
    }
    document.addEventListener('keydown', hotkey);
    return () => document.removeEventListener('keydown', hotkey);
  });

  const pct = (ms: number) => (duration ? (100 * ms) / duration : 0) + '%';
  return (
    <>
      <div className="fp-cut-rail" title="单击定位，拖动两端调整片段。播放或跳转后逐步填充缩略图。">
        <div
          className="fp-cut-frames"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            if (box.width) seek((duration * (e.clientX - box.left)) / box.width);
          }}
        >
          <Filmstrip video={video} duration={duration} />
          <span className="fp-cut-span" style={{ left: pct(start), right: pct(duration - end) }} />
        </div>
        {[false, true].map((out) => {
          const value = out ? end : start;
          return (
            <input
              key={String(out)}
              type="range"
              min={0}
              max={duration}
              disabled={!active}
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
      </div>
      {warning && (
        <p className="fp-cut-warning" role="alert">
          {warning}
        </p>
      )}
      <div className="fp-cut-commands">
        <button
          disabled={!active}
          onClick={() => mark(false)}
          aria-keyshortcuts="I"
          title="以当前播放位置为入点"
        >
          入点 I <b>{stamp(start)}</b>
        </button>
        <button
          disabled={!active}
          onClick={() => mark(true)}
          aria-keyshortcuts="O"
          title="以当前播放位置为出点"
        >
          出点 O <b>{active ? stamp(end) : '—'}</b>
        </button>
        <button
          aria-label="加入清单"
          disabled={!enabled || (!!initialRange && !active)}
          className="fp-primary"
          onClick={() => add(start, marked ? end : null)}
          title={marked ? '加入选中片段' : '加入整段视频'}
        >
          <Plus />
          加入清单
        </button>
      </div>
      <div className="fp-cut-tools">
        <button
          aria-label="前一帧"
          title={fps ? '按平均帧率后退一帧（,）' : '帧率未知，后退 40 毫秒（,）'}
          disabled={!active}
          onClick={() => nudge(-1)}
        >
          <StepBack />
        </button>
        <button
          aria-label="后一帧"
          title={fps ? '按平均帧率前进一帧（.）' : '帧率未知，前进 40 毫秒（.）'}
          disabled={!active}
          onClick={() => nudge(1)}
        >
          <StepForward />
        </button>
        <select
          aria-label="播放速度"
          defaultValue="1"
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
          aria-label="重置入出点"
          title="重置入出点"
          disabled={!marked}
          onClick={() => {
            setStart(0);
            setEnd(duration);
            warn('');
          }}
        >
          <RotateCcw />
        </button>
        <span>{marked ? '已选 ' + stamp(end - start) : '整段'}</span>
      </div>
    </>
  );
}
