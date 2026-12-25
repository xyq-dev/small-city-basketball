import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDownUp,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Ellipsis,
  History,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { ApiClient } from '../api/client';
import { type Asset, type Workbench, statuses, time, size } from './workbench';
import { type Action, Dialog } from './WorkbenchDialogs';
import { PreviewSources, usePreviewSources } from './preview-source';
import {
  archiveApi,
  type ArchiveAsset,
  type ArchiveCommand,
  type ArchiveQuery,
} from './archive-api';
import { ArchivePreview, GalleryCard, dayLabel, fileTitle } from './ArchivePreview';
import {
  ArchiveRecords,
  AssetEditor,
  type EditorMode,
  TrashConfirm,
  matchLabel,
} from './ArchiveDialogs';
import { useGallery } from './useGallery';
import './archive.css';

const filters = {
  all: '全部状态',
  review: '待审核',
  pending: '待确认',
  accepted: '已入库',
  duplicate: '疑似重复',
};
const noAssets = new Map<string, Asset>();
type Props = {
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
  hasIntake: boolean;
  showReferences: () => void;
};
type Editor = { mode: EditorMode; items: ArchiveAsset[] };
type Panel = 'history' | 'trash' | 'downloads' | 'tools' | 'actions' | 'missing';

export function ArchiveDesk({
  client,
  root,
  revision,
  meta,
  reload,
  onExpired,
  notice,
  onAction,
  download,
  transferTrigger,
  hasIntake,
  showReferences,
}: Props) {
  const api = useMemo(() => archiveApi(client, root), [client, root]);
  const gallery = useGallery(api, revision, onExpired, notice);
  const { data, query, change, filter, selected, ids, disabled, loading, error, reading } = gallery;
  const [editing, edit] = useState<Editor>();
  const [panel, open] = useState<Panel>();
  const [detail, inspect] = useState<ArchiveAsset>();
  const sources = usePreviewSources(
    root,
    detail,
    undefined,
    0,
    noAssets,
    false,
    !!detail,
    onExpired,
  );
  const ordered = gallery.rows.flatMap(([, rows]) => rows);
  const index = detail ? ordered.indexOf(detail) : -1;
  const visible = new Set(ordered.map((a) => a.id));
  const hidden = selected.filter((a) => !visible.has(a.id)).length;
  const missing = selected.filter((a) => a.cosStored === false);
  const reviewable = selected.filter((a) => a.canReview && a.status === 'pending_review');
  const matches =
    data?.matches.filter(
      (m) =>
        (!query.eventId || query.eventId === m.eventId) &&
        (!query.day || query.day === m.day) &&
        (!query.team || query.team === m.home || query.team === m.away),
    ) ?? [];
  const limited = selected.length > 100;
  const more = data && data.total > data.items.length;
  const resettable =
    gallery.search ||
    query.day ||
    query.team ||
    query.matchId ||
    query.contributor ||
    query.kind ||
    (query.sort && query.sort !== 'capture') ||
    (query.tab && query.tab !== 'all');
  function close() {
    open(undefined);
    inspect(undefined);
  }
  function modify(mode: EditorMode, items: ArchiveAsset[]) {
    if (items.length > 100) return notice('调整归档和移入回收站每批最多 100 项，请分批选择。');
    if (mode === 'trash' && items.some((a) => a.inUse))
      return notice('所选素材正被剪辑项目或剪辑包引用，请取消勾选受保护项。');
    close();
    edit({ mode, items });
  }
  function action(a: Action) {
    close();
    onAction(a);
  }
  async function submit(input: ArchiveCommand) {
    await api.command(input);
    edit(undefined);
    gallery.clear();
    reload();
    notice(
      {
        assign: '已调整归档',
        unassign: '已移至待确认',
        edit: '素材信息已更新',
        trash: '已移入回收站，保留 30 天',
        restore: '素材已恢复',
        purge: '已提交永久删除',
      }[input.action],
    );
  }
  const tools = (
    <button
      aria-label="排序与更多筛选"
      title="排序、审核状态与更多操作"
      className="fa-options"
      onClick={() => open('tools')}
    >
      <ArrowDownUp />
    </button>
  );
  return (
    <PreviewSources.Provider value={sources}>
      <header className="fa-head">
        <h1>素材库</h1>
        <select
          className="fa-event"
          aria-label="筛选赛事"
          value={query.eventId || ''}
          disabled={!data}
          onChange={(e) => change({ eventId: e.target.value || undefined, kind: query.kind })}
        >
          <option value="">全部赛事及直传</option>
          {data?.events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <span className="fp-spacer" />
        {transferTrigger || (
          <button aria-label="下载中心" title="下载中心" onClick={() => open('downloads')}>
            <Download />
            <span>下载中心</span>
          </button>
        )}
        <button aria-label="回收站" title="回收站" onClick={() => open('trash')}>
          <Trash2 />
          <span>回收站</span>
        </button>
      </header>
      {error ? (
        <div className="fa-empty" role="alert">
          {error}
          <button className="fa-button" onClick={reload}>
            重试
          </button>
        </div>
      ) : !data ? (
        <p role="status" className="fa-empty">
          正在读取素材…
        </p>
      ) : (
        <>
          <section className="fa-controls" aria-label="素材筛选">
            <div className="fa-types" role="group" aria-label="素材类型">
              {(
                [
                  ['全部', undefined],
                  ['视频', 'video'],
                  ['照片', 'image'],
                ] as const
              ).map(([name, kind]) => (
                <button
                  key={name}
                  aria-pressed={query.kind === kind}
                  onClick={() => filter({ kind })}
                >
                  {name}
                </button>
              ))}
            </div>
            <label className="fa-date">
              <CalendarDays />
              <select
                aria-label="筛选比赛日"
                value={query.day || ''}
                onChange={(e) =>
                  filter({
                    day: e.target.value || undefined,
                    team: '',
                    matchId: '',
                    contributor: '',
                  })
                }
              >
                <option value="">比赛日期</option>
                {query.day && !data.days.some((d) => d.day === query.day) && (
                  <option>{query.day}</option>
                )}
                {data.days.map((d) => (
                  <option key={d.day} value={d.day}>
                    {d.day}
                  </option>
                ))}
              </select>
            </label>
            <select
              aria-label="筛选球队"
              value={query.team || ''}
              onChange={(e) => filter({ team: e.target.value, matchId: '' })}
            >
              <option value="">全部球队</option>
              {query.team && !data.teams.includes(query.team) && <option>{query.team}</option>}
              {data.teams.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label="筛选场次"
              value={query.matchId || ''}
              onChange={(e) => filter({ matchId: e.target.value })}
            >
              <option value="">全部场次</option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {matchLabel(m)}
                </option>
              ))}
            </select>
            <select
              aria-label="筛选投稿人"
              value={query.contributor || ''}
              onChange={(e) => filter({ contributor: e.target.value })}
            >
              <option value="">全部投稿人</option>
              {query.contributor && !data.contributors.some((c) => c.id === query.contributor) && (
                <option value={query.contributor}>已选投稿人</option>
              )}
              {data.contributors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <label className="fa-search">
              <Search />
              <input
                type="search"
                maxLength={80}
                placeholder="搜索素材"
                aria-label="搜索素材"
                value={gallery.search}
                onChange={(e) => gallery.setSearch(e.target.value)}
              />
            </label>
            {tools}
          </section>
          {resettable && (
            <div className="fa-applied">
              {query.tab && query.tab !== 'all' && <span>{filters[query.tab]}</span>}
              {query.sort && query.sort !== 'capture' && (
                <span>{query.sort === 'oldest' ? '最早上传' : '最新上传'}</span>
              )}
              {!disabled && <span>共 {data.total} 项</span>}
              <button onClick={() => change({})}>重置</button>
            </div>
          )}
          <section className="fa-album" aria-label="按比赛日浏览" aria-busy={loading}>
            {loading ? (
              <p className="fa-empty" role="status">
                加载中…
              </p>
            ) : !data.items.length ? (
              <div className="fa-empty">
                暂无符合条件的素材<button onClick={reload}>刷新素材</button>
              </div>
            ) : (
              gallery.rows.map(([day, items]) => {
                const checked = gallery.all(day, items);
                const some = selected.some((a) => a.day === day);
                const summary = data.days.find((d) => d.day === day);
                const count = !more
                  ? items.length
                  : !query.tab &&
                      !query.team &&
                      !query.q &&
                      !query.contributor &&
                      !query.matchId &&
                      summary
                    ? query.kind === 'video'
                      ? summary.videos
                      : query.kind === 'image'
                        ? summary.count - summary.videos
                        : summary.count
                    : null;
                return (
                  <section className="fa-group" key={day}>
                    <header className="fa-between">
                      <h2 title={day}>{day ? dayLabel(day) : '日期待确认'}</h2>
                      <span>{!count ? '已显示 ' + items.length : count} 项</span>
                      <span className="fp-spacer" />
                      {day && (
                        <label>
                          <input
                            type="checkbox"
                            aria-label={'全选当日 ' + day}
                            checked={checked}
                            disabled={disabled}
                            ref={(el) => {
                              if (el) el.indeterminate = some && !checked;
                            }}
                            onChange={() => void gallery.toggleDay(day, items)}
                          />
                          {reading === day ? '读取中…' : '全选当日'}
                        </label>
                      )}
                    </header>
                    <div className="fa-grid">
                      {items.map((item) => (
                        <GalleryCard
                          key={item.id}
                          item={item}
                          root={root}
                          checked={ids.has(item.id)}
                          disabled={disabled}
                          preview={() => inspect(item)}
                          toggle={() => gallery.toggle(item)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })
            )}
            {!loading && more && (
              <div className="fa-more">
                <button
                  className="fa-button"
                  disabled={disabled}
                  onClick={() => void gallery.more()}
                >
                  {reading === 'more' ? '加载中…' : '加载更多'}（{data.items.length} / {data.total}
                  ）
                </button>
              </div>
            )}
          </section>
          {selected.length > 0 && (
            <footer className="fa-bottom">
              <strong>
                <Check />
                已选 {selected.length} 项
              </strong>
              <button onClick={gallery.clear}>取消选择</button>
              {hidden > 0 && <small>含未显示 {hidden} 项</small>}
              <span className="fp-spacer" />
              <button
                aria-label="更多批量操作"
                title="调整归档、审核"
                disabled={disabled}
                onClick={() => open('actions')}
              >
                <Ellipsis />
              </button>
              <button
                className="fa-button fa-danger"
                disabled={disabled}
                onClick={() => modify('trash', selected)}
              >
                <Trash2 />
                移入回收站
              </button>
              <button
                className="fa-button fa-primary"
                disabled={disabled}
                onClick={() =>
                  missing.length && missing.length < selected.length
                    ? open('missing')
                    : download(selected)
                }
              >
                <Download />
                批量下载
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
          {panel === 'tools' && (
            <Dialog name="排序与更多筛选" close={close}>
              <div className="fa-form">
                <label>
                  日内排序
                  <select
                    value={query.sort || 'capture'}
                    onChange={(e) => filter({ sort: e.target.value as ArchiveQuery['sort'] })}
                  >
                    <option value="capture">拍摄时间</option>
                    <option value="upload">最新上传</option>
                    <option value="oldest">最早上传</option>
                  </select>
                </label>
                <label>
                  素材状态
                  <select
                    value={query.tab || 'all'}
                    onChange={(e) => filter({ tab: e.target.value as ArchiveQuery['tab'] })}
                  >
                    {Object.entries(filters).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="fp-actions">
                  <button
                    onClick={() => {
                      close();
                      reload();
                    }}
                  >
                    <RefreshCw />
                    刷新素材
                  </button>
                  <button onClick={() => open('history')}>
                    <History />
                    操作记录
                  </button>
                  {hasIntake && (
                    <button onClick={() => action({ mode: 'intake', items: [] })}>
                      首页直传设置
                    </button>
                  )}
                  <button className="fp-primary" onClick={close}>
                    完成
                  </button>
                </div>
              </div>
            </Dialog>
          )}
          {panel === 'missing' && (
            <Dialog name="部分原片不可用" close={close}>
              <p>{missing.length} 项没有可用原片，将从本次下载中排除。</p>
              <div className="fp-batch-files">
                {missing.map((a) => (
                  <p key={a.id}>{fileTitle(a)}</p>
                ))}
              </div>
              <button
                className="fp-primary"
                onClick={() => {
                  close();
                  download(selected.filter((a) => a.cosStored !== false));
                }}
              >
                继续下载 {selected.length - missing.length} 项
              </button>
            </Dialog>
          )}
          {panel === 'actions' && (
            <Dialog name="更多批量操作" close={close}>
              <p>
                已选 {selected.length} 项 ·{' '}
                {size(selected.reduce((sum, a) => sum + a.byteLength, 0))}
              </p>
              {hidden > 0 && <p>含未显示 {hidden} 项。请先加载全部已选素材，再批量审核。</p>}
              {limited ? (
                <p>调整归档和审核每批最多 100 项，请分批选择。</p>
              ) : (
                <div className="fp-actions">
                  <button onClick={() => modify('assign', selected)}>调整归档</button>
                  {!hidden && reviewable.length > 0 && (
                    <>
                      <button onClick={() => action({ mode: 'approve', items: reviewable })}>
                        入库 {reviewable.length} 项
                      </button>
                      <button onClick={() => action({ mode: 'return', items: reviewable })}>
                        退回 {reviewable.length} 项
                      </button>
                    </>
                  )}
                </div>
              )}
            </Dialog>
          )}
          {detail && (
            <Dialog name="查看素材" close={close}>
              <div className="fa-detail">
                <div className="fa-between">
                  <button
                    disabled={index <= 0}
                    aria-label="上一项"
                    onClick={() => inspect(ordered[index - 1])}
                  >
                    <ChevronLeft />
                  </button>
                  <strong>{fileTitle(detail)}</strong>
                  <button
                    disabled={index < 0 || index >= ordered.length - 1}
                    aria-label="下一项"
                    onClick={() => inspect(ordered[index + 1])}
                  >
                    <ChevronRight />
                  </button>
                </div>
                <ArchivePreview key={detail.id} item={detail} root={root} />
                <p>
                  {statuses[detail.status]} · {size(detail.byteLength)}
                  {detail.duplicate ? ' · 疑似重复' : ''}
                  {detail.inUse ? ' · 引用中，暂不可移入回收站' : ''}
                </p>
                <div className="fp-actions">
                  <button onClick={() => modify('edit', [detail])}>
                    <Pencil />
                    编辑
                  </button>
                  <button onClick={() => modify('assign', [detail])}>调整归档</button>
                  {detail.source === 'DIRECT' &&
                    detail.status !== 'withdrawn' &&
                    meta.events.some(
                      (e) =>
                        e.canAssign && (!detail.assignedEventId || detail.assignedEventId === e.id),
                    ) && (
                      <button onClick={() => action({ mode: 'assign', items: [detail] })}>
                        {detail.assignedEventId ? '更改关联赛事' : '关联赛事'}
                      </button>
                    )}
                  {detail.inUse && <button onClick={showReferences}>管理剪辑引用</button>}
                  {detail.canReview && detail.status === 'pending_review' && (
                    <>
                      <button onClick={() => action({ mode: 'approve', items: [detail] })}>
                        审核入库
                      </button>
                      <button onClick={() => action({ mode: 'return', items: [detail] })}>
                        退回修改
                      </button>
                    </>
                  )}
                  <button
                    disabled={detail.inUse}
                    className="fa-danger"
                    onClick={() => modify('trash', [detail])}
                  >
                    移入回收站
                  </button>
                  <button
                    onClick={() => {
                      close();
                      download([detail]);
                    }}
                    className="fp-primary"
                  >
                    下载原片
                  </button>
                </div>
              </div>
            </Dialog>
          )}
        </>
      )}
      {panel === 'downloads' && (
        <Dialog name="下载中心" close={close}>
          <p>当前没有下载任务。勾选素材后点击「批量下载」选择保存方式。</p>
          {meta.downloads.length > 0 && (
            <section className="fa-records">
              <h2>最近的下载请求</h2>
              {meta.downloads.map((row, i) => (
                <article key={i}>
                  {data?.items.find((a) => a.id === row.assetId)?.filename || '原片'} ·{' '}
                  {time(row.requestedAt)}
                </article>
              ))}
            </section>
          )}
        </Dialog>
      )}
      {(panel === 'trash' || panel === 'history') && (
        <ArchiveRecords mode={panel} api={api} revision={revision} submit={submit} close={close} />
      )}
    </PreviewSources.Provider>
  );
}
