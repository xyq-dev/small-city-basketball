import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Info, LockKeyhole, Trash2, X } from 'lucide-react';
import type {
  ArchiveAsset,
  ArchiveCommand,
  ArchivePage,
  HistoryItem,
  TrashItem,
  archiveApi,
} from './archive-api';
import { AssetLabel, fileTitle } from './ArchivePreview';
import { Dialog } from './WorkbenchDialogs';
import { size, time } from './workbench';

export type EditorMode = 'edit' | 'trash' | 'assign';
type Api = ReturnType<typeof archiveApi>;
type Mutation = { submit: (input: ArchiveCommand) => Promise<void>; close: () => void };

export function Pagination({
  total,
  page,
  limit,
  onPage,
}: {
  total: number;
  page: number;
  limit: number;
  onPage: (page: number) => void;
}) {
  const last = Math.max(0, Math.ceil(total / limit) - 1);
  if (!last) return null;
  const numbers = [...new Set([0, page - 1, page, page + 1, last])]
    .filter((i) => i >= 0 && i <= last)
    .sort((a, b) => a - b);
  return (
    <div className="fa-pages" aria-label="素材分页">
      <button disabled={page <= 0} aria-label="上一页" onClick={() => onPage(page - 1)}>
        <ChevronLeft />
      </button>
      {numbers.map((n, i) => (
        <span key={n}>
          {i && n > numbers[i - 1] + 1 ? '…' : ''}
          <button aria-current={page === n ? 'page' : undefined} onClick={() => onPage(n)}>
            {n + 1}
          </button>
        </span>
      ))}
      <button disabled={page >= last} aria-label="下一页" onClick={() => onPage(page + 1)}>
        <ChevronRight />
      </button>
    </div>
  );
}

export function matchLabel(m: ArchivePage['matches'][number]) {
  return time(m.startsAt).slice(5) + ' · ' + m.home + ' vs ' + m.away;
}

function useSave(submit: Mutation['submit']) {
  const [busy, lock] = useState(false);
  const [error, showError] = useState('');
  const sending = useRef(false);
  async function save(input: ArchiveCommand) {
    if (sending.current) return;
    sending.current = true;
    lock(true);
    showError('');
    try {
      await submit(input);
    } catch (e) {
      showError(e instanceof Error ? e.message : '操作失败，请稍后重试');
    } finally {
      sending.current = false;
      lock(false);
    }
  }
  return { busy, error, save };
}

export function AssetEditor({
  mode,
  items,
  data,
  submit,
  close,
}: Mutation & {
  mode: 'assign' | 'edit';
  items: ArchiveAsset[];
  data: ArchivePage;
}) {
  const first = items[0];
  const { busy, error, save } = useSave(submit);
  const ids = items.map((a) => a.id);
  const [day, setDay] = useState(items.every((a) => a.day === first.day) ? (first.day ?? '') : '');
  const [event, setEvent] = useState(
    items.every((a) => a.archiveEventId === first.archiveEventId)
      ? (first.archiveEventId ?? '')
      : '',
  );
  const [match, setMatch] = useState(
    items.every((a) => a.archiveMatchId === first.archiveMatchId)
      ? (first.archiveMatchId ?? '')
      : '',
  );
  const [unassign, remove] = useState(false);
  const [tags, changeTags] = useState(first.tags.join('，'));
  const labels = [
    ...new Set(
      tags
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  const invalid = mode === 'edit' && (labels.length > 10 || labels.some((tag) => tag.length > 20));
  const matches = data.matches.filter(
    (m) => (!event || m.eventId === event) && (!day || m.day === day),
  );
  return (
    <Dialog name={mode === 'edit' ? '编辑素材' : '调整归档'} busy={busy} close={close}>
      <form
        className="fa-form"
        onSubmit={(e) => {
          e.preventDefault();
          const value = new FormData(e.currentTarget);
          if (mode === 'edit') {
            if (!invalid)
              void save({
                action: 'edit',
                ids,
                name: String(value.get('name')).trim(),
                note: String(value.get('note')).trim(),
                tags: labels,
              });
          } else if (unassign) void save({ action: 'unassign', ids });
          else if (day)
            void save({
              action: 'assign',
              ids,
              day,
              eventId: event || null,
              matchId: match || null,
            });
        }}
      >
        {mode === 'edit' ? (
          <>
            <p>原文件名 · {first.filename}</p>
            <label>
              素材名称
              <input name="name" required maxLength={120} defaultValue={fileTitle(first)} />
            </label>
            <label>
              备注
              <textarea name="note" maxLength={200} defaultValue={first.archiveNote} />
            </label>
            <label>
              标签（用逗号分隔）
              <input value={tags} onChange={(e) => changeTags(e.target.value)} />
            </label>
            {invalid && <p role="alert">最多 10 个标签，每个不超过 20 字。</p>}
          </>
        ) : (
          <>
            <p>
              {items.length} 项 · {fileTitle(first)}
              {items.length > 1 ? ' 等' : ''}
            </p>
            <label>
              归档操作
              <select
                value={unassign ? 'remove' : 'assign'}
                onChange={(e) => remove(e.target.value === 'remove')}
              >
                <option value="assign">确认比赛日或调整场次</option>
                <option value="remove">移出比赛日，转待确认</option>
              </select>
            </label>
            {unassign ? (
              <p>只调整归档，保留原片及原投稿信息。</p>
            ) : (
              <>
                <label>
                  比赛日期（北京时间）
                  <input
                    type="date"
                    required
                    value={day}
                    onChange={(e) => {
                      setDay(e.target.value);
                      setMatch('');
                    }}
                  />
                </label>
                <label>
                  关联赛事
                  <select
                    value={event}
                    onChange={(e) => {
                      setEvent(e.target.value);
                      setMatch('');
                    }}
                  >
                    <option value="">不指定赛事</option>
                    {data.events.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  关联场次
                  <select
                    value={match}
                    onChange={(e) => {
                      const m = matches.find((m) => m.id === e.target.value);
                      setMatch(m?.id ?? '');
                      if (m) {
                        setEvent(m.eventId);
                        setDay(m.day);
                      }
                    }}
                  >
                    <option value="">不指定场次</option>
                    {matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {matchLabel(m)}
                      </option>
                    ))}
                  </select>
                </label>
                <p>按所选日期及场次统一归档，不更改投稿来源或素材授权。</p>
              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="fp-actions">
          <button type="button" onClick={close} disabled={busy}>
            取消
          </button>
          <button className="fp-primary" disabled={busy || invalid}>
            {busy ? '保存中…' : unassign ? '确认移出' : '保存'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function TrashConfirm({
  root,
  items,
  submit,
  close,
}: Mutation & { root: string; items: ArchiveAsset[] }) {
  const [reason, choose] = useState('');
  const { busy, error, save } = useSave(submit);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="fa-trash"
      aria-label="移入回收站"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header className="fa-between">
        <h2>
          <Trash2 /> 移入回收站
        </h2>
        <button disabled={busy} onClick={close} aria-label="关闭">
          <X />
        </button>
      </header>
      <p>
        已选 {items.length} {items.every((a) => a.kind === 'video') ? '个视频' : '份素材'} · 共{' '}
        {size(items.reduce((s, a) => s + a.byteLength, 0))}
      </p>
      <section>
        {items.map((a) => (
          <AssetLabel
            key={a.id}
            root={root}
            item={a}
            details={a.contributorName + ' · ' + size(a.byteLength)}
          />
        ))}
      </section>
      <label>
        移入原因
        <select value={reason} onChange={(e) => choose(e.target.value)}>
          <option value="">请选择原因</option>
          {['重复投稿', '画质不佳', '内容无关', '投稿人要求', '其他'].map((label) => (
            <option key={label}>{label}</option>
          ))}
        </select>
      </label>
      <div className="fa-note">
        <p>
          <Info />
          原片保留 30 天，期间可从回收站恢复。到期后自动清理。
        </p>
        <p>
          <LockKeyhole />
          剪辑项目正在使用的素材受保护。
        </p>
      </div>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button disabled={busy} onClick={close}>
          取消
        </button>
        <button
          disabled={busy || !reason || items.some((a) => a.inUse)}
          className="fa-destructive"
          onClick={() => void save({ action: 'trash', ids: items.map((a) => a.id), reason })}
        >
          <Trash2 />
          {busy ? '处理中…' : '确认移入'}
        </button>
      </footer>
    </dialog>
  );
}

type Result = { items: (HistoryItem | TrashItem)[]; total: number };
export function ArchiveRecords({
  mode,
  api,
  close,
  submit,
  revision,
}: Mutation & {
  mode: 'trash' | 'history';
  api: Api;
  revision: number;
}) {
  const [page, go] = useState(0);
  const [result, update] = useState<Result>();
  const [purge, confirm] = useState<TrashItem>();
  const [challenge, type] = useState('');
  const [failed, fail] = useState('');
  const [retry, bump] = useState(0);
  const { busy, error, save } = useSave(async (input) => {
    await submit(input);
    update(undefined);
    confirm(undefined);
    type('');
  });
  useEffect(() => {
    const c = new AbortController();
    fail('');
    update(undefined);
    void api[mode]({ limit: 10, offset: page * 10 }, c.signal)
      .then((data) => {
        if (c.signal.aborted) return;
        if (!data.items.length && page > 0) go(page - 1);
        else update(data);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message || '加载失败');
      });
    return () => c.abort();
  }, [mode, api, page, revision, retry]);
  return (
    <Dialog
      name={purge ? '永久删除' : mode === 'trash' ? '回收站' : '操作记录'}
      close={close}
      busy={busy}
    >
      {purge ? (
        <div className="fa-form">
          <strong>{purge.filename}</strong>
          <p>此操作将清理原片，无法恢复。请输入“永久删除”确认。</p>
          <input
            aria-label="输入永久删除"
            value={challenge}
            onChange={(e) => type(e.target.value)}
          />
          <div className="fp-actions">
            <button
              disabled={busy}
              onClick={() => {
                confirm(undefined);
                type('');
              }}
            >
              取消
            </button>
            <button
              className="fa-destructive"
              disabled={busy || challenge !== '永久删除'}
              onClick={() =>
                void save({
                  action: 'purge',
                  ids: [purge.id],
                  trashedAt: purge.trashedAt,
                  confirm: '永久删除',
                })
              }
            >
              确认永久删除
            </button>
          </div>
        </div>
      ) : (
        <>
          {mode === 'trash' && <p>原片保留 30 天。到期或确认永久删除后不可恢复。</p>}
          {failed ? (
            <p role="alert">
              {failed} <button onClick={() => bump((x) => x + 1)}>重试</button>
            </p>
          ) : !result ? (
            <p role="status">加载中…</p>
          ) : !result.total ? (
            <p>暂无记录</p>
          ) : (
            <>
              <div className="fa-records">
                {result.items.map((row) => (
                  <article key={row.id}>
                    <strong>{row.filename}</strong>
                    {'actor' in row ? (
                      <p>
                        {time(row.createdAt)} · {row.actor} · {row.action}
                      </p>
                    ) : (
                      <>
                        <p>
                          {size(row.byteLength)} · {time(row.trashedAt)} 移入
                        </p>
                        {row.purgeRequested || Date.parse(row.expiresAt) <= Date.now() ? (
                          <p>待清理，无法恢复</p>
                        ) : (
                          <>
                            <p>{time(row.expiresAt)} 到期（北京时间）</p>
                            <div className="fp-actions">
                              <button
                                disabled={busy}
                                onClick={() => void save({ action: 'restore', ids: [row.id] })}
                              >
                                恢复
                              </button>
                              <button
                                className="fa-danger"
                                disabled={busy}
                                onClick={() => {
                                  confirm(row);
                                  type('');
                                }}
                              >
                                永久删除
                              </button>
                            </div>
                          </>
                        )}
                      </>
                    )}
                    {row.reason && <small>{row.reason}</small>}
                  </article>
                ))}
              </div>
              <Pagination total={result.total} page={page} onPage={go} limit={10} />
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  );
}
