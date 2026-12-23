import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { X, Download } from 'lucide-react';
import {
  allowed,
  blockedReason,
  categories,
  canEditOriginal,
  canTransfer,
  original,
  size,
  statuses,
  title,
} from './workbench';
import type { Asset, Intake, Filters, DownloadScope, Workbench, Purpose } from './workbench';
import { downloadOriginals, originalDownloadMode } from './original-download';

export function Dialog({
  name,
  close,
  children,
  busy = false,
}: {
  name: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="fp-dialog"
      ref={ref}
      aria-label={name}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <h2>{name}</h2>
        <button disabled={busy} aria-label="关闭" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function ExtraFilters({
  filters,
  teams,
  set,
  clear,
  close,
}: {
  filters: Filters;
  teams: string[];
  set: (f: Filters) => void;
  clear: () => void;
  close: () => void;
}) {
  const [f, change] = useState(filters);
  return (
    <Dialog close={close} name="更多筛选">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          set(f);
          close();
        }}
      >
        <div className="fp-dates">
          <label>
            球队 / 村委
            <select value={f.team} onChange={(e) => change({ ...f, team: e.target.value })}>
              <option value="">全部球队</option>
              {teams.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            素材分类
            <select value={f.category} onChange={(e) => change({ ...f, category: e.target.value })}>
              <option value="">全部分类</option>
              {Object.entries(categories).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          来源
          <select value={f.source} onChange={(e) => change({ ...f, source: e.target.value })}>
            <option value="">全部来源</option>
            <option value="DIRECT">首页直传</option>
            <option value="EVENT">赛事投稿</option>
          </select>
        </label>
        <label>
          审核进度
          <select value={f.status} onChange={(e) => change({ ...f, status: e.target.value })}>
            <option value="">全部进度</option>
            {Object.entries(statuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          使用范围
          <select value={f.use} onChange={(e) => change({ ...f, use: e.target.value })}>
            <option value="">全部范围</option>
            <option value="none">无对外使用许可</option>
            <option value="promo">可用于赛事宣传</option>
            <option value="commercial">可用于商业广告</option>
          </select>
        </label>
        <div className="fp-dates">
          <label>
            日期依据
            <select
              value={f.dateBasis}
              onChange={(e) => change({ ...f, dateBasis: e.target.value })}
            >
              <option value="upload">上传时间</option>
              <option value="capture">拍摄时间</option>
            </select>
          </label>
          <label>
            时段（北京时间）
            <select
              value={f.range}
              onChange={(e) => change({ ...f, range: Number(e.target.value), start: '', end: '' })}
            >
              <option value="0">全部或自定义</option>
              <option value="1">今天</option>
              <option value="7">近 7 天</option>
              <option value="30">近 30 天</option>
            </select>
          </label>
        </div>
        <div className="fp-dates">
          <label>
            起始日期
            <input
              type="date"
              max={f.end}
              value={f.start}
              onChange={(e) => change({ ...f, range: 0, start: e.target.value })}
            />
          </label>
          <label>
            结束日期
            <input
              type="date"
              min={f.start}
              value={f.end}
              onChange={(e) => change({ ...f, range: 0, end: e.target.value })}
            />
          </label>
        </div>
        <div className="fp-actions">
          <button
            type="button"
            onClick={() => {
              clear();
              close();
            }}
          >
            重置筛选
          </button>
          <button className="fp-primary">应用筛选</button>
        </div>
      </form>
    </Dialog>
  );
}
type Mode = 'pack' | 'return' | 'assign' | 'intake' | 'approve';
export type Action = { mode: Mode; items: Asset[] };
const names = {
  pack: '加入剪辑包',
  return: '退回修改',
  assign: '关联赛事',
  intake: '首页直传设置',
  approve: '审核入库',
};
export function ActionDialog({
  action,
  initialPurpose,
  meta,
  intake,
  close,
  submit,
}: {
  initialPurpose?: Purpose;
  action: Action;
  meta: Workbench;
  intake: Intake | null;
  close: () => void;
  submit: (action: Action, args: Record<string, unknown>) => Promise<void>;
}) {
  const { mode, items } = action;
  const currentIntake = intake?.autoWhenSingleOrg ? 'auto' : intake?.receivesHere ? 'org' : '';
  const [intakeMode, changeIntake] = useState(currentIntake);
  const keepIntake =
    mode === 'intake' && (!intake?.canEdit || !intakeMode || intakeMode === currentIntake);
  const [purpose, setPurpose] = useState<Purpose>(initialPurpose ?? 'promo'),
    [target, setTarget] = useState('');
  const [pending, setPending] = useState(false),
    [message, setMessage] = useState('');
  const pack = meta.packs.find((p) => p.id === target);
  const type = pack?.purpose || purpose;
  const count = items.filter((a) => (pack ? canTransfer(a, pack) : allowed(a, type))).length;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || keepIntake) return;
    const args = Object.fromEntries(new FormData(e.currentTarget));
    if (mode === 'pack') {
      Object.assign(
        args,
        pack
          ? {
              packId: pack.id,
              name: pack.name,
              purpose: pack.purpose,
              brand: pack.brand,
              channels: pack.channels,
            }
          : {
              purpose,
              channels: String(args.channels || '')
                .split(/[,，]/)
                .map((v) => v.trim())
                .filter(Boolean),
            },
      );
    }
    setPending(true);
    setMessage('');
    try {
      await submit(action, args);
      close();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : '操作失败，请刷新重试');
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog name={names[mode]} close={close} busy={pending}>
      <form onSubmit={save}>
        {mode === 'pack' && (
          <>
            <label>
              目标剪辑包
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">＋ 新建剪辑包</option>
                {meta.packs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.purpose === 'promo' ? '赛事宣传' : '商业广告'}
                  </option>
                ))}
              </select>
            </label>
            {!pack && (
              <>
                <label>
                  剪辑包名称
                  <input required maxLength={40} name="name" placeholder="例如 渔网杯宣传片" />
                </label>
                <label>
                  使用范围
                  <select
                    value={purpose}
                    onChange={(e) =>
                      setPurpose(e.target.value === 'commercial' ? 'commercial' : 'promo')
                    }
                  >
                    <option value="promo">赛事宣传</option>
                    <option value="commercial">商业广告</option>
                  </select>
                </label>
                {type === 'commercial' && (
                  <>
                    <label>
                      品牌
                      <input required maxLength={40} name="brand" />
                    </label>
                    <label>
                      发布渠道
                      <input required name="channels" placeholder="多个渠道用逗号隔开" />
                    </label>
                  </>
                )}
              </>
            )}
            {pack?.purpose === 'commercial' && (
              <p>
                {pack.brand} · {pack.channels.join('、')}
              </p>
            )}
            <p>
              已选 {items.length} 份，可加入 {count}{' '}
              份。保存时将按实际用途复核，未获许可的素材不会加入。
            </p>
          </>
        )}
        {mode === 'intake' && (
          <>
            <p>
              当前接收机构　{intake?.orgName || (intake?.receivesHere ? '本机构' : '未指向本机构')}
            </p>
            {intake?.canEdit && (
              <label>
                接收方式
                <select
                  name="mode"
                  value={intakeMode}
                  onChange={(e) => changeIntake(e.target.value)}
                >
                  {!currentIntake && <option value="">保留当前设置</option>}
                  <option value="org">收到当前机构</option>
                  {(intake.activeOrganizations === 1 || currentIntake === 'auto') && (
                    <option value="auto">仅一个机构时自动接收</option>
                  )}
                </select>
              </label>
            )}
          </>
        )}
        {mode === 'assign' && (
          <label>
            选择本机构赛事
            <select name="eventId" required defaultValue={items[0].assignedEventId || ''}>
              <option value="">请选择赛事</option>
              {meta.events
                .filter((e) => e.canAssign)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
            {!meta.events.some((e) => e.canAssign) && <p>当前没有可关联的赛事。</p>}
          </label>
        )}
        {mode === 'approve' && (
          <p>确认将 {items.length} 份待审核素材入库？此操作不会公开发布或新增使用授权。</p>
        )}
        {mode === 'return' && (
          <label>
            退回 {items.length} 份素材，投稿人将看到原因
            <textarea
              name="reason"
              required
              minLength={2}
              maxLength={200}
              placeholder="请说明需要调整的地方"
            />
          </label>
        )}
        {message && <p role="alert">{message}</p>}
        <div className="fp-actions">
          <button type="button" disabled={pending} onClick={close}>
            关闭
          </button>
          {(mode !== 'intake' || intake?.canEdit) && (
            <button
              disabled={pending || keepIntake || (mode === 'pack' && !count)}
              className="fp-primary"
            >
              {pending ? '处理中…' : '确认' + (mode === 'intake' ? '保存' : names[mode])}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
type Job = { file: Asset; received: number; result?: string | null };
export function useTransfers(root: string, refresh: () => void) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [pack, setPack] = useState<DownloadScope>();
  const close = () => setJobs([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const todo = jobs
    .filter((j) => j.result !== null)
    .flatMap((j) => original(j.file, root, pack) ?? []);
  const [mode, setMode] = useState(originalDownloadMode(todo.length));
  const ok = jobs.filter((j) => j.result === null).length;
  const patch = (id: string, fields: Partial<Job>) =>
    setJobs((prev) => prev.map((j) => (j.file.id === id ? { ...j, ...fields } : j)));
  function open(items: Asset[], scope?: DownloadScope) {
    if (controller.current || !items.length) return;
    const files = items.flatMap((a) => original(a, root, scope) ?? []);
    setJobs(items.map((file) => ({ file, received: 0 })));
    setPack(scope);
    setMode(originalDownloadMode(files.length));
    setError('');
    // Invoke the native picker within the user gesture, before any render or async work.
    if (!scope && files.length && items.every((a) => canEditOriginal(a) || !original(a, root)))
      void run(files);
  }
  async function run(files = todo) {
    if (controller.current || !files.length) return;
    const ctl = new AbortController();
    controller.current = ctl;
    setBusy(true);
    setError('');
    setJobs((prev) => prev.map((j) => (j.result === null ? j : { file: j.file, received: 0 })));
    try {
      setMode(
        await downloadOriginals(
          files,
          ctl.signal,
          (id, received) => patch(id, { received }),
          (id, result) => patch(id, { result }),
        ),
      );
    } catch (e) {
      setError(
        ctl.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')
          ? '本次操作已取消'
          : '无法开始下载，请检查文件夹写入权限',
      );
    } finally {
      controller.current = null;
      setBusy(false);
      if (!ctl.signal.aborted) refresh();
    }
  }
  const dialog = jobs.length ? (
    <Dialog name="下载原片" busy={busy} close={close}>
      <p>
        共 {jobs.length} 份 · {mode === 'saved' ? '已保存' : '已发起'} {ok} 份
        {todo.length > 0 && <> · 待下载 {todo.length} 份</>}
        {jobs.length > ok + todo.length && <> · 不可下载 {jobs.length - ok - todo.length} 份</>}
      </p>
      <div className="fp-jobs">
        {jobs.map(({ file, received, result }) => {
          const f = original(file, root, pack);
          return (
            <div key={file.id}>
              <strong>{title(file)}</strong>
              <small>
                {size(file.byteLength)} ·{' '}
                {result === null
                  ? mode === 'saved'
                    ? '已保存'
                    : '已发起，请在浏览器确认'
                  : !f
                    ? blockedReason(file, pack)
                    : result ||
                      (received
                        ? Math.floor((received * 100) / file.byteLength) + '%'
                        : !pack && canEditOriginal(file)
                          ? '内部剪辑'
                          : f.url.includes('purpose=promo')
                            ? '赛事宣传'
                            : '商业广告 · ' + file.commercial?.brand)}
              </small>
              {busy && !!received && result === undefined && (
                <progress max={file.byteLength} value={received} />
              )}
            </div>
          );
        })}
      </div>
      {mode === 'saved' ? (
        todo.length > 0 && <p>每份原片单独验证，网络中断后自动重试。</p>
      ) : (
        <p>浏览器可能要求允许下载多个文件。请在下载记录中确认保存结果。</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="fp-actions">
        {busy ? (
          <button onClick={() => controller.current?.abort()}>停止下载</button>
        ) : (
          <>
            <button onClick={close}>关闭</button>
            {todo.length > 0 && (
              <button className="fp-primary" onClick={() => void run()}>
                <Download />
                {jobs.some((j) => j.result) ? '重试失败项' : '开始下载'}
              </button>
            )}
          </>
        )}
      </div>
    </Dialog>
  ) : null;
  return { open, dialog };
}
