import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Images,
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
import type { Asset, Filters, DownloadScope } from './workbench';
import { ActionDialog, ExtraFilters, useTransfers } from './WorkbenchDialogs';
import type { Action } from './WorkbenchDialogs';
import { Preview, Thumbnail } from './AssetPreview';
import { ProjectPicker, ProjectTray } from './SelectionProject';
import {
  maxShots,
  useProjects,
  newProject,
  projectAsset,
  type ProjectSession,
  type Shot,
} from './selection-projects';
import { useLibrary, useVideoInfo } from './useLibrary';
import './workbench.css';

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
    <Library
      {...p}
      key={p.context.organizationId + ':' + p.context.userId}
      org={p.context.organizationId}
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
function Library({ context: { client, userId }, org, session }: Props & { org: string }) {
  const root = '/v1/orgs/' + org + '/fan-media';
  const { library, meta, intake, loading, error, sideError, more, reload, reloadMeta } = useLibrary(
    client,
    root,
  );
  const [section, setSection] = useState('all');
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [list, setList] = useState(false);
  const projects = useProjects(client, root, userId, session);
  const [location, setLocation] = useState<{ shot: Shot; revision: number; projectId?: string }>();
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [focus, focusId] = useState('');
  const [page, setPage] = useState(0);
  const [extra, showExtra] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const { open: openDownloads, dialog: transfer } = useTransfers(root, reloadMeta);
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
    const base = { ...filters, quality: 0, direction: '', fps: 0 };
    const possible = scoped.filter((a) => matches(a, base, undefined, used.get(a.id)));
    if (section === 'history')
      possible.sort((a, b) =>
        (downloaded.get(b.id) || '').localeCompare(downloaded.get(a.id) || ''),
      );
    if (filters.oldest) possible.reverse();
    return scan ? possible : possible.slice(page * 9, page * 9 + 9);
  }, [filters, scoped, page, scan, section, used]);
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
  const current = matchesScope[index];
  const projectId = projects.project?.id;
  useEffect(() => {
    if (location && (location.shot.assetId !== current?.id || location.projectId !== projectId))
      setLocation(undefined);
  }, [location, current?.id, projectId]);
  const shown = Math.floor(index / 9);
  const tiles = matchesScope.slice(shown * 9, shown * 9 + 9);
  const chosen = matchesScope.filter((a) => selected.includes(a.id));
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
    if (current && focus !== current.id) focusId(current.id);
    if (page !== shown) setPage(shown);
  }, [current, focus, page, shown]);
  useEffect(() => {
    if (grid.current) grid.current.scrollTop = 0;
  }, [shown, section, filters]);
  function apply(f: Partial<Filters>) {
    if (Object.keys(f).some((key) => key !== 'oldest')) select([]);
    setFilters({ ...filters, ...f });
    setPage(0);
    focusId('');
  }
  function switchSection(id: string) {
    setSection(id);
    setUnusedOnly(false);

    apply(initialFilters);
    select([]);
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
    focusId(matchesScope[i].id);
    setPage(Math.floor(i / 9));
    requestAnimationFrame(() =>
      grid.current?.querySelector('.is-current')?.scrollIntoView?.({ block: 'nearest' }),
    );
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !current ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        (e.target instanceof Element &&
          e.target.closest('nav,aside,input,video,select,textarea,dialog,[contenteditable]')) ||
        document.querySelector('dialog[open],[role=dialog][aria-modal=true]')
      )
        return;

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
    reload();
  }
  function download(rows: Asset[]) {
    openDownloads(rows, scope);
  }
  function addShots(next: Shot[]) {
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
    void projects.save({ ...p, shots: list });
  }
  const reviewable = chosen.filter((a) => a.canReview && a.status === 'pending_review');
  return (
    <div className="fp" data-testid="fan-workbench">
      <div className="fp-top">
        <header className="fp-head">
          <h1>选片工作台</h1>
          <ProjectPicker state={projects} />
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
          <button aria-label="刷新素材" title="刷新素材" onClick={reload}>
            <RefreshCw />
          </button>
          {intake && (
            <button
              aria-label="首页直传设置"
              title="首页直传设置"
              onClick={() => setAction({ mode: 'intake', items: [] })}
            >
              <Settings2 />
            </button>
          )}
        </header>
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
                disabled={!chosen.length && !current}
                onClick={() => openPack(chosen)}
              >
                <Plus />
              </button>
            </div>
          )}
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
        </div>
      </div>
      <div className="fp-main">
        <section className="fp-panel fp-browser" aria-label="浏览素材">
          <div className="fp-filters">
            <select
              aria-label="素材类型"
              value={filters.kind}
              onChange={(e) =>
                apply({ kind: e.target.value, ...(e.target.value === 'image' ? { fps: 0 } : {}) })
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
            <div className="fp-view">
              <button aria-pressed={!list} onClick={() => setList(false)} aria-label="网格视图">
                <LayoutGrid />
              </button>
              <button aria-pressed={list} onClick={() => setList(true)} aria-label="列表视图">
                <AlignJustify />
              </button>
            </div>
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
                select([]);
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
            <button className="fp-sort" onClick={() => apply({ oldest: !filters.oldest })}>
              {filters.oldest ? <ArrowUpWideNarrow /> : <ArrowDownWideNarrow />}
              {filters.oldest ? '最早上传' : section === 'history' ? '最近下载' : '最新上传'}
            </button>
          </div>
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
                      {used.has(a.id) && <span className="fp-used">已选入</span>}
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
              key={[current.id, current.status, projectId, location?.revision].join(':')}
              initialRange={
                location?.shot.assetId === current.id && location.projectId === projectId
                  ? location.shot
                  : undefined
              }
              canAddShot={
                projects.ready &&
                projectAsset(current) &&
                !loading &&
                !shots?.some((s) => !s.assetId)
              }
              onAddShot={(startMs, endMs) =>
                addShots([{ assetId: current.id, startMs, endMs, note: '' }])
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
            <div className="fp-actions">
              <button
                disabled={!projects.ready || !!shots?.some((s) => !s.assetId)}
                onClick={() => {
                  addShots(
                    chosen
                      .filter((a) => projectAsset(a))
                      .map((a) => ({ assetId: a.id, startMs: 0, endMs: null, note: '' })),
                  );
                }}
              >
                整份加入清单
              </button>
              {canReview && reviewable.length > 0 && (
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
                <button disabled={!chosen.length} onClick={() => openPack(chosen)}>
                  <FolderPlus />
                  批量加入剪辑包
                </button>
              )}
              <button
                disabled={!chosen.length}
                className="fp-primary"
                onClick={() => download(chosen)}
              >
                <Download />
                批量下载原片
              </button>
            </div>
          </div>
        )}
        <ProjectTray
          key={projects.project?.id ?? 'new'}
          root={root}
          assets={assets}
          state={projects}
          editing={role === 'admin'}
          more={library.nextCursor ? more : undefined}
          loading={loading}
          download={(files) => openDownloads(files)}
          open={(a, shot) => {
            switchSection('all');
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
      {notice && (
        <div className="fp-notice" role="status">
          {notice}
          <button aria-label="关闭提示" onClick={() => tell('')}>
            <X />
          </button>
        </div>
      )}
      {extra && (
        <ExtraFilters
          teams={teams}
          filters={filters}
          set={apply}
          clear={() => apply(initialFilters)}
          close={() => showExtra(false)}
        />
      )}
      {action && (
        <ActionDialog
          action={action}
          meta={meta}
          initialPurpose={scope?.purpose}
          intake={intake}
          submit={submit}
          close={() => setAction(null)}
        />
      )}
      {transfer}
    </div>
  );
}
