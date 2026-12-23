import { useRef, useState } from 'react';
import { Download, FileDown, Folder, GripVertical, Pencil, Plus, X, ImageOff } from 'lucide-react';
import { Thumbnail } from './AssetPreview';
import { Dialog } from './WorkbenchDialogs';
import { type Asset, canEditOriginal, title } from './workbench';
import {
  type ProjectState,
  type Shot,
  exportSheet,
  moveShot,
  newProject,
  projectAsset,
  timecode,
} from './selection-projects';

export function ProjectPicker({ state }: { state: ProjectState }) {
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
        <small className="fp-saved" role="status">
          {busy ? '保存中…' : '已保存'}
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

interface TrayProps {
  state: ProjectState;
  assets: Map<string, Asset>;
  root: string;
  open: (a: Asset, s: Shot) => void;
  download: (files: Asset[]) => void;
  more?: () => void;
  loading: boolean;
  editing: boolean;
}

export function ProjectTray({
  state,
  assets,
  root,
  open,
  download,
  more,
  loading,
  editing,
}: TrayProps) {
  const { project, ready, save, busy, conflict } = state;
  const shots = project?.shots ?? [];
  const [index, inspect] = useState<number>();
  const drag = useRef<number | null>(null);
  const [over, setOver] = useState<number>();
  const close = () => inspect(undefined);
  const shot = index === undefined ? undefined : shots[index];
  const file = shot ? assets.get(shot.assetId) : undefined;
  const files = [...new Set(shots.map((s) => s.assetId))].map((id) => assets.get(id));
  const available = files.filter(projectAsset);
  const missing = files.some((a) => !projectAsset(a));
  const unlisted = shots.some((s) => s.assetId && !assets.has(s.assetId));
  const downloadable = available.filter(canEditOriginal);
  const lost = shots.filter((s) => !s.assetId).length;
  const unavailable = lost > 0;
  const skipped = shots.filter((s) => {
    const item = assets.get(s.assetId);
    return !projectAsset(item) || !canEditOriginal(item);
  }).length;
  const disabled = busy || conflict || loading;
  const change = (next: Shot[]) => {
    if (project && next !== shots && !disabled) void save({ ...project, shots: next });
    close();
  };
  const canExport = !!project && shots.length > 0 && !missing && !loading;
  return (
    <section className="fp-project-tray fp-panel" aria-label="本片清单">
      <div className="fp-tray-title">
        <h2>本片清单</h2>
        <small>{shots.length} 个镜头</small>
      </div>
      {shots.length === 0 ? (
        <p className="fp-tray-help">
          {loading || busy ? '正在读取…' : '在右侧标记精彩片段或选择整份素材，加入后可拖动排序。'}
        </p>
      ) : (
        <div className="fp-shot-strip">
          {shots.map((s, i) => {
            const a = assets.get(s.assetId);
            const name = projectAsset(a) ? title(a) : s.assetId && more ? '尚未加载' : '素材不可用';
            return (
              <button
                key={i + ':' + s.assetId + ':' + s.startMs}
                aria-label={'镜头 ' + (i + 1) + ' · ' + name}
                title={name + ' ' + s.note + ' · 点击编辑或拖动排序'}
                className={'fp-shot' + (over === i ? ' drop' : '')}
                draggable={ready && !missing}
                onClick={() => inspect(i)}
                onDragStart={(e) => {
                  drag.current = i;
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(i + 1));
                }}
                onDragOver={(e) => {
                  if (drag.current !== null) {
                    e.preventDefault();
                    setOver(i);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag.current !== null && ready) change(moveShot(shots, drag.current, i));
                  drag.current = null;
                  setOver(undefined);
                }}
                onDragEnd={() => {
                  drag.current = null;
                  setOver(undefined);
                }}
              >
                <GripVertical />
                {projectAsset(a) ? <Thumbnail item={a} root={root} /> : <ImageOff />}
                <b>{String(i + 1).padStart(2, '0')}</b>
                {s.note && <span className="fp-shot-tag">{s.note}</span>}
              </button>
            );
          })}
        </div>
      )}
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
        <button disabled={!canExport} onClick={() => project && exportSheet(project, assets)}>
          <FileDown />
          导出剪辑单
        </button>
        {editing && (
          <button
            className="fp-primary"
            aria-label="下载清单原片"
            title={'下载 ' + downloadable.length + ' 份可用原片，同一文件只下载一次'}
            disabled={!downloadable.length || loading || (unlisted && !!more)}
            onClick={() => download(downloadable)}
          >
            <Download />
            下载原片
          </button>
        )}
      </div>
      {index !== undefined && shot && (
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
