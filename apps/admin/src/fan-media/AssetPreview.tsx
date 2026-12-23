import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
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
  Ellipsis,
  Film,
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

import { ClipControls, type ClipOptions } from './ClipControls';
import { PreviewFrame } from './PreviewFrame';
import { projectAsset, type Shot } from './selection-projects';
import './clip-preview.css';

function canPreview(a: Asset) {
  return (
    a.status !== 'withdrawn' &&
    a.peopleClearance !== 'blocked' &&
    a.cosStored !== false &&
    (a.bytesReceived === undefined || a.bytesReceived === a.byteLength)
  );
}

export function Thumbnail({
  item,
  root,
  shot,
  bare,
}: {
  item: Asset;
  root: string;
  shot?: Shot;
  bare?: boolean;
}) {
  const slot = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState('');
  const allowed = canPreview(item) && (!shot || (shot.assetId === item.id && projectAsset(item)));
  useEffect(() => {
    if (!allowed) return;
    if (!slot.current || !window.IntersectionObserver) {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    io.observe(slot.current);
    return () => io.disconnect();
  }, [allowed]);
  if (!allowed)
    return <span className="fp-thumb">{item.status === 'withdrawn' ? '已撤回' : '不可预览'}</span>;
  const url = root + '/items/' + item.id + '/preview';
  const end = shot?.endMs ?? item.durationMs;
  const length =
    shot && end ? ((end - shot.startMs) / 1000).toFixed(2) + 's' : clock(item.durationMs);
  return (
    <span className="fp-thumb" ref={slot}>
      {failed === url ? (
        <ImageOff />
      ) : (
        visible &&
        (item.kind === 'video' ? (
          <PreviewFrame
            key={url + ':' + (shot?.startMs ?? 0)}
            url={url}
            startMs={shot?.startMs ?? 0}
          />
        ) : (
          <img
            key={url}
            src={url}
            loading="lazy"
            decoding="async"
            alt=""
            onError={() => setFailed(url)}
          />
        ))
      )}
      {!bare && (
        <span className="fp-runtime">
          {item.kind === 'video' ? (
            <>
              {!shot && <Play size={12} fill="currentColor" />}
              {length}
            </>
          ) : shot ? (
            '照片'
          ) : (
            <Photo size={16} />
          )}
        </span>
      )}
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
interface PreviewProps extends ClipOptions {
  onSequencePhotoReady?: () => void;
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
}
// Preserve local playback during layout changes but never reuse a frame for another asset or range.
export function Preview(props: PreviewProps) {
  const { root, item, initialRange, playingSequence } = props;
  const key = JSON.stringify([
    root,
    item.id,
    item.kind,
    initialRange?.startMs,
    initialRange?.endMs,
    !!playingSequence,
    canPreview(item),
  ]);
  return <Player key={key} {...props} />;
}
function Player({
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
  onSequencePhotoReady,
  ...clip
}: PreviewProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [zoom, setZoom] = useState(false),
    [error, setError] = useState(false);
  const url = root + '/items/' + a.id + '/preview';
  const usage = useLabel(a, scope);
  const downloadable = !!original(a, root, scope);
  const [actual, setActual] = useState<Info>({});

  const { playingSequence, onSequenceStop } = clip;
  const available = canPreview(a) && (!playingSequence || projectAsset(a));
  const { width, height, quality, direction } = geometry(a, {
    ...info,
    width: actual.width || info?.width,
    height: actual.height || info?.height,
  });
  const videoItem = a.kind === 'video';
  const name = title(a);
  const canAdd = canAddShot && !busy && projectAsset(a) && !playingSequence;
  const details = [
    width && height ? aspect(width, height) : quality,
    videoItem && info?.fps ? Number(info.fps.toFixed(2)) + ' fps' : null,
    a.contentType.split('/')[1]?.toUpperCase(),
  ]
    .filter(Boolean)
    .join('  ·  ');
  const pop = useRef<HTMLDetailsElement>(null);
  const finished = useRef(false);
  function stop(message?: string) {
    if (!playingSequence || finished.current) return;
    finished.current = true;
    onSequenceStop?.(message);
  }
  function end() {
    if (!playingSequence || finished.current) return;
    finished.current = true;
    clip.onSequenceEnd?.();
  }
  const unavailable = useEffectEvent(() => stop('素材已失效，连播已停止'));
  useEffect(() => {
    if (playingSequence && !available) unavailable();
  }, [playingSequence, available]);
  useLayoutEffect(() => {
    const v = video.current;
    if (!v) return;
    // Strict Mode can attach twice to the same video element.
    if (!v.hasAttribute('src')) v.src = url;
    return () => {
      if (!v.paused) v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, [error, available, url]);
  useEffect(() => {
    const v = video.current;
    if (!playingSequence || !available || !v) return;
    let timer: number;
    const reset = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => stop('视频加载超时，已停止连播'), 15000);
    };
    reset();
    v.addEventListener('timeupdate', reset);
    return () => {
      clearTimeout(timer);
      v.removeEventListener('timeupdate', reset);
    };
  }, [playingSequence, available, url]);
  function fail() {
    setError(true);
    stop('素材预览失败，连播已停止');
  }
  function navigate(delta: number) {
    if (playingSequence) stop();
    move(delta);
  }
  function close() {
    if (pop.current) pop.current.open = false;
  }
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (pop.current?.open && e.target instanceof Node && !pop.current.contains(e.target)) close();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  return (
    <div className="fp-cut">
      <div className="fp-player">
        {!available ? (
          <div>{a.status === 'withdrawn' ? '投稿已撤回，停止预览' : '素材已失效，停止预览'}</div>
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
            playsInline
            preload="metadata"
            ref={video}
            controlsList="nodownload"
            onError={fail}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              const ms = Math.round(v.duration * 1000);
              if (!Number.isSafeInteger(ms) || ms <= 0 || ms > 86_400_000) return fail();
              setActual({ width: v.videoWidth, height: v.videoHeight, durationMs: ms });
            }}
          />
        ) : (
          <button
            className="fp-photo"
            aria-label="放大照片"
            onClick={() => {
              if (playingSequence) stop();
              else setZoom(true);
            }}
          >
            <img
              alt={name}
              src={url}
              onError={fail}
              onLoad={(e) => {
                setActual({
                  width: e.currentTarget.naturalWidth,
                  height: e.currentTarget.naturalHeight,
                });
                if (playingSequence && !finished.current) onSequencePhotoReady?.();
              }}
            />
            <Maximize2 />
          </button>
        )}
        <header className="fp-cut-head">
          <section>
            <h2 title={a.filename}>{name}</h2>
            <span>{details}</span>
          </section>
          <button
            onClick={toggle}
            aria-label={star ? '已精选' : '精选'}
            aria-pressed={star}
            title="本机精选（F）"
            disabled={!available || playingSequence}
          >
            <Star fill={star ? 'currentColor' : 'none'} />
          </button>
          <details
            ref={pop}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && pop.current?.open) {
                e.preventDefault();
                close();
                pop.current.querySelector('summary')?.focus();
              }
            }}
            onBlur={(e) => {
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
            }}
          >
            <summary aria-label="素材操作" title="素材信息、审核与下载">
              <Film />
              <span>{playingSequence ? '连播中' : '素材操作'}</span>
              <Ellipsis />
            </summary>
            <div className="fp-cut-pop">
              <b>
                {statuses[a.status]} · {quality} {direction} · {size(a.byteLength)}
              </b>
              <p>
                {a.filename} · {a.contentType} {width && height ? width + ' × ' + height : ''}
              </p>
              <p>
                投稿人 {a.contributorName || a.creditName || '未署名'} · {time(a.uploadedAt)}
              </p>
              {a.reviewNote && ['needs_changes', 'rejected'].includes(a.status) && (
                <p className="fp-cut-warning">{a.reviewNote}</p>
              )}
              <p className={downloadable && available ? 'is-allowed' : 'fp-cut-warning'}>{usage}</p>
              {!downloadable && available && <p>{blockedReason(a, scope)}，暂不可下载原片</p>}
              <div className="fp-cut-actions" onClick={close}>
                {canReview && a.status === 'pending_review' && (
                  <>
                    <button onClick={() => review('return')} disabled={busy || playingSequence}>
                      退回修改
                    </button>
                    <button onClick={() => review('approve')} disabled={busy || playingSequence}>
                      审核入库
                    </button>
                  </>
                )}
                {canAssign && a.source === 'DIRECT' && (
                  <button onClick={() => review('assign')} disabled={busy || playingSequence}>
                    {a.assignedEventId ? '更改关联赛事' : '关联赛事'}
                  </button>
                )}
                {canPack && (
                  <button onClick={pack} disabled={busy || !available || playingSequence}>
                    <FolderPlus />
                    加入剪辑包
                  </button>
                )}
                <button
                  onClick={download}
                  disabled={busy || !downloadable || !available || playingSequence}
                  title={!downloadable ? blockedReason(a, scope) : '保存到电脑'}
                >
                  <Download />
                  下载原片
                </button>
              </div>
            </div>
          </details>
        </header>
        <button
          className="fp-cut-prev"
          disabled={index <= 0}
          aria-label="上一份"
          title="上一份（←）"
          onClick={() => navigate(-1)}
        >
          <ChevronLeft />
        </button>
        <button
          className="fp-cut-next"
          disabled={index < 0 || index + 1 >= total}
          aria-label="下一份"
          title="下一份（→）"
          onClick={() => navigate(1)}
        >
          <ChevronRight />
        </button>
      </div>
      {zoom && available && <Lightbox src={url} alt={name} onClose={() => setZoom(false)} />}
      {available &&
        (videoItem && !error ? (
          <ClipControls
            key={actual.durationMs ?? 0}
            sampleUrl={
              !playingSequence &&
              a.byteLength > 0 &&
              a.byteLength <= 16 * 1024 * 1024 &&
              !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection
                ?.saveData
                ? url
                : undefined
            }
            video={video}
            fps={info?.fps}
            duration={actual.durationMs ?? 0}
            enabled={canAdd}
            add={onAddShot}
            {...clip}
            onSequenceStop={stop}
            onSequenceEnd={end}
          />
        ) : (
          <div className="fp-cut-commands">
            <span>
              {videoItem
                ? '视频预览失败'
                : clip.editingIndex !== undefined
                  ? '已选整张照片'
                  : '照片 · 整张加入'}
            </span>
            <button
              className="fp-primary"
              aria-label="加入清单"
              disabled={!canAdd || clip.editingIndex !== undefined}
              onClick={() => onAddShot(0, null)}
            >
              <Plus />
              {videoItem ? '整段加入清单' : '加入清单'}
            </button>
          </div>
        ))}
    </div>
  );
}

function aspect(width: number, height: number) {
  let a = width,
    b = height;
  while (b) [a, b] = [b, a % b];
  return width / a + ':' + height / a;
}
