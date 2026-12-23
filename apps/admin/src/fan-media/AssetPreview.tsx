import { useEffect, useRef, useState } from 'react';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderPlus,
  Image as Photo,
  ImageOff,
  Maximize2,
  Play,
  Star,
  X,
  Info as About,
  RotateCw,
} from 'lucide-react';
import {
  blockedReason,
  clock,
  geometry,
  original,
  size,
  statuses,
  time,
  title,
  useLabel,
} from './workbench';
import type { Asset, Info, DownloadScope } from './workbench';

import { ClipControls } from './ClipControls';
import './clip-preview.css';

export function Thumbnail({ item, root }: { item: Asset; root: string }) {
  const slot = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (item.status === 'withdrawn') return;
    if (!slot.current || !window.IntersectionObserver) {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '100px',
    });
    io.observe(slot.current);
    return () => io.disconnect();
  }, [item.status]);
  if (item.status === 'withdrawn') return <span className="fp-thumb">已撤回</span>;
  const url = root + '/items/' + item.id + '/preview';
  // Detach off-screen video sources to release decoders and avoid loading the entire gallery.
  return (
    <span className="fp-thumb" ref={slot}>
      {failed ? (
        <ImageOff />
      ) : (
        visible &&
        (item.kind === 'video' ? (
          <video
            preload="metadata"
            muted
            playsInline
            src={url + '#t=0.15'}
            onError={() => setFailed(true)}
            aria-hidden="true"
          />
        ) : (
          <img src={url} loading="lazy" decoding="async" alt="" onError={() => setFailed(true)} />
        ))
      )}
      <span className="fp-runtime">
        {item.kind === 'video' ? (
          <>
            <Play size={12} fill="currentColor" />
            {clock(item.durationMs)}
          </>
        ) : (
          <Photo size={16} />
        )}
      </span>
    </span>
  );
}
export function Lightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog className="fp-lightbox" ref={ref} onCancel={onClose}>
      <button onClick={onClose} aria-label="关闭大图">
        <X />
      </button>
      <button
        onClick={() => setBig(!big)}
        className={big ? 'zoom' : ''}
        aria-label={big ? '适应屏幕' : '查看原图'}
      >
        <img alt={alt} src={src} />
      </button>
    </dialog>
  );
}
interface PreviewProps {
  item: Asset;
  info?: Info;
  root: string;
  star: boolean;
  scope?: DownloadScope;
  index: number;
  total: number;
  toggle: () => void;
  move: (delta: number) => void;
  download: () => void;
  pack: () => void;
  busy: boolean;
  canPack: boolean;
  review: (cmd: 'approve' | 'return' | 'assign') => void;
  canReview: boolean;
  canAssign: boolean;
  onAddShot: (startMs: number, endMs: number | null) => void;
  canAddShot: boolean;
  initialRange?: { startMs: number; endMs: number | null };
}
export function Preview({
  item: a,
  scope,
  info,
  root,
  star,
  index,
  total,
  toggle,
  move,
  download,
  pack,
  busy,
  canPack,
  review,
  canReview,
  canAssign,
  onAddShot,
  canAddShot,
  initialRange,
}: PreviewProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [zoom, setZoom] = useState(false),
    [error, setError] = useState(false);
  const url = root + '/items/' + a.id + '/preview';
  const usage = useLabel(a, scope);
  const downloadable = !!original(a, root, scope);
  const [actual, setActual] = useState<Info>({});
  const [showInfo, setShowInfo] = useState(false);
  const { width, height, quality, direction } = geometry(a, {
    ...info,
    width: actual.width || info?.width,
    height: actual.height || info?.height,
  });
  const videoItem = a.kind === 'video';
  const name = title(a);
  const canAdd = canAddShot && !busy && a.status !== 'withdrawn' && a.status !== 'rejected';
  const details = [
    quality,
    videoItem && info?.fps ? Number(info.fps.toFixed(2)) + ' fps' : null,
    direction === '未知' ? null : direction,
    size(a.byteLength),
  ]
    .filter(Boolean)
    .join('  ·  ');

  return (
    <div className="fp-cut">
      <div className="fp-cut-head">
        <h2>素材预览</h2>
        <button
          disabled={index <= 0}
          aria-label="上一份"
          title="上一份（←）"
          onClick={() => move(-1)}
        >
          <ChevronLeft />
          上一条
        </button>
        <span>
          {index + 1} / {total}
        </span>
        <button
          disabled={index + 1 >= total}
          aria-label="下一份"
          title="下一份（→）"
          onClick={() => move(1)}
        >
          下一条
          <ChevronRight />
        </button>
      </div>
      <div className="fp-player">
        {a.status === 'withdrawn' ? (
          <div>投稿已撤回，停止预览</div>
        ) : error ? (
          <div>
            <ImageOff />
            <p>暂时无法预览，请检查网络或浏览器格式支持</p>
            <button
              onClick={() => {
                setError(false);
                setActual({});
              }}
            >
              <RotateCw />
              重新加载
            </button>
          </div>
        ) : videoItem ? (
          <video
            src={url}
            aria-label={name}
            controls
            playsInline
            preload="metadata"
            ref={video}
            controlsList="nodownload"
            onError={() => setError(true)}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              const ms = Math.round(v.duration * 1000);
              const durationMs = ms > 0 && ms <= 86_400_000 ? ms : undefined;
              setActual({ width: v.videoWidth, height: v.videoHeight, durationMs });
              if (durationMs && initialRange && initialRange.startMs < durationMs)
                v.currentTime = initialRange.startMs / 1000;
            }}
          />
        ) : (
          <button className="fp-photo" aria-label="放大照片" onClick={() => setZoom(true)}>
            <img
              alt={name}
              src={url}
              onError={() => setError(true)}
              onLoad={(e) =>
                setActual({
                  width: e.currentTarget.naturalWidth,
                  height: e.currentTarget.naturalHeight,
                })
              }
            />
            <Maximize2 />
          </button>
        )}
      </div>
      {zoom && a.status !== 'withdrawn' && (
        <Lightbox src={url} alt={name} onClose={() => setZoom(false)} />
      )}
      <div className="fp-cut-name">
        <h2 title={a.filename}>{name}</h2>
        <button
          onClick={toggle}
          aria-label={star ? '已精选' : '精选'}
          aria-pressed={star}
          title="本机精选（F）"
        >
          <Star fill={star ? 'currentColor' : 'none'} />
        </button>
        <span className={downloadable ? 'is-allowed' : ''}>{usage}</span>
      </div>
      <div className="fp-cut-meta">
        <span>{details}</span>
        <button
          onClick={() => setShowInfo(!showInfo)}
          aria-expanded={showInfo}
          title="查看投稿与文件信息"
        >
          <About />
          {statuses[a.status]}
        </button>
      </div>
      {showInfo && (
        <p className="fp-cut-more">
          {a.filename} · {a.contentType} {width && height ? width + ' × ' + height : ''}
          <br />
          投稿人 {a.contributorName || a.creditName || '未署名'} · {time(a.uploadedAt)}
        </p>
      )}
      {a.reviewNote && ['needs_changes', 'rejected'].includes(a.status) && (
        <p className="fp-cut-warning">{a.reviewNote}</p>
      )}
      {a.status !== 'withdrawn' &&
        (videoItem && !error ? (
          <ClipControls
            key={actual.durationMs ?? 0}
            video={video}
            fps={info?.fps}
            duration={actual.durationMs ?? 0}
            enabled={canAdd}
            add={onAddShot}
            initialRange={initialRange}
          />
        ) : (
          <button
            className="fp-primary fp-cut-add"
            aria-label="加入清单"
            disabled={!canAdd}
            onClick={() => onAddShot(0, null)}
          >
            <Plus />
            {videoItem ? '整段加入清单' : '加入清单'}
          </button>
        ))}
      <div className="fp-cut-actions">
        {canReview && a.status === 'pending_review' && (
          <>
            <button onClick={() => review('return')} disabled={busy}>
              退回修改
            </button>
            <button onClick={() => review('approve')} disabled={busy}>
              审核入库
            </button>
          </>
        )}
        {canAssign && a.source === 'DIRECT' && (
          <button onClick={() => review('assign')} disabled={busy}>
            {a.assignedEventId ? '更改关联赛事' : '关联赛事'}
          </button>
        )}
        {canPack && (
          <button onClick={pack} disabled={busy}>
            <FolderPlus />
            加入剪辑包
          </button>
        )}
        <button
          onClick={download}
          disabled={busy || !downloadable}
          title={!downloadable ? blockedReason(a, scope) : '保存到电脑'}
        >
          <Download />
          下载原片
        </button>
      </div>
      {!downloadable && a.status !== 'withdrawn' && (
        <div className="fp-cut-warning">{blockedReason(a, scope)}，暂不可下载原片</div>
      )}
    </div>
  );
}
