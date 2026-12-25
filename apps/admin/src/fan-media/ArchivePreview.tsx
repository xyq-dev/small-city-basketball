import { useContext, useRef, useState } from 'react';
import { CalendarClock, Clock, Expand, ImageOff, UserRound } from 'lucide-react';
import { Thumbnail } from './AssetPreview';
import { PreviewSources } from './preview-source';
import { canPreview, geometry, time, title } from './workbench';
import type { ArchiveAsset } from './archive-api';

export function dayLabel(day: string) {
  return Number(day.slice(5, 7)) + '月' + Number(day.slice(-2)) + '日';
}

export function fileTitle(a: ArchiveAsset) {
  return a.archiveName || title(a);
}

export function matchTitle(a: ArchiveAsset) {
  return a.homeTeamName && a.awayTeamName
    ? a.homeTeamName + ' vs ' + a.awayTeamName
    : a.eventName || (a.pending ? '待确认场次' : '未关联场次');
}

export function AssetLabel({
  root,
  item,
  details,
}: {
  root: string;
  item: ArchiveAsset;
  details: string;
}) {
  return (
    <span className="fa-file">
      <Thumbnail item={item} root={root} />
      <span>
        <strong title={fileTitle(item)}>{fileTitle(item)}</strong>
        <small title={details}>{details}</small>
      </span>
    </span>
  );
}

export function GalleryCard({
  item,
  root,
  checked,
  disabled,
  toggle,
  preview,
}: {
  item: ArchiveAsset;
  root: string;
  checked: boolean;
  disabled: boolean;
  toggle: () => void;
  preview: () => void;
}) {
  const label = fileTitle(item);
  const stamp = time(item.capturedAt || item.uploadedAt);
  return (
    <article className={'fa-card' + (checked ? ' selected' : '')}>
      <button
        aria-label={'预览 ' + label}
        title={[label, matchTitle(item), item.contributorName, stamp].filter(Boolean).join(' · ')}
        onClick={preview}
        disabled={disabled}
      >
        <Thumbnail item={item} root={root} bare={item.kind === 'image'} />
        <span className="fa-stamp">{stamp.slice(11)}</span>
      </button>
      <label className="fa-pick">
        <input
          type="checkbox"
          disabled={disabled}
          checked={checked}
          aria-label={'选择 ' + label}
          onChange={toggle}
        />
      </label>
    </article>
  );
}

export function ArchivePreview({ item: a, root }: { item: ArchiveAsset; root: string }) {
  const media = useRef<HTMLDivElement>(null);
  const source = useContext(PreviewSources).get(a);
  const [failed, fail] = useState('');
  const direct = root + '/items/' + a.id + '/preview';
  const url = source?.status === 'ready' && source.url !== failed ? source.url : direct;
  const [quality, setQuality] = useState(geometry(a).quality);
  const canView = canPreview(a) && source?.status !== 'denied';
  const daysAfter =
    a.capturedAt && a.uploadedAt
      ? (Date.parse(time(a.uploadedAt).slice(0, 10)) -
          Date.parse(time(a.capturedAt).slice(0, 10))) /
        86400000
      : 0;
  const format = (value?: string | null) =>
    value ? dayLabel(time(value).slice(0, 10)) + ' ' + time(value).slice(11) : '未提供';
  return (
    <aside className="fa-panel fa-inspector" aria-label="原片预览">
      <header className="fa-between">
        <h2>{a.kind === 'video' ? '视频' : '照片'}预览</h2>
        {canView && document.fullscreenEnabled && (
          <button
            aria-label="全屏预览"
            onClick={() => media.current?.requestFullscreen?.().catch(() => {})}
          >
            <Expand />
          </button>
        )}
      </header>
      <div className="fa-media" ref={media}>
        {!canView || failed === direct ? (
          <span>
            <ImageOff /> 暂时无法预览
          </span>
        ) : source?.status === 'pending' && !source.showDirectCover ? (
          <span>正在准备预览…</span>
        ) : a.kind === 'video' ? (
          <video
            controls
            playsInline
            controlsList="nodownload"
            preload="metadata"
            src={url}
            onLoadedMetadata={(e) => {
              if (source?.status !== 'ready' || !source.proxy)
                setQuality(
                  geometry(a, {
                    width: e.currentTarget.videoWidth,
                    height: e.currentTarget.videoHeight,
                  }).quality,
                );
            }}
            onError={() => fail(url)}
          />
        ) : (
          <img src={url} alt={fileTitle(a)} onError={() => fail(url)} />
        )}
      </div>
      <div className="fa-between">
        <h2>{matchTitle(a)}</h2>
        {quality && <small className="fa-badge">{quality}</small>}
      </div>
      <dl>
        <div>
          <dt>
            <UserRound />
            投稿人
          </dt>
          <dd>{a.contributorName || '未署名'}</dd>
        </div>
        <div>
          <dt>
            <CalendarClock />
            {a.timeSource === 'file' ? '文件时间' : '拍摄时间'}
          </dt>
          <dd>{format(a.capturedAt)}</dd>
        </div>
        <div>
          <dt>
            <Clock />
            上传时间
          </dt>
          <dd>
            {format(a.uploadedAt)}{' '}
            {daysAfter > 0 && (
              <small className="fa-badge teal">{daysAfter === 1 ? '次日补传' : '补传'}</small>
            )}
          </dd>
        </div>
      </dl>
      {(a.pending || a.archiveNote || a.tags.length > 0) && (
        <div className="fa-footnote">
          {a.pending && (
            <p>{a.basis === 'upload' ? '缺少拍摄时间，暂按上传日显示。' : '比赛信息待确认。'}</p>
          )}
          {a.archiveNote && <p>{a.archiveNote}</p>}
          {a.tags.map((tag) => (
            <small className="fa-badge" key={tag}>
              {tag}
            </small>
          ))}
        </div>
      )}
    </aside>
  );
}
