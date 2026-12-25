import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownWideNarrow,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleUserRound,
  Download,
  Ellipsis,
  FolderInput,
  FolderPlus,
  History,
  Inbox,
  LayoutGrid,
  List,
  LockKeyhole,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  UsersRound,
  Video,
} from 'lucide-react';
import type { ApiClient } from '../api/client';
import { type Asset, type Workbench, size, statuses } from './workbench';
import { type Action, Dialog } from './WorkbenchDialogs';
import { Thumbnail } from './AssetPreview';
import { PreviewSources, usePreviewSources } from './preview-source';
import {
  archiveApi,
  type ArchiveAsset,
  type ArchiveCommand,
  type ArchivePage,
  type ArchiveQuery,
} from './archive-api';
import {
  ArchivePreview,
  AssetLabel,
  GalleryCard,
  dayLabel,
  fileTitle,
  matchTitle,
} from './ArchivePreview';
import {
  ArchiveRecords,
  AssetEditor,
  type EditorMode,
  Pagination,
  TrashConfirm,
  matchLabel,
} from './ArchiveDialogs';
import './archive.css';

const tabs = { archive: '比赛日归档', manage: '素材管理', studio: '选片工作台' };
const filters = {
  all: '全部素材',
  review: '待审核',
  pending: '待确认',
  accepted: '已入库',
  duplicate: '疑似重复',
};
const limit = 6;
export type LibraryTab = keyof typeof tabs;
type Nav = { tab: LibraryTab; onTab: (tab: LibraryTab) => void; children?: ReactNode };
export function ArchiveTabs({ tab, onTab, children }: Nav) {
  return (
    <header className="fa-head">
      <strong>素材库</strong>
      <nav aria-label="素材库视图">
        {(Object.keys(tabs) as LibraryTab[]).map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              if (tab !== t) onTab(t);
            }}
          >
            {tabs[t]}
          </button>
        ))}
      </nav>
      {children}
    </header>
  );
}

function DayRail({ data, select }: { data: ArchivePage; select: (day: string) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = rail.current;
    const active = el?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (el && active) el.scrollLeft = active.offsetLeft - (el.clientWidth - active.clientWidth) / 2;
  }, [data.day, data.days.length]);
  function scroll(n: number) {
    const el = rail.current;
    if (el) el.scrollBy({ left: el.clientWidth * n, behavior: 'smooth' });
  }
  if (!data.days.length) return null;
  return (
    <div className="fa-dates">
      <button onClick={() => scroll(-1)} aria-label="向左浏览比赛日">
        <ChevronLeft />
      </button>
      <div ref={rail}>
        {data.days.map((d) => (
          <button
            key={d.day}
            title={d.day}
            aria-pressed={d.day === data.day}
            onClick={() => select(d.day)}
          >
            <strong>
              <CalendarDays />
              {dayLabel(d.day)}
            </strong>
            <span>
              {d.matches ? d.matches + ' 场比赛' : d.day.slice(0, 4) + ' 年'}
              <small>
                <Video />
                {d.videos} 个视频
              </small>
            </span>
          </button>
        ))}
      </div>
      <button onClick={() => scroll(1)} aria-label="向右浏览比赛日">
        <ChevronRight />
      </button>
    </div>
  );
}

type Props = Nav & {
  client: ApiClient;
  root: string;
  meta: Workbench;
  revision: number;
  reload: () => void;
  onExpired: () => void;
  notice: (text: string) => void;
  onAction: (action: Action) => void;
  download: (rows: Asset[]) => void;
  transferTrigger: ReactNode;
};
type Editor = { mode: EditorMode; items: ArchiveAsset[] };
const empty: ArchiveAsset[] = [];
const noAssets = new Map<string, Asset>();

function TableRow({
  item: a,
  root,
  checked,
  toggle,
  edit,
  more,
  preview,
}: {
  item: ArchiveAsset;
  root: string;
  checked: boolean;
  toggle: () => void;
  edit: () => void;
  more: () => void;
  preview: () => void;
}) {
  const label = fileTitle(a);
  return (
    <tr className={checked ? 'is-selected' : ''}>
      <td>
        <input type="checkbox" aria-label={'选择 ' + label} checked={checked} onChange={toggle} />
      </td>
      <td>
        <button className="fa-view-item" aria-label={'预览 ' + label} onClick={preview}>
          <AssetLabel
            item={a}
            root={root}
            details={(a.day ? dayLabel(a.day) + ' · ' : '') + matchTitle(a)}
          />
        </button>
      </td>
      <td>{a.contributorName}</td>
      <td>{size(a.byteLength)}</td>
      <td>
        {a.inUse ? (
          <span className="fa-badge blue">
            <LockKeyhole />
            引用中
          </span>
        ) : (
          <span
            className={
              'fa-badge ' +
              (a.status === 'pending_review'
                ? 'amber'
                : a.status === 'accepted' || a.status === 'adopted'
                  ? 'green'
                  : '')
            }
          >
            {statuses[a.status]}
          </span>
        )}
        {a.duplicate && <small className="fa-badge amber">疑似重复</small>}
        {a.pending && <small className="fa-badge amber">待确认</small>}
      </td>
      <td>
        <button onClick={edit} aria-label={'编辑 ' + label} title="编辑素材">
          <Pencil />
        </button>
        <button onClick={more} aria-label={'更多操作 ' + label} title="更多操作">
          <Ellipsis />
        </button>
      </td>
    </tr>
  );
}

export function ArchiveDesk({
  client,
  root,
  revision,
  meta,
  tab,
  onTab,
  reload,
  onExpired,
  notice,
  onAction,
  download,
  transferTrigger,
}: Props) {
  const manage = tab === 'manage';
  const api = useMemo(() => archiveApi(client, root), [client, root]);
  const [query, setQuery] = useState<ArchiveQuery>(manage ? {} : { day: 'latest', kind: 'video' });
  const [search, setSearch] = useState('');
  const [page, go] = useState(0);
  const [data, publish] = useState<ArchivePage>();
  const [loading, busy] = useState(true);
  const [error, fail] = useState('');
  const [list, showList] = useState(false);
  const [focus, focusId] = useState('');
  const [selected, select] = useState<ArchiveAsset[]>([]);
  const [editing, edit] = useState<Editor>();
  const [records, setRecords] = useState<'history' | 'trash'>();
  const [menu, setMenu] = useState<ArchiveAsset>();
  const [detail, inspect] = useState<ArchiveAsset>();
  const [downloads, showDownloads] = useState(false);
  const check = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDivElement>(null);

  // Only keep selection across pages of the same query. In particular, changing
  // the match must never leave another match's files selected for deletion.
  function change(next: ArchiveQuery) {
    setQuery(next);
    go(0);
    select([]);
    focusId('');
    setSearch(next.q || '');
  }
  function filter(patch: ArchiveQuery) {
    const day = query.day === 'latest' ? data?.day || query.day : query.day;
    change({ ...query, day, ...patch });
  }
  function navigate(to: LibraryTab, pending = false) {
    if (to === 'studio') {
      onTab(to);
      return;
    }
    change(
      to === 'archive'
        ? { eventId: query.eventId, day: query.day || 'latest', kind: 'video' }
        : pending
          ? { tab: 'pending' }
          : { eventId: query.eventId, day: data?.day || undefined },
    );
    onTab(to);
  }
  useEffect(() => {
    if ((query.q || '') === search) return;
    const timer = setTimeout(() => filter({ q: search }), 240);
    return () => clearTimeout(timer);
  }, [search, query]);
  useEffect(() => {
    select([]);
    edit(undefined);
    setMenu(undefined);
    inspect(undefined);
  }, [revision]);
  useEffect(() => {
    const c = new AbortController();
    busy(true);
    fail('');
    void api
      .list({ ...query, q: query.q?.trim() || undefined, limit, offset: page * limit }, c.signal)
      .then((next) => {
        if (c.signal.aborted) return;
        if (!next.items.length && page > 0) {
          go(Math.max(0, Math.ceil(next.total / limit) - 1));
          return;
        }
        publish(next);
        select((rows) => rows.map((row) => next.items.find((a) => a.id === row.id) ?? row));
        busy(false);
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        fail(e.message || '读取归档失败');
        busy(false);
        publish(undefined);
        select([]);
        if (e.status === 401) onExpired();
      });
    return () => c.abort();
  }, [api, revision, query, page]);

  const rows = loading || !data ? empty : data.items;
  const current = detail ?? (!manage ? (rows.find((a) => a.id === focus) ?? rows[0]) : undefined);
  const sources = usePreviewSources(
    root,
    current,
    undefined,
    0,
    noAssets,
    false,
    !!current && !loading,
    onExpired,
  );
  const ids = new Set(selected.map((a) => a.id));
  const all = rows.length > 0 && rows.every((a) => ids.has(a.id));
  useLayoutEffect(() => {
    if (check.current) check.current.indeterminate = !all && rows.some((a) => ids.has(a.id));
  });
  function toggle(items: ArchiveAsset[]) {
    const fresh = items.filter((a) => !ids.has(a.id));
    if (selected.length + fresh.length > 100) return notice('每次最多选择 100 份素材');
    select(
      fresh.length
        ? [...selected, ...fresh]
        : selected.filter((a) => !items.some((b) => b.id === a.id)),
    );
  }
  async function submit(input: ArchiveCommand) {
    await api.command(input);
    edit(undefined);
    select([]);
    reload();
    notice(
      (
        {
          assign: '已调整归档',
          unassign: '已移至待确认',
          edit: '素材信息已更新',
          trash: '已移入回收站，保留 30 天',
          restore: '素材已恢复',
          purge: '已提交永久删除',
        } as const
      )[input.action],
    );
  }
  const matches =
    data?.matches.filter(
      (m) => (!query.eventId || query.eventId === m.eventId) && (!data.day || m.day === data.day),
    ) ?? [];
  const reviewable = selected.filter((a) => a.canReview && a.status === 'pending_review');
  const day = data?.day ?? '';
  const picked = selected.length > 0;
  function pick(a: ArchiveAsset) {
    if (manage) {
      inspect(a);
      return;
    }
    focusId(a.id);
    if (window.innerWidth <= 860) preview.current?.scrollIntoView?.({ block: 'nearest' });
  }
  function trash(items: ArchiveAsset[]) {
    if (items.some((a) => a.inUse))
      return notice('所选素材正被剪辑项目或剪辑包引用，请取消勾选受保护项。');
    edit({ mode: 'trash', items });
  }
  const selectPage = (
    <input
      type="checkbox"
      aria-label="全选本页"
      checked={all}
      disabled={!rows.length}
      ref={check}
      onChange={() => toggle(rows)}
    />
  );
  const selectedSize = size(selected.reduce((sum, a) => sum + a.byteLength, 0));
  const paging = data && (
    <Pagination
      page={page}
      total={data.total}
      limit={limit}
      onPage={(n) => {
        // Pin "latest" when paging so a new day cannot move a previous selection.
        if (query.day === 'latest' && data.day) setQuery({ ...query, day: data.day });
        go(n);
        focusId('');
      }}
    />
  );
  const controls = data && (
    <div className="fa-controls">
      {manage && (
        <label>
          <CalendarDays />
          <select
            aria-label="筛选比赛日"
            value={day}
            onChange={(e) =>
              filter({ day: e.target.value, matchId: '', contributor: '', team: '' })
            }
          >
            <option value="">全部日期</option>
            {day && !data.days.some((d) => d.day === day) && <option value={day}>{day}</option>}
            {data.days.map((d) => (
              <option key={d.day} value={d.day}>
                {d.day}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <UsersRound />
        <select
          aria-label="筛选球队"
          value={query.team || ''}
          onChange={(e) => filter({ team: e.target.value, matchId: '' })}
        >
          <option value="">全部球队</option>
          {data.teams.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        <Trophy />
        <select
          aria-label="筛选场次"
          value={query.matchId || ''}
          onChange={(e) => filter({ matchId: e.target.value })}
        >
          <option value="">全部场次</option>
          {matches
            .filter((m) => !query.team || query.team === m.home || query.team === m.away)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {matchLabel(m)}
              </option>
            ))}
        </select>
      </label>
      <label>
        <CircleUserRound />
        <select
          aria-label="筛选投稿人"
          value={query.contributor || ''}
          onChange={(e) => filter({ contributor: e.target.value })}
        >
          <option value="">全部投稿人</option>
          {data.contributors.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="fa-search">
        <Search />
        <input
          type="search"
          aria-label="搜索素材"
          maxLength={80}
          placeholder={manage ? '素材 / 投稿人' : '搜索视频'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <button
        onClick={() =>
          change(manage ? {} : { eventId: query.eventId, kind: 'video', day: day || 'latest' })
        }
      >
        重置
      </button>
      {!manage && (
        <>
          <label>
            <ArrowDownWideNarrow />
            <select
              aria-label="视频排序"
              value={query.sort || 'capture'}
              onChange={(e) => filter({ sort: e.target.value as ArchiveQuery['sort'] })}
            >
              <option value="capture">拍摄时间</option>
              <option value="upload">最新上传</option>
              <option value="oldest">最早上传</option>
            </select>
          </label>
          <div className="fa-switch">
            <button aria-label="网格视图" aria-pressed={!list} onClick={() => showList(false)}>
              <LayoutGrid />
            </button>
            <button aria-label="列表视图" aria-pressed={list} onClick={() => showList(true)}>
              <List />
            </button>
          </div>
        </>
      )}
    </div>
  );
  return (
    <PreviewSources.Provider value={sources}>
      <ArchiveTabs tab={tab} onTab={navigate}>
        {transferTrigger || (
          <button
            className="fa-button fa-downloads"
            aria-label="下载中心"
            onClick={() => showDownloads(true)}
          >
            <Download />
            <span>下载中心</span>
          </button>
        )}
        <button aria-label="刷新素材" onClick={reload} disabled={loading}>
          <RefreshCw />
        </button>
      </ArchiveTabs>
      {error ? (
        <div className="fa-empty" role="alert">
          {error}{' '}
          <button className="fa-button" onClick={reload}>
            重试
          </button>
        </div>
      ) : !data ? (
        <p role="status" className="fa-empty">
          正在读取比赛日归档…
        </p>
      ) : (
        <>
          <section className="fa-panel fa-overview">
            <div className="fa-between">
              <select
                className="fa-event"
                aria-label="筛选赛事"
                value={query.eventId || ''}
                onChange={(e) =>
                  change({
                    eventId: e.target.value,
                    ...(!manage ? { kind: 'video', day: 'latest' } : {}),
                  })
                }
              >
                <option value="">全部赛事及直传</option>
                {data.events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
              {manage ? (
                <div className="fa-tools">
                  <button className="fa-button" onClick={() => setRecords('history')}>
                    <History />
                    操作记录
                  </button>
                  <button className="fa-button" onClick={() => setRecords('trash')}>
                    <Trash2 />
                    回收站 <b>{data.counts.trash}</b>
                  </button>
                </div>
              ) : (
                <>
                  <small className="fa-auto">
                    <CircleCheck />
                    已自动归档
                  </small>
                  <button className="fa-pending" onClick={() => navigate('manage', true)}>
                    <Inbox />
                    待确认 {data.globalPending ?? data.counts.pending}
                  </button>
                </>
              )}
            </div>
            {!manage && (
              <DayRail
                data={data}
                select={(d) => change({ day: d, eventId: query.eventId, kind: 'video' })}
              />
            )}
          </section>
          {!manage && controls}
          <div
            className={
              'fa-main' +
              (manage ? ' manage' : '') +
              (editing?.mode === 'trash' ? ' confirming' : '')
            }
          >
            <section className="fa-panel fa-browser" aria-busy={loading}>
              {manage ? (
                <div>
                  <div className="fa-filters">
                    {(Object.keys(filters) as (keyof typeof filters)[]).map((key) => (
                      <button
                        key={key}
                        aria-pressed={(query.tab ?? 'all') === key}
                        onClick={() => filter({ tab: key })}
                      >
                        {filters[key]} {key !== 'all' && data.counts[key]}
                      </button>
                    ))}
                  </div>
                  {controls}
                  {picked && (
                    <div className="fa-batch">
                      <span>
                        已选 <b>{selected.length}</b> 项
                      </span>
                      <button aria-label="取消选择" onClick={() => select([])}>
                        取消选择
                      </button>
                      {reviewable.length > 0 && (
                        <>
                          <button
                            className="fa-button"
                            onClick={() => onAction({ mode: 'approve', items: reviewable })}
                          >
                            入库 {reviewable.length} 项
                          </button>
                          <button
                            className="fa-button"
                            onClick={() => onAction({ mode: 'return', items: reviewable })}
                          >
                            退回 {reviewable.length} 项
                          </button>
                        </>
                      )}
                      <button
                        className="fa-button"
                        onClick={() => edit({ mode: 'assign', items: selected })}
                      >
                        <FolderInput />
                        调整归档
                      </button>
                      <button className="fa-button" onClick={() => download(selected)}>
                        <Download />
                        批量下载
                      </button>
                      <button className="fa-button fa-danger" onClick={() => trash(selected)}>
                        <Trash2 />
                        移入回收站
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <header className="fa-between">
                  <h2>当日视频　{data.total}</h2>
                  <label>{selectPage}全选本页</label>
                </header>
              )}
              {loading ? (
                <p className="fa-empty" role="status">
                  加载中…
                </p>
              ) : !rows.length ? (
                <div className="fa-empty">
                  暂无符合条件的{manage ? '素材' : '视频'}
                  {!manage && (
                    <button className="fa-button" onClick={() => navigate('manage', true)}>
                      查看待确认素材
                    </button>
                  )}
                </div>
              ) : manage ? (
                <table className="fa-table">
                  <thead>
                    <tr>
                      <th>{selectPage}</th>
                      <th>素材名称</th>
                      <th>投稿人</th>
                      <th>大小</th>
                      <th>状态</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((a) => (
                      <TableRow
                        key={a.id}
                        item={a}
                        root={root}
                        checked={ids.has(a.id)}
                        toggle={() => toggle([a])}
                        preview={() => pick(a)}
                        more={() => setMenu(a)}
                        edit={() => edit({ mode: 'edit', items: [a] })}
                      />
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className={'fa-grid' + (list ? ' list' : '')}>
                  {rows.map((a) => (
                    <GalleryCard
                      key={a.id}
                      item={a}
                      root={root}
                      active={current?.id === a.id}
                      checked={ids.has(a.id)}
                      preview={() => pick(a)}
                      toggle={() => toggle([a])}
                    />
                  ))}
                </div>
              )}
              {!loading && (
                <div className="fa-pagination">
                  {manage && <small>共 {data.total} 项</small>}
                  {paging}
                </div>
              )}
            </section>
            {!manage && (
              <div ref={preview} className="fa-preview">
                {current ? (
                  <ArchivePreview key={current.id} item={current} root={root} />
                ) : (
                  <p className="fa-panel fa-empty">选择视频开始预览</p>
                )}
              </div>
            )}
          </div>
          {!manage && picked && (
            <footer className="fa-bottom">
              <div className="fa-stack">
                {selected.slice(0, 2).map((item) => (
                  <Thumbnail key={item.id} item={item} root={root} bare />
                ))}
              </div>
              <span>
                已选 <b>{selected.length}</b> 个视频
              </span>
              <small>{selectedSize}</small>
              <button onClick={() => select([])}>取消选择</button>
              <button
                className="fa-button"
                onClick={() => onAction({ mode: 'pack', items: selected })}
              >
                <FolderPlus />
                加入剪辑包
              </button>
              <button className="fa-button fa-primary" onClick={() => download(selected)}>
                <Download />
                批量下载原片
              </button>
            </footer>
          )}
          {editing &&
            (editing.mode === 'trash' ? (
              <TrashConfirm
                items={editing.items}
                root={root}
                submit={submit}
                close={() => edit(undefined)}
              />
            ) : (
              <AssetEditor
                mode={editing.mode}
                items={editing.items}
                data={data}
                submit={submit}
                close={() => edit(undefined)}
              />
            ))}
          {menu && (
            <Dialog name="素材操作" close={() => setMenu(undefined)}>
              <p>{fileTitle(menu)}</p>
              <div className="fp-actions">
                <button
                  onClick={() => {
                    setMenu(undefined);
                    edit({ mode: 'assign', items: [menu] });
                  }}
                >
                  调整归档
                </button>
                <button
                  onClick={() => {
                    setMenu(undefined);
                    download([menu]);
                  }}
                >
                  下载原片
                </button>
                {menu.canReview && menu.status === 'pending_review' && (
                  <>
                    <button
                      onClick={() => {
                        setMenu(undefined);
                        onAction({ mode: 'approve', items: [menu] });
                      }}
                    >
                      审核入库
                    </button>
                    <button
                      onClick={() => {
                        setMenu(undefined);
                        onAction({ mode: 'return', items: [menu] });
                      }}
                    >
                      退回修改
                    </button>
                  </>
                )}
                <button
                  className="fa-danger"
                  disabled={menu.inUse}
                  onClick={() => {
                    setMenu(undefined);
                    trash([menu]);
                  }}
                >
                  移入回收站
                </button>
              </div>
              {menu.inUse && <p>已被剪辑项目或剪辑包引用，暂不可移入回收站。</p>}
            </Dialog>
          )}
          {detail && (
            <Dialog name="查看素材" close={() => inspect(undefined)}>
              <ArchivePreview item={detail} root={root} />
            </Dialog>
          )}
          {downloads && (
            <Dialog name="下载中心" close={() => showDownloads(false)}>
              <p>当前没有下载任务。勾选素材后点击「批量下载」选择保存方式。</p>
              {meta.downloads.length > 0 && (
                <button className="fa-button" onClick={() => onTab('studio')}>
                  前往选片工作台查看下载记录
                </button>
              )}
            </Dialog>
          )}
        </>
      )}
      {records && (
        <ArchiveRecords
          mode={records}
          api={api}
          revision={revision}
          submit={submit}
          close={() => setRecords(undefined)}
        />
      )}
    </PreviewSources.Provider>
  );
}
