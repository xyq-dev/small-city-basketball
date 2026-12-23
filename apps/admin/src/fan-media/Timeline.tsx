import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AudioLines, ZoomIn, ZoomOut } from 'lucide-react';
import { clock } from './workbench';

const waveforms = new WeakMap<Blob, Promise<string>>();

// A bounded peak envelope, computed only on request from the in-memory preview.
// The offline decoder never plays audio, fetches another URL or retains PCM.
export function envelope(pcm: AudioBuffer) {
  const buckets = Math.min(2048, pcm.length);
  const peaks = new Float32Array(buckets);
  for (let c = 0; c < pcm.numberOfChannels; c++) {
    const channel = pcm.getChannelData(c);
    for (let i = 0; i < channel.length; i++) {
      const at = Math.floor((i * buckets) / channel.length);
      peaks[at] = Math.max(peaks[at], Math.abs(channel[i]));
    }
  }
  const scale = 48 / Math.max(0.01, ...peaks);
  return Array.from(peaks, (v, i) => {
    const p = Math.round(v * scale);
    return 'M' + Math.floor((i * 2048) / buckets) + ' ' + (50 - p) + 'v' + p * 2;
  }).join('');
}

function useEnvelope(blob?: Blob) {
  const [path, setPath] = useState<string>();
  useEffect(() => {
    setPath(undefined);
    if (!blob) return;
    let active = true;
    let value = waveforms.get(blob);
    if (!value) {
      value = blob
        .arrayBuffer()
        .then((buffer) => new OfflineAudioContext(1, 1, 8000).decodeAudioData(buffer))
        .then(envelope)
        .catch(() => '');
      waveforms.set(blob, value);
    }
    void value.then((p) => {
      if (active) setPath(p);
    });
    return () => {
      active = false;
    };
  }, [blob]);
  return path;
}

export type CutMark = { startMs: number; endMs: number | null; order: number };
interface Props {
  duration: number;
  position: number;
  interactive: boolean;
  marks?: CutMark[];
  blob?: Blob;
  seek: (ms: number) => void;
  children: (zoom: number) => ReactNode;
  handles: ReactNode;
}

export function Timeline({
  duration,
  position,
  interactive,
  marks,
  blob,
  seek,
  children,
  handles,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [wave, setWave] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const last = useRef(1);
  const drag = useRef<number | null>(null);
  function locate(el: HTMLDivElement, x: number) {
    const box = el.getBoundingClientRect();
    if (interactive && box.width)
      seek(duration * Math.min(1, Math.max(0, (x - box.left) / box.width)));
  }
  const pct = (ms: number) => (duration ? (100 * ms) / duration : 0) + '%';
  const used = useMemo(
    () =>
      marks?.filter(
        (m) =>
          m.startMs >= 0 && m.startMs < (m.endMs ?? duration) && (m.endMs ?? duration) <= duration,
      ) ?? [],
    [marks, duration],
  );
  const audio =
    !!blob && duration > 0 && duration <= 120000 && typeof OfflineAudioContext !== 'undefined';
  const path = useEnvelope(audio && wave ? blob : undefined);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el || !duration) return;
    const width = el.clientWidth;
    const x = 14 + ((el.scrollWidth - 28) * position) / duration;
    if (last.current !== zoom || x < el.scrollLeft + 10 || x > el.scrollLeft + width - 10)
      el.scrollLeft = Math.max(0, x - width / 2);
    last.current = zoom;
  }, [position, zoom, duration]);
  return (
    <>
      <div className="fp-time-bar">
        {audio && wave && !path ? (
          <span role="status">{path === undefined ? '读取音轨中…' : '无可解码音轨'}</span>
        ) : (
          <span title="青色标记为当前原片已选的镜头">已选 {used.length} 段</span>
        )}
        <button
          type="button"
          aria-label="音频波形"
          title={audio ? '显示或隐藏音频波形' : '需要已准备好的 120 秒内视频和支持音频解码的浏览器'}
          aria-pressed={wave && audio}
          onClick={() => setWave(!wave)}
          disabled={!audio || !interactive}
        >
          <AudioLines />
          波形
        </button>
        <button
          type="button"
          aria-label="缩小时间轴"
          disabled={!interactive || zoom <= 1}
          onClick={() => setZoom(zoom / 2)}
        >
          <ZoomOut />
        </button>
        <button
          type="button"
          aria-label="时间轴适应窗口"
          title="显示整段"
          disabled={!interactive || zoom === 1}
          onClick={() => setZoom(1)}
        >
          {zoom}×
        </button>
        <button
          type="button"
          aria-label="放大时间轴"
          disabled={!interactive || zoom >= 8}
          onClick={() => setZoom(zoom * 2)}
        >
          <ZoomIn />
        </button>
      </div>
      <div ref={scroll} className="fp-time-scroll">
        <div
          className="fp-cut-rail"
          style={{ width: zoom * 100 + '%' }}
          title="单击或拖动定位，拖动两端调整片段。放大后可横向滚动。"
        >
          <div
            className="fp-cut-frames"
            onPointerDown={(e) => {
              if (!interactive || e.pointerType === 'touch' || e.button !== 0) return;
              drag.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (drag.current === e.pointerId) locate(e.currentTarget, e.clientX);
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onClick={(e) => locate(e.currentTarget, e.clientX)}
          >
            {children(zoom)}
            {audio && wave && path && (
              <svg
                className="fp-wave"
                aria-label="音频波形"
                viewBox="0 0 2048 100"
                preserveAspectRatio="none"
              >
                <path d={path} stroke="currentColor" strokeWidth="1.3" />
              </svg>
            )}
            {used.map((m) => (
              <span
                key={m.order}
                className="fp-time-used"
                title={
                  '镜头 ' +
                  m.order +
                  ' · ' +
                  (clock(m.startMs) || '00:00') +
                  ' – ' +
                  clock(m.endMs ?? duration)
                }
                style={{ left: pct(m.startMs), width: pct((m.endMs ?? duration) - m.startMs) }}
              />
            ))}
          </div>
          {handles}
        </div>
      </div>
    </>
  );
}
