import { useEffect, useRef, useState } from 'react';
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
    const timeout = window.setTimeout(() => finish(true), 15000);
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
      player.currentTime = point / 1000;
    }
    function render() {
      if (
        !release ||
        player.seeking ||
        player.readyState < 2 ||
        Math.abs(player.currentTime * 1000 - points[index]) > 1 ||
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
      player.onloadedmetadata = player.onloadeddata = player.onseeked = player.onerror = null;
      player.removeAttribute('src');
      player.load();
      running--;
      pump();
    };
    player.muted = true;
    player.playsInline = true;
    player.preload = 'metadata';
    player.onloadedmetadata = seek;
    player.onloadeddata = player.onseeked = render;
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
export function PreviewFrame({ url, startMs }: { url: string; startMs: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    return previewFrames(
      url,
      [startMs],
      (player) => {
        const w = player.videoWidth,
          h = player.videoHeight;
        const scale = Math.min(1, 384 / Math.max(w, h));
        surface.width = Math.max(1, Math.round(w * scale));
        surface.height = Math.max(1, Math.round(h * scale));
        const ctx = surface.getContext('2d');
        if (!ctx) throw new Error('无法绘制视频封面');
        ctx.drawImage(player, 0, 0, surface.width, surface.height);
      },
      () => setFailed(true),
    );
  }, [url, startMs]);
  return failed ? <ImageOff /> : <canvas ref={canvas} aria-hidden="true" />;
}
