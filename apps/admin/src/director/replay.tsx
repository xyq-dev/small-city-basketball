import { useEffect, useState } from 'react';
import { Repeat } from 'lucide-react';
import type { Studio } from './studio';

// Keep only the latest completed segment. Never record until the event has recording approval.
export function useReplay(studio: Studio, enabled: boolean, main?: MediaStream) {
  const [clip, save] = useState<Blob | null>(null);
  useEffect(() => {
    save(null);
    if (!enabled || !main || typeof MediaRecorder === 'undefined') return;
    let disposed = false,
      recorder: MediaRecorder | undefined,
      timeout: number;
    function record() {
      if (disposed || !main?.active) return;
      try {
        const r = new MediaRecorder(main, { videoBitsPerSecond: 5000000 });
        recorder = r;
        r.ondataavailable = (e) => {
          if (!disposed && e.data.size) save(e.data);
        };
        r.onstop = record;
        r.onerror = () => {
          disposed = true;
          studio.notice = '回放录制失败';
        };
        r.start();
        timeout = window.setTimeout(() => {
          if (r.state === 'recording') r.stop();
        }, 8000);
      } catch {
        studio.notice = '此浏览器不支持回放录制';
      }
    }
    record();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      if (recorder?.state === 'recording') recorder.stop();
      studio.endReplay();
    };
  }, [enabled, main, studio]);
  function play() {
    if (studio.replay) return studio.endReplay();
    if (!enabled || !clip || studio.ads.slot || !studio.program) return;
    const el = document.createElement('video');
    el.playsInline = true;
    el.muted = true;
    el.src = URL.createObjectURL(clip);
    studio.replay = el;
    const stop = () => {
      if (studio.replay === el) studio.endReplay();
    };
    el.onended = stop;
    el.onerror = stop;
    void el.play().catch(stop);
  }
  return (
    <button
      disabled={!studio.replay && (!enabled || !clip || !!studio.ads.slot || !studio.program)}
      title={enabled ? '回放全场主机位最近录完的 8 秒，保持现场声音' : '仅在已批准录制的直播中可用'}
      onClick={play}
    >
      <Repeat />
      {studio.replay ? '结束回放' : '精彩回放'}
    </button>
  );
}
