import { useEffect, useRef, useState } from 'react';
import { ApiError, type ApiClient } from '../api/client';
import { type Asset, title } from './workbench';

export interface Shot {
  assetId: string;
  startMs: number;
  endMs: number | null;
  note: string;
}
export interface Project {
  id: string;
  name: string;
  version: number;
  shots: Shot[];
}
export const maxShots = 100;
export function projectAsset(a?: Asset): a is Asset {
  return (
    !!a &&
    ['pending_review', 'needs_changes', 'accepted', 'adopted'].includes(a.status) &&
    a.peopleClearance !== 'blocked' &&
    a.cosStored !== false &&
    (a.bytesReceived === undefined || a.bytesReceived === a.byteLength)
  );
}

export function newProject(name: string, shots: Shot[] = []): Project {
  return { id: crypto.randomUUID(), name, version: 0, shots };
}
export function moveShot(shots: Shot[], from: number, to: number) {
  if (from === to || !shots[from] || !shots[to]) return shots;
  const next = shots.slice();
  next.splice(from, 1);
  next.splice(to, 0, shots[from]);
  return next;
}
export function identity(s: Shot) {
  // Notes and ordering are mutable. The API may return multiple copies of a range.
  return JSON.stringify([s.assetId, s.startMs, s.endMs]);
}
// Only address a range when it still identifies exactly one shot.
export function uniqueShotIndex(shots: Shot[], target?: string) {
  if (!target) return -1;
  let found = -1;
  for (let i = 0; i < shots.length; i++) {
    if (identity(shots[i]) !== target) continue;
    if (found >= 0) return -1;
    found = i;
  }
  return found;
}
export function compactTime(ms: number) {
  const t = timecode(ms);
  return ms >= 3600000 ? t : t.slice(3);
}
export function timecode(ms: number) {
  return (
    [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  );
}
function cell(value: string) {
  // Quoting alone doesn't neutralize formulas in a spreadsheet.
  const str = value.replace(/[\u0000-\u001f]/g, ' ');
  return (
    '"' + (/^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(str) ? "'" : '') + str.replaceAll('"', '""') + '"'
  );
}
export function selectionCSV(shots: Shot[], assets: Map<string, Asset>) {
  const rows = [['序号', '原始文件名', '素材标题', '类型', '入点', '出点', '分段备注', '素材编号']];
  shots.forEach((s, i) => {
    const a = assets.get(s.assetId);
    if (!projectAsset(a)) throw new Error('清单中有无法读取的素材，请刷新后重试');
    const video = a.kind === 'video';
    rows.push([
      String(i + 1),
      a.filename,
      title(a),
      video ? '视频' : '照片',
      video ? timecode(s.startMs) : '',
      video ? (s.endMs === null ? '片尾' : timecode(s.endMs)) : '',
      s.note,
      a.id,
    ]);
  });
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
export function exportSheet(project: Project, assets: Map<string, Asset>) {
  const blob = new Blob([selectionCSV(project.shots, assets)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = project.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') + '-剪辑单.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// The shell owns this object only while this account and organization are active.
export interface ProjectSession {
  draft?: Project;
  active?: string;
  pending?: Promise<void>;
}
export function useProjects(
  client: ApiClient,
  root: string,
  userId: string,
  store?: ProjectSession,
  onSaved?: (project: Project) => void,
) {
  const local = useRef<ProjectSession>({});
  const session = store ?? local.current;
  const url = root + '/projects';
  const [projects, setProjects] = useState<Project[]>([]);
  const activeKey = 'scb:fan:active:' + root + ':' + userId;
  const [active, setActive] = useState(session.active);
  function choose(id: string) {
    try {
      sessionStorage.setItem(activeKey, id);
    } catch {
      /* The shell still remembers this project. */
    }
    session.active = id;
    setActive(id);
  }
  const [draft, setDraft] = useState<Project>();
  const [busy, setBusy] = useState(true);
  const [problem, fail] = useState('');
  const [conflict, setConflict] = useState(false);
  const [revision, bump] = useState(0);
  const writing = useRef(false);
  // Keep the last confirmed timeline visible during POST. Swapping to the
  // tentative timeline unmounts the editor before the write is acknowledged.
  const confirmed = projects.find((p) => p.id === active) ?? projects[0];
  const project = busy ? confirmed : (draft ?? confirmed);
  // Restore only the project ID and only after verifying membership and fetching this account’s projects.
  useEffect(() => {
    const ctl = new AbortController();
    setBusy(true);
    void Promise.resolve(session.pending)
      .then(() =>
        client.request<{ projects: Project[] }>(url, {
          signal: ctl.signal,
          headers: { 'X-Project-User': userId },
        }),
      )
      .then(({ data }) => {
        if (ctl.signal.aborted) return;
        if (!Array.isArray(data.projects)) throw new Error();
        setProjects(data.projects);
        // A previous route may have unmounted while awaiting a POST.
        let preferred = session.active;
        try {
          preferred ??= sessionStorage.getItem(activeKey) ?? undefined;
        } catch {
          /* Memory only. */
        }
        setActive(data.projects.find((p) => p.id === preferred)?.id);
        const edit = session.draft;
        const remote = data.projects.find((p) => p.id === edit?.id);
        const stale = !!edit && (remote?.version ?? 0) !== edit.version;
        setDraft(edit);
        fail(stale ? '项目已在其他页面更新，当前修改尚未保存' : edit ? '上次修改尚未保存' : '');
        setConflict(stale);
      })
      .catch((err) => {
        if (!ctl.signal.aborted)
          fail(
            err instanceof ApiError && err.apiCode === 'PROJECT_ACCOUNT_CHANGED'
              ? err.message
              : '项目读取失败，请重新加载',
          );
      })
      .finally(() => {
        if (!ctl.signal.aborted) setBusy(false);
      });
    return () => ctl.abort();
  }, [url, client, userId, revision, session, activeKey]);
  useEffect(() => {
    if (!draft) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft]);

  function save(next: Project) {
    if (busy || writing.current) return;
    session.draft = next;
    session.pending = write(next);
    return session.pending;
  }
  async function write(next: Project) {
    writing.current = true;
    setBusy(true);
    setDraft(next);
    fail('');
    setConflict(false);
    try {
      const { data } = await client.request<Project>(url, {
        method: 'POST',
        headers: { 'X-Project-User': userId },
        body: JSON.stringify(next),
      });
      if (data.id !== next.id || data.version !== next.version + 1 || !Array.isArray(data.shots))
        throw new Error('保存结果不完整，请重新核对');
      session.draft = undefined;
      onSaved?.(data);
      choose(data.id);
      setProjects((prev) => [data, ...prev.filter((p) => p.id !== data.id)]);
      setDraft(undefined);
    } catch (e) {
      const stale = e instanceof ApiError && e.status === 409;
      setConflict(stale);
      fail(
        stale
          ? '项目已在其他页面更新，当前修改尚未保存'
          : e instanceof Error
            ? e.message
            : '保存失败，请重试',
      );
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return {
    project,
    projects,
    choose,
    busy,
    save,
    problem,
    conflict,
    draft,
    reload: () => {
      if (!busy) {
        if (draft) session.draft = undefined;
        bump((v) => v + 1);
      }
    },
    ready: !busy && !problem,
  };
}
export type ProjectState = ReturnType<typeof useProjects>;
