import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import wxIcon from './platform-assets/wx-icon.svg';
import dyIcon from './platform-assets/dy-icon.svg';
import wxBack from './platform-assets/wx-bg.svg';
import dyBack from './platform-assets/dy-bg.svg';
type Canvas = RefObject<HTMLCanvasElement | null>;
type Lane = 'dy' | 'wx';
export function Preview({ canvas }: { canvas: Canvas }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const draw = () => {
      if (canvas.current) ctx.drawImage(canvas.current, 0, 0, ctx.canvas.width, ctx.canvas.height);
    };
    draw();
    const timer = window.setInterval(draw, 80);
    return () => window.clearInterval(timer);
  }, [canvas]);
  return <canvas aria-label="本机节目预览" width={768} height={432} ref={ref} />;
}
export function PlatformTitle({ lane, children }: { lane: Lane; children: ReactNode }) {
  return (
    <div className="dp-platform-title">
      <span className="dp-brand">
        <img alt="" src={lane === 'dy' ? dyBack : wxBack} />
        <img alt="" src={lane === 'dy' ? dyIcon : wxIcon} />
      </span>
      {children}
    </div>
  );
}
