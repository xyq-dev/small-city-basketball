import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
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
  CheckCircle2,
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
}: PreviewProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [zoom, setZoom] = useState(false),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  const url = root + '/items/' + a.id + '/preview';
  const g = geometry(a, info);
  const usage = useLabel(a, scope);
  const downloadable = !!original(a, root, scope);
  const [actual, setActual] = useState<Info>({});
  const w = info?.width || actual.width || g.width,
    h = info?.height || actual.height || g.height;
  const videoItem = a.kind === 'video';
  const name = title(a);
  const fields = [
    ['分辨率', w && h ? w + ' × ' + h : '未知'],
    [
      videoItem ? '平均帧率' : '像素',
      videoItem
        ? info?.fps
          ? Number(info.fps.toFixed(2)) + ' fps'
          : '未知'
        : w && h
          ? ((w * h) / 1e6).toFixed(1) + ' MP'
          : '未知',
    ],
    ['文件大小', size(a.byteLength)],
    [
      '格式',
      a.contentType === 'video/quicktime'
        ? 'MOV'
        : a.contentType.split('/')[1]?.toUpperCase() || '未知',
    ],
    ['画面方向', geometry(a, { width: w || undefined, height: h || undefined }).direction],
    ['投稿人', a.contributorName || a.creditName || '未署名'],
  ];
  useEffect(() => {
    function space(e: KeyboardEvent) {
      if (
        e.code !== 'Space' ||
        !video.current ||
        e.target instanceof HTMLButtonElement ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLVideoElement ||
        document.querySelector('dialog[open]')
      )
        return;
      e.preventDefault();
      if (video.current.paused) void video.current.play().catch(() => {});
      else video.current.pause();
    }
    document.addEventListener('keydown', space);
    return () => document.removeEventListener('keydown', space);
  }, []);
  return (
    <>
      <div className="fp-preview-head">
        <h2>素材预览</h2>
        <div className="fp-row">
          <button
            disabled={index <= 0}
            onClick={() => move(-1)}
            aria-label="上一份"
            title="上一份（←）"
          >
            <ChevronLeft />
          </button>
          <span>
            {index + 1} / {total}
          </span>
          <button
            disabled={index + 1 >= total}
            onClick={() => move(1)}
            aria-label="下一份"
            title="下一份（→）"
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="fp-player" key={retry}>
        {a.status === 'withdrawn' ? (
          <div>投稿已撤回，停止预览</div>
        ) : error ? (
          <div>
            <ImageOff />
            <p>暂时无法预览，请检查网络或浏览器格式支持</p>
            <button
              onClick={() => {
                setError(false);
                setRetry(retry + 1);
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
            onLoadedMetadata={(e) =>
              setActual({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight })
            }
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
      {zoom && <Lightbox src={url} alt={name} onClose={() => setZoom(false)} />}
      <div className="fp-title">
        <h2 title={a.filename}>{name}</h2>
        <button
          onClick={toggle}
          aria-pressed={star}
          className={star ? 'fp-picked' : ''}
          title="本机精选（F）"
        >
          <Star fill={star ? 'currentColor' : 'none'} />
          {star ? '已精选' : '精选'}
        </button>
      </div>
      <div className="fp-chips">
        <span className={['accepted', 'adopted'].includes(a.status) ? 'fp-ok' : ''}>
          ●　{statuses[a.status]}
        </span>
        <span className={!downloadable ? '' : 'fp-ok'}>
          {downloadable && <CheckCircle2 />}
          {usage}
        </span>
        <small>{time(a.uploadedAt)}</small>
      </div>
      {a.reviewNote && ['needs_changes', 'rejected'].includes(a.status) && (
        <p className="fp-reason">{a.reviewNote}</p>
      )}
      {canReview && a.status === 'pending_review' && (
        <div className="fp-review">
          <button onClick={() => review('return')} disabled={busy}>
            退回修改
          </button>
          <button onClick={() => review('approve')} disabled={busy}>
            审核入库
          </button>
        </div>
      )}
      <dl className="fp-facts">
        {fields.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd title={value}>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="fp-actions">
        {canPack && (
          <button onClick={pack} disabled={busy}>
            <FolderPlus />
            加入剪辑包
          </button>
        )}
        <button
          className="fp-primary"
          onClick={download}
          disabled={busy || !downloadable}
          title={!downloadable ? blockedReason(a, scope) : '保存到电脑'}
        >
          <Download />
          下载原片
        </button>
      </div>
      {!downloadable && a.status !== 'withdrawn' && (
        <div className="fp-hint">{blockedReason(a, scope)}，暂不可下载原片</div>
      )}
      {canAssign && a.source === 'DIRECT' && (
        <button className="fp-link" onClick={() => review('assign')}>
          {a.assignedEventId ? '更改关联赛事' : '关联赛事'}
        </button>
      )}
      <div className="fp-keys">
        <ArrowLeft />
        <ArrowRight /> 切换　<kbd>F</kbd> 精选{' '}
        {videoItem && (
          <>
            　<kbd>空格</kbd> 播放 / 暂停
          </>
        )}
      </div>
    </>
  );
}
