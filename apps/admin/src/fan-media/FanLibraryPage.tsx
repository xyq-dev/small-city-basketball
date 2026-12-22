import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Images,
  ClipboardCheck,
  Download,
  Star,
  Folder,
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
  ArrowLeft,
  FolderPlus,
  X,
  Menu,
} from 'lucide-react';
import type { RegistrationWorkspace } from '../registration/shared';
import { geometry, initialFilters, matches, size, statuses, time, title } from './workbench';
import type { Asset, Filters, DownloadScope } from './workbench';
import { ActionDialog, ExtraFilters, Transfers } from './WorkbenchDialogs';
import type { Action } from './WorkbenchDialogs';
import { Preview, Thumbnail } from './AssetPreview';
import { useLibrary, useVideoInfo } from './useLibrary';
import './workbench.css';

const sections = [
  ['all', '选片工作台', Images],
  ['review', '待审核', ClipboardCheck],
  ['favorites', '我的精选', Star],
  ['history', '下载记录', Download],
] as const;
type Props = { context: RegistrationWorkspace; userName: string; roleLabel: string };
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
function Library({
  context: { client, userId },
  org,
  userName,
  roleLabel,
}: Props & { org: string }) {
  const root = '/v1/orgs/' + org + '/fan-media';
  const { library, meta, intake, loading, error, sideError, more, reload, reloadMeta } = useLibrary(
    client,
    root,
  );
  const [section, setSection] = useState('all');
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [list, setList] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [focus, focusId] = useState('');
  const [page, setPage] = useState(0);
  const [extra, showExtra] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [transfer, setTransfer] = useState<{ items: Asset[]; pack?: DownloadScope } | null>(null);
  const [notice, tell] = useState('');
  const starKey = 'scb:fan:stars:' + org + ':' + userId;
  const [stars, setStars] = useState(() => readStars(starKey));
  const grid = useRef<HTMLDivElement>(null);
  const { items, role } = library;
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
          section === 'all' ||
          (section === 'review' && a.status === 'pending_review') ||
          (section === 'favorites' && stars.includes(a.id)) ||
          (section === 'history' && downloaded.has(a.id)) ||
          pack?.assetIds.includes(a.id),
      ),
    [items, section, stars, meta, pack],
  );
  const scan = !!(filters.quality || filters.direction || filters.fps);
  const candidates = useMemo(() => {
    const base = { ...filters, quality: 0, direction: '', fps: 0 };
    const possible = scoped.filter((a) => matches(a, base));
    if (section === 'history')
      possible.sort((a, b) =>
        (downloaded.get(b.id) || '').localeCompare(downloaded.get(a.id) || ''),
      );
    if (filters.oldest) possible.reverse();
    return scan ? possible : possible.slice(page * 9, page * 9 + 9);
  }, [filters, scoped, page, scan, section]);
  const { info, probing } = useVideoInfo(root, candidates, focus, items);
  const matchesScope = scoped.filter((a) => matches(a, filters, info[a.id]));
  if (section === 'history')
    matchesScope.sort((a, b) =>
      (downloaded.get(b.id) || '').localeCompare(downloaded.get(a.id) || ''),
    );
  if (filters.oldest) matchesScope.reverse();
  const pages = Math.ceil(matchesScope.length / 9);
  const focused = matchesScope.findIndex((a) => a.id === focus);
  const index = focused >= 0 ? focused : Math.min(page, Math.max(pages - 1, 0)) * 9;
  const current = matchesScope[index];
  const shown = Math.floor(index / 9);
  const tiles = matchesScope.slice(shown * 9, shown * 9 + 9);
  const chosen = matchesScope.filter((a) => selected.includes(a.id));
  const pending = items.filter((a) => a.status === 'pending_review').length;
  const hasExtra = !!(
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
  useEffect(() => {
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
    setDrawer(false);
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
      grid.current?.querySelector('.is-current')?.scrollIntoView({ block: 'nearest' }),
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
          e.target.closest('input,video,select,textarea,dialog,[contenteditable]')) ||
        document.querySelector('dialog[open]')
      )
        return;
      if (e.key === 'Escape') setDrawer(false);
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
    setDrawer(false);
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
    setTransfer({ items: rows, pack: scope });
  }
  const reviewable = chosen.filter((a) => a.canReview && a.status === 'pending_review');
  return (
    <div className="fp" data-testid="fan-workbench">
      {drawer && (
        <button className="fp-overlay" aria-label="收起菜单" onClick={() => setDrawer(false)} />
      )}
      <aside className={drawer ? 'open' : ''}>
        <a className="fp-brand" href="/" aria-label="小城市篮球，返回工作总览">
          <svg
            viewBox="0 0 40 40"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="20" cy="20" r="18" />
            <path d="M5 10q20-3 23 26M8 33Q13 8 37 16M20 2Q8 20 32 33M3 26Q13 27 35 10" />
          </svg>
          小城市篮球
        </a>
        <div className="fp-nav-scroll">
          <div className="fp-nav-label">素材管理</div>
          {sections.map(([id, label, Icon]) => (
            <button
              key={id}
              className={section === id ? 'active' : ''}
              onClick={() => switchSection(id)}
            >
              <Icon />
              {label}
              {id === 'review' && pending > 0 && <small>{pending}</small>}
            </button>
          ))}
          {canPack && (
            <>
              <div className="fp-nav-label fp-folders">
                剪辑素材包
                <button
                  aria-label="新建剪辑包"
                  title="将选中素材或当前素材加入剪辑包"
                  onClick={() => openPack(chosen)}
                >
                  <Plus />
                </button>
              </div>
              {meta.packs.map((p) => (
                <button
                  key={p.id}
                  className={p === pack ? 'active' : ''}
                  onClick={() => switchSection(p.id)}
                >
                  <Folder />
                  <span title={p.name}>{p.name}</span>
                </button>
              ))}
              {!meta.packs.length && <p>选中素材后可新建剪辑包</p>}
            </>
          )}
        </div>
        <a href="/" className="fp-account" title="返回工作总览">
          <i>{userName.slice(0, 1)}</i>
          <span>
            {userName}
            <small>{roleLabel}</small>
          </span>
          <ArrowLeft />
        </a>
      </aside>
      <header className="fp-head">
        <button className="fp-menu" aria-label="打开菜单" onClick={() => setDrawer(true)}>
          <Menu />
        </button>
        <h1>{sections.find((s) => s[0] === section)?.[1] || pack?.name || '选片工作台'}</h1>
        <select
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
        <label className="fp-search">
          <Search />
          <input
            type="search"
            placeholder="搜索文件名、投稿人"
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
      <main>
        <section className="fp-panel fp-browser" aria-label="浏览素材">
          <div className="fp-tabs">
            {['', 'video', 'image'].map((k, i) => (
              <button
                key={k}
                aria-pressed={k === filters.kind}
                onClick={() => apply({ kind: k, ...(k === 'image' ? { fps: 0 } : {}) })}
              >
                {['全部素材', '视频', '照片'][i]}{' '}
                {i === 0 && (
                  <small>
                    {scoped.length}
                    {library.nextCursor ? '+' : ''}
                  </small>
                )}
              </button>
            ))}
            <div className="fp-view">
              <button aria-pressed={!list} onClick={() => setList(false)} aria-label="网格视图">
                <LayoutGrid />
              </button>
              <button aria-pressed={list} onClick={() => setList(true)} aria-label="列表视图">
                <AlignJustify />
              </button>
            </div>
          </div>
          <div className="fp-filters">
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
              title="来源、审核、授权与日期"
              onClick={() => showExtra(true)}
            >
              <SlidersHorizontal />
            </button>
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
                              ?.scrollIntoView({ block: 'start' });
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
              key={current.id + current.status}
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
      </main>
      <footer className="fp-bar">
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
        <b>已选 {chosen.length} 份</b>
        <span>共 {size(chosen.reduce((sum, a) => sum + a.byteLength, 0))}</span>
        <button className="fp-cancel" disabled={!chosen.length} onClick={() => select([])}>
          取消选择
        </button>
        <div className="fp-actions">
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
          <button disabled={!chosen.length} className="fp-primary" onClick={() => download(chosen)}>
            <Download />
            批量下载原片
          </button>
        </div>
      </footer>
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
      {transfer && (
        <Transfers {...transfer} root={root} close={() => setTransfer(null)} refresh={reloadMeta} />
      )}
    </div>
  );
}
