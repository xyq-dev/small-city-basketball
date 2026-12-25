import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { X, Download, Folder, Check, Info, ImageOff, Minus } from 'lucide-react';
import {
  allowed,
  blockedReason,
  categories,
  canEditOriginal,
  canTransfer,
  size,
  statuses,
  title,
} from './workbench';
import type { Asset, Intake, Filters, Workbench, Purpose, Pack } from './workbench';
import { originalDownloadMode, zipLimitMessage } from './original-download';
import { Thumbnail } from './AssetPreview';
import { useTransferQueue, useProgress, type Meter } from './transfer-queue';
import './transfer.css';

export function Dialog({
  name,
  close,
  children,
  busy = false,
  minimize = false,
}: {
  name: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
  minimize?: boolean;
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
        <button disabled={busy} aria-label={minimize ? '最小化下载任务' : '关闭'} onClick={close}>
          {minimize ? <Minus /> : <X />}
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

function TransferProgress({ meter, compact }: { meter: Meter; compact?: boolean }) {
  const value = useProgress(meter);
  return (
    <>
      {value === undefined ? compact && '下载中' : value + '%'}
      <progress aria-label="本次下载进度" max={100} value={value} />
    </>
  );
}

function FileProgress({ meter, file }: { meter: Meter; file: Asset }) {
  const value = useProgress(meter, file.id);
  return <progress aria-label={title(file)} max={file.byteLength} value={value} />;
}

export function useTransfers(
  root: string,
  refresh: () => void,
  assets?: ReadonlyMap<string, Asset>,
  packs?: readonly Pack[],
) {
  const {
    batches,
    current,
    occupied,
    select,
    active,
    meter,
    next,
    status,
    open,
    source,
    run,
    stop,
    remove,
  } = useTransferQueue(root, refresh, assets, packs);
  const pendingIds = new Set(
    batches.flatMap((b) => b.jobs.filter((j) => !j.outcome && j.url).map((j) => j.file.id)),
  );
  if (!current) {
    const state = next && status(next);
    const label = '下载任务 · ' + state + ' · 共 ' + batches.length + ' 批';
    const trigger = next ? (
      <button
        className="fp-transfer-trigger"
        data-state={state}
        aria-label={label}
        title={label + '，点击查看'}
        aria-haspopup="dialog"
        onClick={() => select(next.id)}
      >
        <Download />
        {meter ? <TransferProgress meter={meter} compact /> : state}
      </button>
    ) : null;
    return { open, dialog: null, trigger, pendingIds };
  }
  const { jobs, scope: pack, error } = current;
  const busy = !!active;
  const close = () => select(undefined);
  const todo = jobs.filter((j) => !j.outcome && source(j));
  const remaining = todo.flatMap((j) => source(j) ?? []);
  const failed = todo.filter((j) => j.failure);
  const started = jobs.filter((j) => j.outcome === 'started').length;
  const saved = jobs.filter((j) => j.outcome === 'saved').length;
  const blocked = jobs.length - todo.length - started - saved;
  const sceneCount = jobs.reduce((n, j) => n + j.scenes.length, 0);
  const folder = originalDownloadMode(todo.length) === 'saved';
  const limit = remaining.length > 1 ? zipLimitMessage(remaining) : '';
  function retry() {
    if (failed.length === 1 && (failed[0].method !== 'folder' || !folder))
      return run('browser', failed);
    return run(folder ? 'folder' : 'zip', failed);
  }

  const dialog = (
    <Dialog name="下载原片" minimize={busy} close={close}>
      <section className="fp-transfer">
        <div className="fp-transfer-batches">
          {batches.length > 1 && (
            <select
              aria-label="切换下载批次"
              value={current.id}
              onChange={(e) => select(Number(e.target.value))}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  第 {b.id} 批 · {status(b)} · {b.jobs.length} 份 · {title(b.jobs[0].file)}
                </option>
              ))}
            </select>
          )}
          {active !== current && <button onClick={remove}>移除本批</button>}
        </div>
        <h3>
          {sceneCount ? sceneCount + ' 个镜头，合并为 ' : ''}
          {jobs.length} 份原片{blocked > 0 && ' · ' + blocked + ' 份不可下载'}
        </h3>
        <p>原片保留完整时长，选段时间请查看剪辑单。</p>
        {occupied.length > 1 && (
          <p>所选原片已在第 {occupied.join('、')} 批，请切换批次查看，未重复添加。</p>
        )}
        {current.skipped > 0 && <p>已跳过其他批次中相同用途的 {current.skipped} 份待下载原片。</p>}
        <div className="fp-jobs" key={current.id}>
          {jobs.map((j) => {
            const { outcome, failure, scenes } = j;
            const file = assets?.get(j.file.id) ?? j.file;
            const src = source(j);
            const usage =
              !pack && canEditOriginal(file)
                ? '内部剪辑'
                : src?.url.includes('purpose=promo')
                  ? '赛事宣传'
                  : '商业广告 · ' + (file.commercial?.brand ?? '');
            return (
              <div key={file.id} className="fp-transfer-row">
                {src ? <Thumbnail item={file} root={root} /> : <ImageOff />}
                <div className="fp-transfer-info">
                  <strong title={title(file)}>{title(file)}</strong>
                  <small>
                    {file.contentType.split('/')[1]?.toUpperCase()} · {size(file.byteLength)}
                    {src && ' · ' + usage}
                    {scenes.length > 0 && ' · 镜头 ' + scenes.join('、')}
                  </small>
                  {!src ? (
                    <small className="fp-transfer-error">
                      {assets && !assets.has(file.id)
                        ? '素材尚未加载或已移除，请加载更多或刷新素材库。'
                        : current.packId !== undefined && j.url
                          ? '剪辑包、素材成员或授权已变化，请重新选择。'
                          : j.url
                            ? '原片权限或用途已变化，请重新核对。'
                            : blockedReason(file, pack)}
                    </small>
                  ) : failure ? (
                    <small className="fp-transfer-error">{failure}</small>
                  ) : current === active && meter?.has(file.id) && !outcome ? (
                    <FileProgress meter={meter} file={file} />
                  ) : null}
                </div>
                {outcome === 'saved' ? (
                  <span className="fp-transfer-done">
                    <Check />
                    已保存
                  </span>
                ) : src ? (
                  <div className="fp-transfer-single">
                    {outcome === 'started' && (
                      <span className="fp-transfer-done">
                        <Check />
                        已发起
                      </span>
                    )}
                    {started > 0 && !outcome && !failure && !busy && <small>未发起</small>}
                    <button disabled={busy} onClick={() => void run('browser', [j])}>
                      <Download />
                      {outcome === 'started' ? '重新下载' : '普通下载'}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div
          className={
            'fp-transfer-note ' +
            (error || failed.length ? 'warning' : saved || started ? 'success' : '')
          }
          role={error || failed.length ? 'alert' : 'status'}
        >
          <Info />
          <div>
            <strong>
              {active ? (
                active === current ? (
                  <>正在下载… {meter && <TransferProgress meter={meter} />}</>
                ) : (
                  '第 ' +
                  active.id +
                  ' 批下载中' +
                  (todo.length > 0 ? '，结束后请手动启动本批' : '')
                )
              ) : (
                error ||
                (failed.length
                  ? '有 ' + failed.length + ' 份原片未完成'
                  : saved || started
                    ? [saved && '已保存 ' + saved + ' 份', started && '已发起 ' + started + ' 份']
                        .filter(Boolean)
                        .join(' · ')
                    : todo.length
                      ? '请选择保存方式'
                      : '清单中没有可下载的原片')
              )}
            </strong>
            {busy && <p>最小化后可继续选片和连播。刷新或离开工作台会中断下载。</p>}
            {!busy && started > 0 && (
              <p>请在浏览器下载列表核对保存结果。若被拦截，可逐份重新下载。</p>
            )}
            {!busy && todo.length > 0 && (
              <p>
                {limit ||
                  (folder ? '可选择保存位置，也可' : '当前浏览器不支持选择文件夹，可') +
                    (todo.length > 1 ? '下载 ZIP 或逐份普通下载。' : '点击原片旁的普通下载。')}
              </p>
            )}
          </div>
        </div>
        <div className="fp-actions">
          {active ? (
            <>
              {active === current ? (
                <button onClick={stop}>停止下载</button>
              ) : (
                <button onClick={() => select(active.id)}>查看下载中</button>
              )}
              <button className="fp-primary" onClick={close}>
                最小化
              </button>
            </>
          ) : (
            <>
              <button onClick={close}>关闭</button>
              {todo.length > 0 && (
                <small>待下载 {size(remaining.reduce((n, f) => n + f.byteLength, 0))}</small>
              )}
              {todo.length > 0 && folder && (
                <button onClick={() => void run('folder', todo)}>
                  <Folder />
                  {'showDirectoryPicker' in window ? '选择文件夹' : '选择保存位置'}
                </button>
              )}
              {todo.length > 1 && !limit && (
                <button className="fp-primary" onClick={() => void run('zip', todo)}>
                  <Download />
                  {started || saved ? '下载剩余 · ZIP' : '普通下载全部 · ZIP'}
                </button>
              )}
              {failed.length > 0 && (failed.length === 1 || folder || !limit) && (
                <button onClick={() => void retry()}>重试失败项</button>
              )}
            </>
          )}
        </div>
      </section>
    </Dialog>
  );
  return { open, dialog, trigger: null, pendingIds };
}
