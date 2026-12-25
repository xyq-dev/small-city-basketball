import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Images,
  Maximize2,
  Minimize2,
  Download,
  Star,
  Plus,
  Search,
  LayoutGrid,
  AlignJustify,
  Settings2,
  SlidersHorizontal,
  RefreshCw,
  Check,
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  FolderPlus,
  X,
} from 'lucide-react';
import type { RegistrationWorkspace } from '../registration/shared';
import { geometry, initialFilters, matches, size, statuses, time, title } from './workbench';
import type { Asset, Filters, Library as LibraryResponse, DownloadScope } from './workbench';
import { Dialog, ActionDialog, ExtraFilters, useTransfers } from './WorkbenchDialogs';
import type { Action } from './WorkbenchDialogs';
import { Preview, Thumbnail } from './AssetPreview';
import { useCutSession, validCut } from './cut-session';
import { usePlayback } from './usePlayback';
import { ProjectPicker, ProjectTray, ProjectDelivery } from './SelectionProject';
import {
  maxShots,
  uniqueShotIndex,
  identity,
  type Project,
  type ProjectState,
  useProjects,
  newProject,
  projectAsset,
  type ProjectSession,
  type Shot,
} from './selection-projects';
import { useLibrary, useVideoInfo } from './useLibrary';
import { PreviewSources, usePreviewSources } from './preview-source';
import './workbench.css';
import { ArchiveDesk } from './ArchiveDesk';

const sections = [
  ['all', '全部素材'],
  ['favorites', '我的精选'],
  ['review', '待审核'],
  ['history', '下载记录'],
] as const;
type Props = { context: RegistrationWorkspace; session?: ProjectSession };
export function FanLibraryPage(p: Props) {
  if (!p.context.organizationId) return <p>请先进入机构工作台。</p>;
  return (
    <LibrarySession
      {...p}
      key={p.context.organizationId + ':' + p.context.userId}
      org={p.context.organizationId}
    />
  );
}

function LibrarySession(p: Props & { org: string }) {
  const [expired, expire] = useState(false);
  if (expired) return <p role="alert">登录状态已失效，请重新登录或刷新页面。</p>;
  return (
    <Library
      {...p}
      onExpired={() => {
        // Drop the whole library, including the queue and any painted frames,
        // before asking the shell to reconcile its current session.
        expire(true);
        void p.context.onSessionRefresh().catch(() => {});
      }}
    />
  );
}

function readStars(key: string): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(ids)) return ids.filter((x) => typeof x === 'string');
  } catch {
    /* memory only */
  }
  return [];
}
function Library({
  context: { client, userId },
  org,
  session,
  onExpired,
}: Props & { org: string; onExpired: () => void }) {
  const root = '/v1/orgs/' + org + '/fan-media';
  const { ready, library, meta, intake, loading, error, sideError, more, reload, reloadMeta } =
    useLibrary(client, root);
  const [references, showReferences] = useState(false);
  const [archiveRevision, refreshArchive] = useState(0);
  const archiveEnabled = library.role === 'admin' && meta.archiveEnabled === true;
  const browsing = archiveEnabled && !references;
  const [section, setSection] = useState('all');
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [list, setList] = useState(false);
  const [studio, focusMode] = useState(false);
  const [tools, showTools] = useState(false);
  const [advanced, showAdvanced] = useState(false);
  const [batchOpen, showBatch] = useState(false);
  const [history, setHistory] = useState<{ after: Project; before: Project }>();
  const navigation = useRef(0);
  const change = useRef<{
    navigation: number;
    before?: Project;
    next: Project;
    source?: { target: string; assetId: string };
    updated?: Shot;
  }>(undefined);
  const projects: ProjectState = useProjects(client, root, userId, session, onSaved);
  const [location, setLocation] = useState<{ shot: Shot; revision: number; projectId?: string }>();
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [focus, focusId] = useState('');
  const [page, setPage] = useState(0);
  const [extra, showExtra] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, tell] = useState('');
  const starKey = 'scb:fan:stars:' + org + ':' + userId;
  const [stars, setStars] = useState(() => readStars(starKey));
  const grid = useRef<HTMLDivElement>(null);
  const { items, role } = library;
  const shots = projects.project?.shots;
  const used = useMemo(() => {
    const notes = new Map<string, string>();
    for (const s of shots ?? [])
      notes.set(s.assetId, ((notes.get(s.assetId) ?? '') + ' ' + s.note).trim());
    return notes;
  }, [shots]);
  const assets = useMemo(() => new Map(items.map((a) => [a.id, a])), [items]);
  // A date query can reach beyond the editor's first 400 files. Keep only
  // those extra original references in memory for the download queue.
  const [queueExtras, keepExtras] = useState<Map<string, Asset>>(new Map());
  const transferAssets = useMemo(
    () => (archiveEnabled && queueExtras.size ? new Map([...queueExtras, ...assets]) : assets),
    [archiveEnabled, assets, queueExtras],
  );
  function updateLibrary() {
    refreshArchive((n) => n + 1);
    reload();
  }
  const {
    open: openDownloads,
    dialog: transfer,
    trigger: transferTrigger,
    pendingIds,
  } = useTransfers(root, reloadMeta, transferAssets, meta.packs);
  // A reload can evict even a previously visible file from the first 400.
  // Keep the IDs of unfinished jobs, never reuse old grants after refresh.
  const queuedIdsRef = useRef(pendingIds);
  useLayoutEffect(() => {
    queuedIdsRef.current = pendingIds;
  }, [pendingIds]);
  useEffect(() => {
    keepExtras(new Map());
    if (!archiveEnabled || loading) return;
    const missing = [...queuedIdsRef.current].filter((id) => !assets.has(id));
    if (!missing.length) return;
    const ctl = new AbortController();
    (async () => {
      for (let i = 0; i < missing.length; i += 80) {
        const group = missing.slice(i, i + 80);
        const { data } = await client.request<LibraryResponse>(
          root + '/library?ids=' + group.map(encodeURIComponent).join(','),
          { signal: ctl.signal },
        );
        if (ctl.signal.aborted || data.role !== 'admin') return;
        keepExtras((prev) => {
          const next = new Map(prev);
          for (const id of group) next.delete(id);
          for (const item of data.items)
            if (group.includes(item.id) && queuedIdsRef.current.has(item.id))
              next.set(item.id, item);
          return next;
        });
      }
    })().catch(() => {
      if (!ctl.signal.aborted) tell('部分原片权限核验失败，请刷新素材后重试');
    });
    return () => ctl.abort();
  }, [archiveEnabled, assets, client, loading, root]);
  const teams = useMemo(
    () =>
      Array.from(
        new Set(
          items.flatMap((a) => [a.homeTeamName, a.awayTeamName]).filter((v): v is string => !!v),
        ),
      ).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [items],
  );
  const canPack = role !== 'event',
    canReview = role !== 'edit';
  const pack = meta.packs.find((p) => p.id === section);
  const missingPack = !pack && !sections.some(([id]) => id === section);
  const selectionScope = JSON.stringify([
    role,
    filters.use,
    pack?.id,
    pack?.purpose,
    pack?.brand,
    pack?.channels,
  ]);
  const scope: DownloadScope | undefined =
    pack ??
    (filters.use === 'promo' || filters.use === 'commercial'
      ? { purpose: filters.use }
      : undefined);
  const downloaded = new Map(meta.downloads.map((row) => [row.assetId, row.requestedAt]));
  const scoped = useMemo(
    () =>
      items.filter(
        (a) =>
          (!unusedOnly || !used.has(a.id)) &&
          (section === 'all' ||
            (section === 'review' && a.status === 'pending_review') ||
            (section === 'favorites' && stars.includes(a.id)) ||
            (section === 'history' && downloaded.has(a.id)) ||
            pack?.assetIds.includes(a.id)),
      ),
    [items, section, stars, meta, pack, unusedOnly, used],
  );
  const scan = !!(filters.quality || filters.direction || filters.fps);
  const candidates = useMemo(() => {
    if (!ready || browsing) return [];
    const base = { ...filters, quality: 0, direction: '', fps: 0 };
    const possible = scoped.filter((a) => matches(a, base, undefined, used.get(a.id)));
    if (section === 'history')
      possible.sort((a, b) =>
        (downloaded.get(b.id) || '').localeCompare(downloaded.get(a.id) || ''),
      );
    if (filters.oldest) possible.reverse();
    return scan ? possible : possible.slice(page * 9, page * 9 + 9);
  }, [ready, browsing, filters, scoped, page, scan, section, used]);
  const { info, probing } = useVideoInfo(root, candidates, focus, items);
  const matchesScope = scoped.filter((a) => matches(a, filters, info[a.id], used.get(a.id)));
  if (section === 'history')
    matchesScope.sort((a, b) =>
      (downloaded.get(b.id) || '').localeCompare(downloaded.get(a.id) || ''),
    );
  if (filters.oldest) matchesScope.reverse();
  const pages = Math.ceil(matchesScope.length / 9);
  const focused = matchesScope.findIndex((a) => a.id === focus);
  const index = focused >= 0 ? focused : Math.min(page, Math.max(pages - 1, 0)) * 9;
  const playback = usePlayback(
    projects.project,
    assets,
    !browsing &&
      projects.ready &&
      !loading &&
      !error &&
      !tools &&
      !extra &&
      !transfer &&
      !action &&
      !batchOpen,
    message,
  );
  const current = playback.asset ?? matchesScope[index];
  const browseId = matchesScope[index]?.id;
  const projectId = projects.project?.id;
  useLayoutEffect(() => {
    navigation.current++;
  }, [browseId, location]);
  useEffect(() => {
    if (location && (location.shot.assetId !== browseId || location.projectId !== projectId))
      setLocation(undefined);
  }, [location, browseId, projectId]);
  const shown = Math.floor(index / 9);
  const tiles = matchesScope.slice(shown * 9, shown * 9 + 9);
  const selectedInScope = (id: string) => !missingPack && (!pack || pack.assetIds.includes(id));
  const chosen = selected
    .filter(selectedInScope)
    .map((id) => assets.get(id))
    .filter((a): a is Asset => !!a);
  const visible = new Set(tiles.map((a) => a.id));
  const hidden = chosen.filter((a) => !visible.has(a.id)).length;
  useEffect(() => {
    if (!hidden) showBatch(false);
  }, [hidden]);
  useEffect(() => {
    if (!loading) select((prev) => prev.filter((id) => assets.has(id) && selectedInScope(id)));
  }, [assets, loading, pack, missingPack]);
  useLayoutEffect(() => {
    select([]);
    showBatch(false);
  }, [selectionScope]);
  const pending = items.filter((a) => a.status === 'pending_review').length;
  const hasExtra = !!(
    filters.team ||
    filters.category ||
    filters.start ||
    filters.end ||
    filters.range ||
    filters.source ||
    filters.status ||
    filters.use
  );
  const disabled = !!action || !!transfer;
  function message(msg: string) {
    tell(msg);
  }
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => tell(''), 5500);
    return () => clearTimeout(id);
  }, [notice]);
  // Reconcile fallback selection before the grid can receive navigation. A passive
  // effect from the first render could otherwise undo the user's first Next click.
  useLayoutEffect(() => {
    if (browseId && focus !== browseId) focusId(browseId);
    if (page !== shown) setPage(shown);
  }, [browseId, focus, page, shown]);
  const saving = projects.busy && !!projects.draft;
  const cuts = useCutSession(
    'scb:fan:cuts:' + org + ':' + userId,
    projects.project,
    assets,
    (projects.ready || saving) && !loading && !error,
    !!library.nextCursor,
    focusId,
  );
  useEffect(() => {
    if (cuts.restored) message('已恢复此页面的本地标记和播放位置');
  }, [cuts.restored]);
  const located =
    location?.projectId === projectId && location?.shot.assetId === browseId
      ? location?.shot
      : undefined;
  const draft =
    current && !playback.playing && projectAsset(current)
      ? cuts.latest(current.id, located ? identity(located) : undefined)
      : undefined;
  const target = located ? identity(located) : draft?.target;
  const editingIndex = uniqueShotIndex(shots ?? [], target);
  const pendingSource = saving ? change.current?.source : undefined;
  const lockMarks =
    (!projects.ready && !saving) ||
    !!(
      pendingSource &&
      pendingSource.assetId === browseId &&
      pendingSource.target === (target ?? '')
    );
  const editingShot = shots?.[editingIndex];
  const sources = usePreviewSources(
    root,
    current,
    shots,
    playback.playing?.index ?? editingIndex,
    assets,
    !!playback.playing,
    ready && !browsing && !loading && !error,
    onExpired,
  );

  function onSaved(next: Project) {
    const intent = change.current;
    change.current = undefined;
    const matched =
      intent?.next.id === next.id &&
      intent.next.version + 1 === next.version &&
      intent.next.shots.length === next.shots.length &&
      intent.next.shots.every((s, i) => identity(s) === identity(next.shots[i]));
    cuts.saved(next, matched ? intent.source : undefined);
    setHistory(matched && intent.before ? { before: intent.before, after: next } : undefined);
    const updated = matched && intent.updated;
    if (updated) {
      if (navigation.current === intent.navigation)
        setLocation((prev) => ({
          shot: updated,
          projectId: next.id,
          revision: (prev?.revision ?? 0) + 1,
        }));
      message(
        intent.before?.shots.length === next.shots.length
          ? '已更新镜头，顺序和备注已保留'
          : '已加入镜头清单',
      );
    }
  }
  function saveEdit(next: Project, source?: { target: string; assetId: string }, updated?: Shot) {
    if (!projects.ready) return;
    change.current = {
      before: projects.project,
      next,
      source,
      updated,
      navigation: navigation.current,
    };
    return projects.save(next);
  }
  const previous =
    history?.after === projects.project &&
    history?.before.shots.every((s) => projectAsset(assets.get(s.assetId)))
      ? history.before
      : undefined;
  function updateShot(startMs: number, endMs: number | null) {
    const project = projects.project;
    if (
      !current ||
      !project ||
      !projectAsset(current) ||
      !editingShot ||
      current.id !== editingShot.assetId ||
      !projects.ready ||
      !validCut({ startMs, endMs, positionMs: startMs })
    )
      return message('镜头不可用或区间已失效，请重新选择');
    const updated = { ...editingShot, startMs, endMs };
    if (project.shots.some((s) => identity(s) === identity(updated)))
      return message('该镜头已在清单中');
    const next = project.shots.map((s, i) => (i === editingIndex ? updated : s));
    void saveEdit(
      { ...project, shots: next },
      { assetId: current.id, target: identity(editingShot) },
      updated,
    );
  }
  useEffect(() => {
    if (grid.current) grid.current.scrollTop = 0;
  }, [shown, section, filters]);
  function apply(f: Partial<Filters>) {
    playback.stop();
    if (f.use !== undefined && f.use !== filters.use) select([]);
    setFilters({ ...filters, ...f });
    setPage(0);
    focusId('');
  }
  function switchSection(id: string) {
    setSection(id);
    setUnusedOnly(false);

    apply(initialFilters);
    if (pack || meta.packs.some((p) => p.id === id)) select([]);
    showTools(false);
  }
  function toggleStar(id: string) {
    const next = stars.includes(id) ? stars.filter((x) => x !== id) : [...stars, id];
    setStars(next);
    try {
      localStorage.setItem(starKey, JSON.stringify(next));
    } catch {
      message('浏览器无法保存，精选仅本次有效');
    }
  }
  function toggle(id: string) {
    if (selected.includes(id)) select(selected.filter((x) => x !== id));
    else if (selected.length < 100) select([...selected, id]);
    else message('每次最多选择 100 份素材');
  }
  function jump(i: number) {
    if (i < 0 || !matchesScope[i]) return;
    playback.stop();
    focusId(matchesScope[i].id);
    setPage(Math.floor(i / 9));
    requestAnimationFrame(() =>
      grid.current?.querySelector('.is-current')?.scrollIntoView?.({ block: 'nearest' }),
    );
  }
  useEffect(() => {
    if (browsing) return;
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        document.fullscreenElement ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        (e.target instanceof Element &&
          e.target.closest('nav,aside,input,video,select,textarea,dialog,[contenteditable]')) ||
        document.querySelector('dialog[open],[role=dialog][aria-modal=true],.fp-cut details[open]')
      )
        return;

      if (!e.repeat && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        focusMode((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (playback.playing) playback.stop();
        else focusMode(false);
        return;
      }
      if (!current) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        jump(index + (e.key === 'ArrowRight' ? 1 : -1));
      }
      if (!e.repeat && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleStar(current.id);
      }
    }
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });
  function openPack(rows: Asset[]) {
    const batch = rows.length ? rows : current ? [current] : [];
    if (!batch.length) {
      message('请先选择要加入剪辑包的素材');
      return;
    }

    setAction({ mode: 'pack', items: batch });
  }
  async function submit({ mode, items: rows }: Action, values: Record<string, unknown>) {
    if (mode === 'pack') {
      const response = await client.request<{
        included: string[];
        excluded: { id: string; reason: string }[];
      }>(root + '/packs', {
        method: 'POST',
        body: JSON.stringify({ ...values, assetIds: rows.map((a) => a.id) }),
      });
      const { included, excluded } = response.data;
      message(
        '剪辑包已收录 ' +
          included.length +
          ' 份' +
          (excluded.length ? '，排除 ' + excluded.length + ' 份。' + excluded[0].reason : ''),
      );
      select((prev) => prev.filter((id) => !included.includes(id)));
      reloadMeta();
      return;
    }
    if (mode === 'intake') {
      await client.request(root + '/intake', {
        method: 'PUT',
        body: JSON.stringify(
          values.mode === 'auto'
            ? { autoWhenSingleOrg: true }
            : { orgId: org, autoWhenSingleOrg: false },
        ),
      });
      message('接收机构已保存');
      reloadMeta();
      return;
    }
    const completed: string[] = [];
    let failed = '';
    for (const a of rows) {
      try {
        await client.request(
          root + '/items/' + a.id + (mode === 'assign' ? '/assign' : '/review'),
          {
            method: 'POST',
            body: JSON.stringify(
              mode === 'assign'
                ? { eventId: values.eventId }
                : { command: mode, reason: mode === 'approve' ? '审核入库' : values.reason },
            ),
          },
        );
        completed.push(a.id);
      } catch (e) {
        failed = e instanceof Error ? e.message : '操作失败';
        break;
      }
    }
    select((prev) => prev.filter((id) => !completed.includes(id)));
    message(
      failed
        ? '已处理 ' + completed.length + ' 份，剩余未处理。' + failed
        : mode === 'assign'
          ? '已关联赛事'
          : '已处理 ' + completed.length + ' 份素材',
    );
    updateLibrary();
  }
  function download(rows: Asset[]) {
    if (missingPack || rows.some((a) => !selectedInScope(a.id)))
      return message('剪辑包已变化，请重新选择素材');
    openDownloads(rows, scope);
  }
  function addShots(next: Shot[], single = false) {
    const list = [...(shots ?? [])];
    for (const shot of next) {
      if (
        !list.some(
          (s) => s.assetId === shot.assetId && s.startMs === shot.startMs && s.endMs === shot.endMs,
        )
      )
        list.push(shot);
    }
    if (!projects.ready || list.length === (shots?.length ?? 0))
      return message('该镜头已在清单中或素材不可用');
    if (list.length > maxShots) return message('每个项目最多保留 100 个镜头');
    const p = projects.project ?? newProject('我的选片');
    void saveEdit(
      { ...p, shots: list },
      single && current
        ? { assetId: current.id, target: editingShot ? identity(editingShot) : '' }
        : undefined,
      single ? next[0] : undefined,
    );
  }
  const reviewable = chosen.filter((a) => a.canReview && a.status === 'pending_review');
  const batchActions = (
    <div className="fp-actions">
      <button
        disabled={!projects.ready || !!shots?.some((s) => !s.assetId)}
        onClick={() => {
          showBatch(false);
          addShots(
            chosen
              .filter((a) => projectAsset(a))
              .map((a) => ({ assetId: a.id, startMs: 0, endMs: null, note: '' })),
          );
        }}
      >
        整份加入清单
      </button>
      {!hidden && canReview && reviewable.length > 0 && (
        <>
          <button onClick={() => setAction({ mode: 'return', items: reviewable })}>
            退回 {reviewable.length} 份
          </button>
          <button onClick={() => setAction({ mode: 'approve', items: reviewable })}>
            批量入库
          </button>
        </>
      )}
      {canPack && (
        <button
          disabled={!chosen.length}
          onClick={() => {
            showBatch(false);
            openPack(chosen);
          }}
        >
          <FolderPlus />
          批量加入剪辑包
        </button>
      )}
      <button
        disabled={!chosen.length}
        className="fp-primary"
        onClick={() => {
          showBatch(false);
          download(chosen);
        }}
      >
        <Download />
        批量下载原片
      </button>
    </div>
  );
  const overlays = (
    <>
      {notice && (
        <div className="fp-notice" role="status">
          {notice}
          <button aria-label="关闭提示" onClick={() => tell('')}>
            <X />
          </button>
        </div>
      )}
      {action && (
        <ActionDialog
          action={action}
          meta={meta}
          initialPurpose={browsing ? undefined : scope?.purpose}
          intake={intake}
          submit={submit}
          close={() => setAction(null)}
        />
      )}
      {transfer}
    </>
  );
  if (!ready) return <p role="status">正在读取素材…</p>;
  if (browsing)
    return (
      <div className="fp fa13" data-testid="fan-archive">
        <ArchiveDesk
          client={client}
          root={root}
          hasIntake={!!intake}
          showReferences={() => showReferences(true)}
          revision={archiveRevision}
          meta={meta}
          reload={updateLibrary}
          onExpired={onExpired}
          notice={message}
          onAction={setAction}
          transferTrigger={transferTrigger}
          download={(rows) => {
            if (rows.some((a) => a.cosStored === false))
              return message('所选素材中有原片不可用的记录，请取消勾选后重试。');
            keepExtras((previous) => {
              const extras = new Map(previous);
              for (const file of rows) if (!assets.has(file.id)) extras.set(file.id, file);
              return extras;
            });
            openDownloads(rows);
          }}
        />
        {overlays}
      </div>
    );
  const workbench = (
    <div className={'fp fp-studio' + (studio ? ' is-focused' : '')} data-testid="fan-workbench">
      <div className="fp-top">
        <header className="fp-head">
          {archiveEnabled ? (
            <button
              className="fp-primary"
              onClick={() => {
                playback.stop();
                focusMode(false);
                showReferences(false);
              }}
            >
              返回素材库
            </button>
          ) : (
            <h1>选片工作台</h1>
          )}
          <ProjectPicker state={projects} hasDraft={!!current && cuts.dirty(current.id)} />
          <span className="fp-spacer" />
          {transferTrigger}
          <button className="fp-tools-btn" onClick={() => showTools(true)} aria-label="管理工具">
            <Settings2 />
            <span>管理工具</span>
          </button>
          <button
            className="fp-studio-btn"
            title="切换专注模式 (Z)"
            aria-pressed={studio}
            onClick={() => focusMode(!studio)}
          >
            {studio ? <Minimize2 /> : <Maximize2 />}
            {studio ? '退出专注' : '专注模式'}
          </button>
          <ProjectDelivery
            state={projects}
            assets={assets}
            more={library.nextCursor ? more : undefined}
            loading={loading}
            editing={role === 'admin'}
            download={(files) => openDownloads(files, undefined, shots)}
          />
        </header>
        {tools && (
          <Dialog name="管理工具" close={() => showTools(false)}>
            <div className="fp-actions">
              {' '}
              <button
                aria-label="刷新素材"
                title="刷新素材"
                onClick={() => {
                  showTools(false);
                  updateLibrary();
                }}
              >
                <RefreshCw />
                刷新素材
              </button>
              {intake && (
                <button
                  aria-label="首页直传设置"
                  title="首页直传设置"
                  onClick={() => {
                    showTools(false);
                    setAction({ mode: 'intake', items: [] });
                  }}
                >
                  <Settings2 />
                  首页直传设置
                </button>
              )}
            </div>{' '}
            <div className="fp-tabs" role="group" aria-label="素材导航">
              {sections.map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={section === id}
                  aria-label={label}
                  onClick={() => switchSection(id)}
                >
                  {label}
                  {id === 'review' && pending > 0 && (
                    <small>
                      {pending}
                      {library.nextCursor ? '+' : ''}
                    </small>
                  )}
                </button>
              ))}
              {canPack && (
                <div className={'fp-packs' + (pack ? ' active' : '')}>
                  <select
                    aria-label="剪辑包"
                    value={pack?.id ?? ''}
                    onChange={(e) => switchSection(e.target.value || 'all')}
                  >
                    <option value="">剪辑包</option>
                    {meta.packs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    aria-label="新建剪辑包"
                    title="将所选素材或当前素材加入对外用途剪辑包"
                    disabled={!!hidden || (!chosen.length && !current)}
                    onClick={() => {
                      showTools(false);
                      openPack(chosen);
                    }}
                  >
                    <Plus />
                  </button>
                </div>
              )}
            </div>
          </Dialog>
        )}
        {cuts.temporary && (
          <div role="status" className="fp-session">
            浏览器存储不可用，标记仅在本页面有效
          </div>
        )}
      </div>
      <div className="fp-main">
        <section className="fp-panel fp-browser" aria-label="浏览素材">
          <div className="fp-lib-title">
            <h2>
              {pack?.name ??
                (section === 'review' ? '待审核' : section === 'history' ? '下载记录' : '素材库')}
            </h2>
            <small>
              {matchesScope.length}
              {library.nextCursor ? '+' : ''}
            </small>
            <span className="fp-spacer" />
            {(pack || section === 'history' || section === 'review') && (
              <button onClick={() => switchSection('all')}>返回全部</button>
            )}{' '}
            <div className="fp-view">
              <button aria-pressed={!list} onClick={() => setList(false)} aria-label="网格视图">
                <LayoutGrid />
              </button>
              <button aria-pressed={list} onClick={() => setList(true)} aria-label="列表视图">
                <AlignJustify />
              </button>
            </div>
          </div>
          <div className="fp-lib-search">
            {' '}
            <label className="fp-search">
              <Search />
              <input
                type="search"
                placeholder="搜索素材、球队、投稿人、备注"
                aria-label="搜索文件名、投稿人"
                value={filters.search}
                onChange={(e) => apply({ search: e.target.value })}
              />
            </label>
            <button
              className={
                advanced || hasExtra || filters.event || scan || unusedOnly ? 'fp-picked' : ''
              }
              aria-expanded={advanced}
              aria-label="筛选"
              title="筛选及全选当前页"
              onClick={() => showAdvanced(!advanced)}
            >
              <SlidersHorizontal />
              筛选
            </button>
          </div>
          <div className="fp-kinds">
            {['', 'video', 'image'].map((kind, i) => (
              <button
                key={kind}
                aria-pressed={filters.kind === kind && section !== 'favorites'}
                onClick={() => {
                  if (section === 'favorites') setSection('all');
                  apply({ kind, ...(kind === 'image' ? { fps: 0 } : {}) });
                }}
              >
                {['全部', '视频', '照片'][i]}
              </button>
            ))}
            <button
              aria-label="我的精选"
              aria-pressed={section === 'favorites'}
              onClick={() => switchSection(section === 'favorites' ? 'all' : 'favorites')}
            >
              <Star />
              精选
            </button>
            <button className="fp-sort" onClick={() => apply({ oldest: !filters.oldest })}>
              {filters.oldest ? <ArrowUpWideNarrow /> : <ArrowDownWideNarrow />}
              {filters.oldest ? '最早上传' : section === 'history' ? '最近下载' : '最新上传'}
            </button>
          </div>
          {advanced && (
            <>
              <div className="fp-filters">
                <select
                  className="fp-events"
                  aria-label="筛选赛事"
                  value={filters.event}
                  onChange={(e) => apply({ event: e.target.value })}
                >
                  <option value="">全部赛事及直传</option>
                  {meta.events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="素材类型"
                  value={filters.kind}
                  onChange={(e) =>
                    apply({
                      kind: e.target.value,
                      ...(e.target.value === 'image' ? { fps: 0 } : {}),
                    })
                  }
                >
                  <option value="">全部类型</option>
                  <option value="video">视频</option>
                  <option value="image">照片</option>
                </select>
                <select
                  value={filters.quality}
                  aria-label="清晰度"
                  onChange={(e) => apply({ quality: Number(e.target.value) })}
                >
                  {[
                    [0, '清晰度'],
                    [720, '720P+'],
                    [1080, '1080P+'],
                    [1440, '2K+'],
                    [2160, '4K'],
                  ].map(([n, v]) => (
                    <option value={n} key={n}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  value={filters.direction}
                  aria-label="横竖屏"
                  onChange={(e) => apply({ direction: e.target.value })}
                >
                  <option value="">横竖屏</option>
                  {['横屏', '竖屏', '方形'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={filters.fps}
                  aria-label="帧率"
                  onChange={(e) =>
                    apply({
                      fps: Number(e.target.value),
                      kind: e.target.value === '0' ? filters.kind : 'video',
                    })
                  }
                >
                  <option value={0}>帧率</option>
                  <option value={30}>30 fps+</option>
                  <option value={60}>60 fps+</option>
                </select>
                <button
                  className={hasExtra ? 'fp-picked' : ''}
                  aria-label="更多筛选"
                  title="球队、分类、来源、审核、授权与日期"
                  onClick={() => showExtra(true)}
                >
                  <SlidersHorizontal />
                  <span>更多筛选</span>
                </button>
              </div>
              <div className="fp-result">
                <button
                  className="fp-select-page"
                  aria-label="选择当前页"
                  aria-pressed={!!tiles.length && tiles.every((a) => selected.includes(a.id))}
                  onClick={() => {
                    const visible = tiles.map((a) => a.id);
                    if (visible.every((id) => selected.includes(id)))
                      select(selected.filter((id) => !visible.includes(id)));
                    else {
                      const next = [...new Set([...selected, ...visible])];
                      if (next.length > 100) return message('每次最多选择 100 份素材');
                      select(next);
                    }
                  }}
                >
                  <Check />
                </button>
                <span>
                  {matchesScope.length}
                  {library.nextCursor ? '+' : ''} 份
                </span>
                <button
                  className={unusedOnly ? 'fp-picked' : ''}
                  aria-pressed={unusedOnly}
                  onClick={() => {
                    setUnusedOnly(!unusedOnly);
                    apply({});
                  }}
                >
                  只看未选入
                </button>
                {(hasExtra ||
                  filters.kind ||
                  scan ||
                  filters.event ||
                  filters.search ||
                  unusedOnly) && (
                  <button
                    className="fp-reset"
                    onClick={() => {
                      apply(initialFilters);
                      setUnusedOnly(false);
                    }}
                  >
                    重置筛选
                  </button>
                )}
              </div>
            </>
          )}
          {intake && !intake.receivesHere && (
            <button className="fp-hint" onClick={() => setAction({ mode: 'intake', items: [] })}>
              首页直传尚未指向当前机构 · 查看设置
            </button>
          )}
          {section === 'favorites' && (
            <div className="fp-hint">精选保存在当前电脑的浏览器中，按账号和机构区分</div>
          )}
          {section === 'history' && (
            <div className="fp-hint">最近 100 份下载请求，保存结果以本机为准</div>
          )}
          {missingPack && (
            <button className="fp-hint" onClick={() => switchSection('all')}>
              当前剪辑包不可用，已清空勾选 · 返回全部素材
            </button>
          )}
          {sideError && (
            <div role="alert" className="fp-hint">
              {sideError}
            </div>
          )}
          {scan && probing && (
            <div className="fp-hint" role="status">
              正在读取视频参数，符合条件的素材会陆续显示
            </div>
          )}
          <div className="fp-grid-scroll" ref={grid}>
            {tiles.length === 0 ? (
              <div className="fp-empty">
                <Images />
                <h2>
                  {error ||
                    (loading || (scan && probing)
                      ? '正在读取素材…'
                      : scoped.length
                        ? '没有符合筛选条件的素材'
                        : '这里还没有素材')}
                </h2>
                {!loading && (
                  <button onClick={error ? reload : () => switchSection('all')}>
                    {error ? '重新加载' : '查看全部素材'}
                  </button>
                )}
              </div>
            ) : (
              <div className={'fp-grid' + (list ? ' is-list' : '')}>
                {tiles.map((a) => {
                  const marked = stars.includes(a.id),
                    checked = selected.includes(a.id);
                  const q = geometry(a, info[a.id]).quality;
                  return (
                    <article key={a.id} className={a.id === current?.id ? 'is-current' : ''}>
                      <button
                        className="fp-open"
                        onClick={() => {
                          playback.stop();
                          setLocation(undefined);
                          focusId(a.id);
                          if (window.innerWidth <= 760)
                            document
                              .querySelector('.fp-preview')
                              ?.scrollIntoView?.({ block: 'start' });
                        }}
                        title={title(a) + ' · ' + statuses[a.status]}
                        aria-label={'预览 ' + title(a)}
                      >
                        <Thumbnail item={a} root={root} />
                        {q && <span className="fp-quality">{q}</span>}
                        <span className="fp-caption">
                          <b>{title(a)}</b>
                          {list && (
                            <small>
                              {section === 'history'
                                ? time(downloaded.get(a.id))
                                : time(a.uploadedAt)}{' '}
                              · {a.contributorName || a.creditName || '未署名'} ·{' '}
                              {size(a.byteLength)} · {statuses[a.status]}
                            </small>
                          )}
                        </span>
                      </button>
                      <button
                        className="fp-check"
                        aria-label={'选择 ' + title(a)}
                        aria-pressed={checked}
                        onClick={() => toggle(a.id)}
                      >
                        {checked && <Check />}
                      </button>
                      {(cuts.dirty(a.id) || used.has(a.id)) && (
                        <span className={'fp-used' + (cuts.dirty(a.id) ? ' draft' : '')}>
                          {cuts.dirty(a.id)
                            ? '有草稿'
                            : '已选入 ×' + shots?.filter((x) => x.assetId === a.id).length}
                        </span>
                      )}
                      <button
                        className="fp-star"
                        aria-pressed={marked}
                        aria-label={'精选 ' + title(a)}
                        onClick={() => toggleStar(a.id)}
                      >
                        <Star fill={marked ? 'currentColor' : 'none'} />
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
          {(pages > 1 || library.nextCursor) && (
            <div className="fp-pages">
              <button disabled={shown === 0} onClick={() => jump((shown - 1) * 9)}>
                上一页
              </button>
              {shown + 1} / {pages || 1}
              <button disabled={shown + 1 >= pages} onClick={() => jump((shown + 1) * 9)}>
                下一页
              </button>
              {library.nextCursor && (
                <button onClick={more} disabled={loading}>
                  加载更多
                </button>
              )}
            </div>
          )}
        </section>
        <section className="fp-panel fp-preview" aria-label="素材预览">
          {current ? (
            <Preview
              key={[
                current.id,
                current.status,
                projectId,
                cuts.hydrated,
                editingShot && identity(editingShot),
                location?.revision,
                playback.playing?.session,
                playback.playing?.index,
              ].join(':')}
              initialRange={playback.shot ?? editingShot}
              marks={shots?.flatMap((shot, i) =>
                shot.assetId === current.id
                  ? [{ order: i + 1, startMs: shot.startMs, endMs: shot.endMs }]
                  : [],
              )}
              draft={draft}
              lockMarks={lockMarks}
              onDraftChange={(d) => {
                if (!playback.playing) cuts.record(current.id, editingShot, d);
              }}
              editingIndex={!playback.playing && editingShot ? editingIndex : undefined}
              onUpdateShot={updateShot}
              playingSequence={!!playback.playing}
              onSequenceEnd={playback.next}
              onSequenceStop={playback.stop}
              onSequencePhotoReady={playback.photoReady}
              canAddShot={
                projects.ready &&
                projectAsset(current) &&
                !loading &&
                !shots?.some((s) => !s.assetId)
              }
              onAddShot={(startMs, endMs) =>
                addShots([{ assetId: current.id, startMs, endMs, note: '' }], true)
              }
              item={current}
              scope={scope}
              info={info[current.id]}
              root={root}
              star={stars.includes(current.id)}
              index={index}
              total={matchesScope.length}
              toggle={() => toggleStar(current.id)}
              move={(n) => jump(index + n)}
              download={() => download([current])}
              pack={() => openPack([current])}
              busy={disabled}
              canPack={canPack}
              canReview={canReview && current.canReview}
              canAssign={
                canPack &&
                canReview &&
                current.status !== 'withdrawn' &&
                meta.events.some(
                  (e) =>
                    e.canAssign && (!current.assignedEventId || current.assignedEventId === e.id),
                )
              }
              review={(mode) => setAction({ mode, items: [current] })}
            />
          ) : (
            <div className="fp-empty">
              <Images />
              <p>选择素材后在这里预览</p>
            </div>
          )}
        </section>
      </div>
      <div className="fp-bottom">
        {chosen.length > 0 && (
          <div className="fp-bar">
            <b>已选 {chosen.length} 份</b>
            <span>共 {size(chosen.reduce((sum, a) => sum + a.byteLength, 0))}</span>
            <button className="fp-cancel" disabled={!chosen.length} onClick={() => select([])}>
              取消选择
            </button>
            {hidden ? (
              <>
                <span>隐藏 {hidden} 份</span>
                <button onClick={() => showBatch(true)}>查看全部已选</button>
              </>
            ) : (
              batchActions
            )}
          </div>
        )}
        {batchOpen && hidden > 0 && (
          <Dialog name="确认已选素材" close={() => showBatch(false)}>
            <p>当前页隐藏 {hidden} 份，以下操作将包含全部勾选项。审核请返回相应素材页。</p>
            <div className="fp-batch-files">
              {chosen.map((a) => (
                <label key={a.id}>
                  <input type="checkbox" checked onChange={() => toggle(a.id)} />
                  {title(a)}
                  {!visible.has(a.id) && ' · 已隐藏'}
                </label>
              ))}
            </div>
            {batchActions}
          </Dialog>
        )}
        <ProjectTray
          key={projects.project?.id ?? 'new'}
          root={root}
          assets={assets}
          state={{ ...projects, save: (p) => saveEdit(p) }}
          active={playback.shot ?? editingShot}
          playing={!!playback.playing}
          playable={playback.available}
          toggle={playback.toggle}
          undo={
            previous
              ? () => {
                  if (projects.project) {
                    change.current = undefined;
                    void projects.save({ ...projects.project, shots: previous.shots });
                  }
                }
              : undefined
          }
          editing={role === 'admin'}
          more={library.nextCursor ? more : undefined}
          loading={loading}
          open={(a, shot) => {
            playback.stop();
            if (uniqueShotIndex(shots ?? [], identity(shot)) < 0)
              return message('该区间有重复镜头，请通过镜头菜单核对备注并移除重复项后再更新');
            if (!matchesScope.some((f) => f.id === a.id)) switchSection('all');
            focusId(a.id);
            setLocation((previous) => ({
              shot,
              projectId,
              revision: (previous?.revision ?? 0) + 1,
            }));
            if (window.innerWidth <= 760)
              document.querySelector('.fp-preview')?.scrollIntoView?.({ block: 'start' });
          }}
        />
      </div>
      {extra && (
        <ExtraFilters
          teams={teams}
          filters={filters}
          set={apply}
          clear={() => apply(initialFilters)}
          close={() => showExtra(false)}
        />
      )}
      {overlays}
    </div>
  );
  return <PreviewSources.Provider value={sources}>{workbench}</PreviewSources.Provider>;
}
