import { useEffect, useRef, useState } from 'react';
import type { Asset } from './workbench';
import { ImageOff } from 'lucide-react';

// Shared by covers and filmstrips. Every job reuses one decoder and is cancellable.
const pending = new Set<() => void>();
let running = 0;
function pump() {
  for (const next of pending) {
    if (running >= 2) break;
    pending.delete(next);
    running++;
    next();
  }
}

export function previewFrames(
  url: string,
  points: number[],
  paint: (frame: HTMLVideoElement) => void,
  failed?: () => void,
) {
  let release: (() => void) | undefined;
  function load() {
    const player = document.createElement('video');
    let index = 0;
    // Deadlines measure a stalled seek, not the entire strip. The tail of
    // an MP4 may need another range before it yields a frame.
    let timeout: number;
    function arm() {
      clearTimeout(timeout);
      timeout = window.setTimeout(() => finish(true), 20000);
    }
    arm();
    function finish(error: boolean) {
      if (!release) return;
      release();
      if (error) failed?.();
    }
    function seek() {
      const point = points[index];
      if (!Number.isFinite(player.duration) || point < 0 || point >= player.duration * 1000)
        return finish(true);
      // preload=metadata does not guarantee a decoded frame, including at time zero.
      arm();
      player.currentTime = point / 1000;
    }
    function render() {
      if (
        !release ||
        player.seeking ||
        player.readyState < 2 ||
        Math.abs(player.currentTime * 1000 - points[index]) > 40 ||
        !player.videoWidth ||
        !player.videoHeight
      )
        return;
      try {
        paint(player);
      } catch {
        return finish(true);
      }
      if (++index === points.length) finish(false);
      else seek();
    }
    release = () => {
      release = undefined;
      window.clearTimeout(timeout);
      player.onloadedmetadata =
        player.onloadeddata =
        player.onseeked =
        player.oncanplay =
        player.onerror =
          null;
      player.removeAttribute('src');
      player.load();
      running--;
      pump();
    };
    player.muted = true;
    player.playsInline = true;
    player.preload = 'metadata';
    player.onloadedmetadata = seek;
    player.onloadeddata = player.onseeked = player.oncanplay = render;
    player.onerror = () => finish(true);
    player.src = url + '#t=' + points[0] / 1000;
  }
  pending.add(load);
  pump();
  return () => {
    pending.delete(load);
    release?.();
  };
}
export function PreviewFrame({
  item,
  url,
  startMs,
  fallbackUrl,
}: {
  item: Asset;
  url?: string;
  startMs: number;
  fallbackUrl?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // The parent keys by scope, asset ID and in-point. A finished canvas
  // survives a URL change only while the authorized object is unchanged.
  const [state, setState] = useState<'loading' | Asset | 'failed'>('loading');
  const painted = state === item;
  useEffect(() => {
    const surface = canvas.current;
    if (!surface || painted) return;
    const target = surface;
    setState('loading');
    if (!url) return;
    const primary = url;
    let retry: number;
    let cancel: () => void;
    function load(remaining: number) {
      cancel = previewFrames(
        remaining ? primary : (fallbackUrl ?? primary),
        [startMs],
        (player) => {
          const w = player.videoWidth,
            h = player.videoHeight;
          const scale = Math.min(1, 384 / Math.max(w, h));
          target.width = Math.max(1, Math.round(w * scale));
          target.height = Math.max(1, Math.round(h * scale));
          const ctx = target.getContext('2d');
          if (!ctx) throw new Error('无法绘制视频封面');
          ctx.drawImage(player, 0, 0, target.width, target.height);
          // Some decoders fire canplay before drawImage has copied a frame.
          // A fully transparent centre in an opaque clip means the fresh canvas
          // is still empty. Keep black frames (alpha 255) and use our bounded retry.
          try {
            const x = Math.floor(target.width / 2);
            const y = Math.floor(target.height / 2);
            if (ctx.getImageData?.(x, y, 1, 1).data[3] === 0) throw new Error('视频封面尚未解码');
          } catch (error) {
            // Cross-origin sources may allow drawing but forbid pixel reads.
            if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
          }
          setState(item);
        },
        () => {
          if (remaining) retry = window.setTimeout(() => load(remaining - 1), 900);
          else setState('failed');
        },
      );
    }
    load(1);
    return () => {
      clearTimeout(retry);
      cancel();
    };
  }, [url, startMs, fallbackUrl, item, painted]);
  return (
    <>
      <canvas ref={canvas} aria-hidden="true" hidden={!painted} />
      {state === 'failed' ? (
        <span title="该时点取帧失败，仍可点击预览">
          <ImageOff />
        </span>
      ) : (
        state === 'loading' && <span className="fp-warm-frame">取帧中</span>
      )}
    </>
  );
}
