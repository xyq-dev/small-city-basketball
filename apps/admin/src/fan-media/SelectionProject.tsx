import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Ellipsis,
  Play,
  Square,
  Undo2,
  Image as ImageIcon,
  Film,
  CloudCheck,
  FileDown,
  Folder,
  GripVertical,
  Pencil,
  Plus,
  X,
  ImageOff,
} from 'lucide-react';
import { Thumbnail } from './AssetPreview';
import { Dialog } from './WorkbenchDialogs';
import { type Asset, canEditOriginal, title } from './workbench';
import {
  type ProjectState,
  type Shot,
  exportSheet,
  moveShot,
  identity,
  compactTime,
  newProject,
  projectAsset,
  timecode,
} from './selection-projects';

export function ProjectPicker({ state, hasDraft }: { state: ProjectState; hasDraft?: boolean }) {
  const { projects, project, choose, save, ready, busy, draft } = state;
  const [mode, setMode] = useState<'create' | 'rename' | 'copy'>();
  const close = () => setMode(undefined);
  return (
    <>
      <label className="fp-project-picker">
        <Folder aria-hidden="true" />
        <select
          aria-label="切换项目"
          disabled={!ready || !projects.length}
          value={project?.id ?? ''}
          onChange={(e) => choose(e.target.value)}
        >
          {(!projects.length || draft?.version === 0) && (
            <option value={draft?.id ?? ''}>
              {draft?.name ?? (busy ? '正在加载…' : '选择或新建项目')}
            </option>
          )}
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <button
        title="新建项目"
        aria-label="新建项目"
        disabled={!ready}
        onClick={() => setMode('create')}
      >
        <Plus />
      </button>
      {project && (
        <button
          title="重命名项目"
          aria-label="重命名项目"
          disabled={!ready || project.shots.some((s) => !s.assetId)}
          onClick={() => setMode('rename')}
        >
          <Pencil />
        </button>
      )}
      {project && !state.problem && (
        <small className={'fp-saved' + (hasDraft ? ' draft' : '')} role="status">
          {hasDraft ? <Pencil /> : <CloudCheck />}
          {busy ? '保存中…' : hasDraft ? '选段草稿 · 未更新' : '项目已保存'}
        </small>
      )}
      {state.problem && (
        <div className="fp-save-alert" role="alert">
          {state.problem}
          {draft && !state.conflict && (
            <button disabled={busy} onClick={() => save(draft)}>
              重试保存
            </button>
          )}
          {draft && (
            <button disabled={busy} onClick={() => setMode('copy')}>
              另存副本
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              if (!draft || window.confirm('放弃尚未保存的改动并重新加载项目？')) state.reload();
            }}
          >
            重新加载
          </button>
        </div>
      )}
      {mode && (
        <Dialog
          name={mode === 'create' ? '新建项目' : mode === 'copy' ? '另存副本' : '重命名项目'}
          close={close}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name')).trim();
              if (!name || busy) return;
              void save(
                mode === 'rename' && project
                  ? { ...project, name }
                  : newProject(name, mode === 'copy' ? draft?.shots : []),
              );
              close();
            }}
          >
            <label>
              项目名称
              <input
                autoFocus
                required
                maxLength={60}
                pattern=".*\S.*"
                name="name"
                placeholder="例如：渔网杯开幕短片"
                defaultValue={
                  mode === 'create'
                    ? ''
                    : mode === 'copy'
                      ? project?.name.slice(0, 55) + ' 副本'
                      : project?.name
                }
              />
            </label>
            <p>仅在当前机构的本人账号下保存。选片不会更改原片或使用授权。</p>
            <div className="fp-actions">
              <button type="button" onClick={close}>
                取消
              </button>
              <button className="fp-primary" disabled={busy}>
                {mode === 'rename' ? '保存名称' : '创建项目'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

type DeliveryProps = Pick<TrayProps, 'state' | 'assets' | 'loading' | 'editing' | 'more'> & {
  download: (files: Asset[]) => void;
};
function originals(shots: Shot[], assets: Map<string, Asset>) {
  const files = [...new Set(shots.map((s) => s.assetId))].map((id) => assets.get(id));
  const available = files.filter(projectAsset);
  return {
    files,
    missing: files.length !== available.length,
    downloadable: available.filter(canEditOriginal),
    unlisted: shots.some((s) => s.assetId && !assets.has(s.assetId)),
  };
}
export function ProjectDelivery({
  state,
  assets,
  loading,
  editing,
  more,
  download,
}: DeliveryProps) {
  const { project, ready } = state,
    shots = project?.shots ?? [];
  const { missing, downloadable, unlisted } = originals(shots, assets);
  return (
    <div className="fp-delivery">
      <button
        aria-label="导出剪辑单"
        title="导出 CSV 剪辑单"
        disabled={!ready || !shots.length || missing || loading}
        onClick={() => project && exportSheet(project, assets)}
      >
        <FileDown />
        导出剪辑单
      </button>
      {editing && (
        <button
          className="fp-primary"
          aria-label="下载清单原片"
          title={'下载 ' + downloadable.length + ' 份可用原片，同一文件只下载一次'}
          disabled={!ready || !downloadable.length || loading || (unlisted && !!more)}
          onClick={() => download(downloadable)}
        >
          <Download />
          <span>下载原片</span>
          <b>{downloadable.length}</b>
        </button>
      )}
    </div>
  );
}
interface TrayProps {
  state: ProjectState;
  assets: Map<string, Asset>;
  root: string;
  open: (a: Asset, s: Shot) => void;
  more?: () => void;
  loading: boolean;
  editing: boolean;
  active?: Shot;
  playing?: boolean;
  playable?: boolean;
  toggle?: () => void;
  undo?: () => void;
}
function asDuration(a?: Asset, cut?: Shot) {
  if (!projectAsset(a) || a.kind !== 'video' || !cut) return null;
  const end = cut.endMs ?? a.durationMs;
  return end === null || end <= cut.startMs ? null : end - cut.startMs;
}
export function ProjectTray({
  state,
  assets,
  root,
  open,
  more,
  loading,
  editing,
  active,
  playing,
  playable,
  toggle,
  undo,
}: TrayProps) {
  const { project, ready, save, busy, conflict } = state;
  const shots = project?.shots ?? [];
  const [inspected, inspect] = useState<Shot>();
  const index = inspected ? shots.indexOf(inspected) : -1;
  const shot = shots[index],
    file = shot ? assets.get(shot.assetId) : undefined;
  const drag = useRef<Shot | null>(null),
    strip = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<number>();
  const close = () => inspect(undefined);
  const { files, missing, unlisted } = originals(shots, assets);
  const lost = shots.filter((s) => !s.assetId).length,
    unavailable = lost > 0;
  const skipped = shots.filter((s) => {
    const a = assets.get(s.assetId);
    return !projectAsset(a) || !canEditOriginal(a);
  }).length;
  const lengths = shots
    .filter((s) => assets.get(s.assetId)?.kind === 'video')
    .map((s) => asDuration(assets.get(s.assetId), s));
  const seconds =
    lengths.length && !missing && !lengths.includes(null)
      ? (lengths.reduce<number>((sum, v) => sum + (v ?? 0), 0) / 1000).toFixed(2)
      : undefined;
  const disabled = busy || conflict || loading || !ready || playing;
  const change = (next: Shot[]) => {
    if (project && next !== shots && !disabled) void save({ ...project, shots: next });
    close();
  };
  const activeIdx = active ? shots.findIndex((s) => identity(s) === identity(active)) : -1;
  useEffect(() => {
    const container = strip.current,
      el = container?.querySelector<HTMLElement>('.is-editing');
    if (!el || !container) return;
    const r = el.getBoundingClientRect(),
      b = container.getBoundingClientRect();
    if (r.left < b.left || r.right > b.right) container.scrollLeft += r.left - b.left;
    if (r.top < b.top || r.bottom > b.bottom) container.scrollTop += r.top - b.top;
  }, [activeIdx, playing]);
  return (
    <section className="fp-project-tray fp-panel" aria-label="本片清单">
      <div className="fp-tray-title">
        <h2>镜头清单</h2>
        <small>{shots.length} 个镜头</small>
        <span className="fp-summary">
          {files.filter(Boolean).length} 份原片{seconds && ' · 视频共 ' + seconds + ' 秒'}
        </span>
        <span className="fp-spacer" />
        {shots.length > 1 && (
          <span className="fp-drag-hint">
            <GripVertical />
            拖动排序
          </span>
        )}
        <button
          className="fp-undo"
          aria-label="撤销清单操作"
          title="撤销上一步清单编辑"
          disabled={!undo || disabled}
          onClick={undo}
        >
          <Undo2 />
        </button>
        <button className="fp-playlist" disabled={!playing && !playable} onClick={toggle}>
          {playing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
          {playing ? '停止连播' : '连播清单'}
        </button>
      </div>
      {missing || (editing && skipped > 0) ? (
        <div className="fp-actions fp-tray-actions">
          {unavailable && (
            <button
              disabled={disabled}
              onClick={() => {
                if (window.confirm('从本片清单移除 ' + lost + ' 个已失效镜头？其他镜头保持不变。'))
                  change(shots.filter((s) => !!s.assetId));
              }}
            >
              移除失效镜头（{lost}）
            </button>
          )}
          {unlisted && more ? (
            <button onClick={more} disabled={loading}>
              加载更多素材
            </button>
          ) : editing && skipped ? (
            <small>下载将跳过 {skipped} 个不可用镜头</small>
          ) : (
            missing && <small>有不可用素材，请移除</small>
          )}
        </div>
      ) : null}
      {!shots.length ? (
        <p className="fp-tray-help">
          {loading || busy
            ? '正在读取…'
            : '选择照片或用 I / O 标记视频片段，加入清单后可拖动排序。'}
        </p>
      ) : (
        <div className="fp-shot-strip" ref={strip}>
          {shots.map((s, i) => {
            const a = assets.get(s.assetId),
              valid = projectAsset(a),
              name = valid ? title(a) : s.assetId && more ? '尚未加载' : '素材不可用';
            const selected = i === activeIdx,
              length = asDuration(a, s);
            return (
              <article
                key={identity(s) + ':' + i}
                className={
                  'fp-take' + (over === i ? ' drop' : '') + (selected ? ' is-editing' : '')
                }
                draggable={!disabled && !missing}
                onDragStart={(e) => {
                  drag.current = s;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(i + 1));
                }}
                onDragOver={(e) => {
                  if (drag.current) {
                    e.preventDefault();
                    setOver(i);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag.current && ready && !missing)
                    change(moveShot(shots, shots.indexOf(drag.current), i));
                  drag.current = null;
                  setOver(undefined);
                }}
                onDragEnd={() => {
                  drag.current = null;
                  setOver(undefined);
                }}
              >
                <button
                  aria-label={'镜头 ' + (i + 1) + ' · ' + name}
                  title={name + ' · 点击定位，拖动排序'}
                  aria-pressed={selected}
                  className="fp-locate"
                  onClick={() => (valid ? open(a, s) : inspect(s))}
                >
                  <GripVertical className="fp-dragger" />
                  <span className="fp-shot-image">
                    {valid ? <Thumbnail item={a} root={root} bare shot={s} /> : <ImageOff />}
                    <b>{String(i + 1).padStart(2, '0')}</b>
                    {valid && (
                      <small>
                        {a.kind === 'image'
                          ? '照片'
                          : length !== null
                            ? (length / 1000).toFixed(2) + 's'
                            : '至片尾'}
                      </small>
                    )}
                  </span>
                  <span className="fp-shot-copy">
                    <strong>{valid ? s.note || name : name}</strong>
                    {valid && (
                      <>
                        <time>
                          {a.kind === 'image'
                            ? '整张照片'
                            : compactTime(s.startMs) +
                              ' – ' +
                              (s.endMs === null ? '片尾' : compactTime(s.endMs))}
                        </time>
                        <span>
                          {a.kind === 'image' ? <ImageIcon /> : <Film />}
                          {name}
                        </span>
                      </>
                    )}
                  </span>
                </button>
                <button
                  className="fp-edit-take"
                  disabled={playing}
                  title="修改备注、排序或移除"
                  aria-label={'编辑镜头 ' + (i + 1)}
                  onClick={() => inspect(s)}
                >
                  <Ellipsis />
                </button>
              </article>
            );
          })}
        </div>
      )}
      <div className="fp-guide">
        {['播放 / 暂停', '设置入点 / 出点', '前一帧 / 后一帧', '上一份 / 下一份', '退出专注'].map(
          (label, i) => (
            <div key={label}>
              {label}
              <span>
                {[['空格'], ['I', 'O'], [',', '.'], ['←', '→'], ['Esc']][i].map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </span>
            </div>
          ),
        )}
      </div>
      {shot && (
        <Dialog name={'镜头 ' + (index + 1)} close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const note = String(new FormData(e.currentTarget).get('note') ?? '').trim();
              change(shots.map((s, i) => (i !== index ? s : { ...s, note })));
            }}
          >
            {projectAsset(file) ? (
              <>
                <strong>{title(file)}</strong>
                <p>
                  {file.kind === 'image'
                    ? '照片'
                    : timecode(shot.startMs) +
                      ' – ' +
                      (shot.endMs === null ? '片尾' : timecode(shot.endMs))}{' '}
                  · 下载时保留完整原片
                </p>
                <label>
                  标签与备注
                  <input
                    name="note"
                    placeholder="如：进球、航拍、乡亲助威"
                    maxLength={80}
                    defaultValue={shot.note}
                  />
                </label>
                <button
                  type="button"
                  className="fp-link"
                  onClick={() => {
                    open(file, shot);
                    close();
                  }}
                >
                  定位素材
                </button>
              </>
            ) : (
              <p>
                {shot.assetId && more
                  ? '请先加载更多素材，再检查该镜头。'
                  : '原片已不可用，可从清单移除。'}
              </p>
            )}
            <div className="fp-actions">
              <button
                type="button"
                disabled={disabled || missing || !index}
                onClick={() => change(moveShot(shots, index, index - 1))}
              >
                前移
              </button>
              <button
                type="button"
                disabled={disabled || missing || index === shots.length - 1}
                onClick={() => change(moveShot(shots, index, index + 1))}
              >
                后移
              </button>
              <button
                type="button"
                disabled={disabled || lost > 1 || (unavailable && !!shot.assetId)}
                onClick={() => change(shots.filter((_, i) => i !== index))}
              >
                <X />
                移除
              </button>
              {projectAsset(file) && (
                <button className="fp-primary" disabled={disabled || unavailable}>
                  保存备注
                </button>
              )}
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
