import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CircleCheck, Eye, FileClock, ShieldCheck } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, type ApiClient } from '../api/client';
import type { EventRepository, EventRecord } from '../domain/types';
import { useResource, message } from '../registration/shared';
import { Frame, Steps, Upload, Metrics, Findings, Recognition } from './StewardPanels';
import { Dialog, EditGame, ScheduleTable } from './ScheduleTable';
import {
  service,
  games,
  type Desk,
  type Draft,
  type Preview,
  type ImportHistory,
  type Match,
} from './schedule';
import './steward.css';

interface Props {
  client: ApiClient;
  repository: EventRepository;
  orgId: string;
  userName: string;
  history: ImportHistory;
}
type Worker = ReturnType<typeof service>;
export default function EventStewardPage({ client, repository, orgId, userName, history }: Props) {
  const eventId = useParams().eventId!;
  const api = useMemo(() => service(client, orgId, eventId), [client, orgId, eventId]);
  const desk = useResource(api.desk);
  const [others, setOthers] = useState<EventRecord[]>([]);
  useEffect(() => {
    let active = true;
    if (desk.data)
      void repository
        .list()
        .then((result) => {
          if (active) setOthers(result);
        })
        .catch(() => {
          if (active) setOthers([]);
        });
    if (desk.data?.scheduleNotice || [401, 403, 404].includes(desk.errorStatus ?? 0))
      history.delete(eventId);
    return () => {
      active = false;
    };
  }, [repository, desk.data, history, eventId, desk.errorStatus]);

  if (!desk.data)
    return (
      <main className="st-gate">
        <h1>AI 赛事管家</h1>
        {desk.loading ? (
          <p role="status">正在核对赛事权限…</p>
        ) : (
          <>
            <p role="alert">{desk.error || '无法读取本届赛事'}</p>
            <button className="st-secondary" onClick={desk.reload}>
              重新读取
            </button>
          </>
        )}
        <Link to="/events">返回赛事中心</Link>
      </main>
    );
  return (
    <Workspace
      key={eventId}
      api={api}
      desk={desk.data}
      history={history}
      others={others}
      userName={userName}
      reload={desk.reload}
    />
  );
}

function Workspace({
  api,
  desk,
  history,
  userName,
  others,
  reload,
}: {
  api: Worker;
  desk: Desk;
  history: ImportHistory;
  userName: string;
  others: EventRecord[];
  reload: () => void;
}) {
  const { event } = desk,
    base = '/events/' + encodeURIComponent(event.id);
  const alive = useRef(true),
    lock = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [draft, setDraft] = useState<Draft>();
  const [preview, setPreview] = useState<Preview>();
  const [agreed, agree] = useState(false);
  const [accepted, confirm] = useState(false);
  const [modal, setModal] = useState<'history' | 'dates' | 'rows'>();
  const [edit, setEdit] = useState<Match>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [publicId, setPublicId] = useState(desk.scheduleNotice?.publicEventId);
  const [denied, setDenied] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const records = history.get(event.id) ?? [];
  const needsDates = !!draft?.corrections.length && !agreed;
  const needsGap = !!preview?.shortGapWarnings.some((w) => w.requiresConfirmation);
  const blocked = !!preview?.conflicts.length;
  const step = publicId
    ? 5
    : preview
      ? blocked || (needsGap && !accepted)
        ? 3
        : 4
      : draft
        ? 2
        : 1;
  const available =
    event.format === 'GROUP_KNOCKOUT' &&
    !desk.published &&
    !desk.revisionId &&
    ['DRAFT', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED'].includes(event.status);
  const alerts = [
    ...(error ? [error] : []),
    ...(needsDates ? ['跨年日期待核对'] : []),
    ...(preview?.conflicts.map((c) => c.message) ?? []),
    ...(needsGap && !accepted ? ['短间隔待确认'] : []),
  ];
  function reset(next?: Draft) {
    setDraft(next);
    setPreview(undefined);
    agree(false);
    confirm(false);
    setModal(undefined);
    setError('');
    setNotice('');
  }
  function remember(value: Draft, saved: boolean) {
    const existing = history.get(event.id) ?? [];
    history.set(
      event.id,
      [
        { at: Date.now(), version: event.version, draft: value, saved },
        ...existing.filter((r) => r.draft !== value),
      ].slice(0, 5),
    );
  }
  async function run(action: '识别' | '检查' | '发布', task: () => Promise<void>) {
    if (lock.current || denied || publicId || uncertain) return;
    lock.current = true;
    setBusy(action);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (cause) {
      if (!alive.current) return;
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
        history.delete(event.id);
        reset();
        setDenied(true);
      } else if (
        action === '发布' ||
        (cause instanceof ApiError &&
          ['STALE_PREVIEW', 'NOTICE_ALREADY_PUBLIC'].includes(cause.apiCode))
      ) {
        setPreview(undefined);
        confirm(false);
        setUncertain(true);
      }
      setError(message(cause));
    } finally {
      lock.current = false;
      if (alive.current) setBusy('');
    }
  }
  function parse(file: File) {
    void run('识别', async () => {
      reset();
      const parsed = await api.parse(file);
      if (!alive.current) return;
      const value = { ...parsed, filename: file.name, city: desk.organizer?.region ?? '' };
      remember(value, false);
      setDraft(value);
    });
  }
  function inspect() {
    if (!draft || needsDates) return;
    void run('检查', async () => {
      confirm(false);
      const checked = await api.preview(draft, event.version);
      if (alive.current) setPreview(checked);
    });
  }
  function publish() {
    if (!draft || !preview || step !== 4) return;
    void run('发布', async () => {
      const id = await api.publish(draft, event.version, preview, needsGap && accepted);
      if (!alive.current) return;
      history.delete(event.id);
      reset();
      setPublicId(id);
    });
  }
  function update(next: Draft) {
    setDraft(next);
    setPreview(undefined);
    confirm(false);
    setError('');
    setNotice('');
  }
  function saveMatch(row: Match) {
    if (!draft) return;
    const updated = {
      ...draft,
      corrections: draft.corrections.filter(
        (c) => c.officialOrder !== row.officialOrder || c.to === row.date,
      ),
    };
    if ('home' in row)
      updated.rows = draft.rows.map((g) => (g.officialOrder === row.officialOrder ? row : g));
    else updated.slots = draft.slots.map((g) => (g.officialOrder === row.officialOrder ? row : g));
    update(updated);
    setEdit(undefined);
    setModal(undefined);
    agree(false);
    setNotice('已更新第 ' + row.officialOrder + ' 场，请重新检查冲突。');
  }
  if (denied)
    return (
      <main className="st-gate">
        <h1>无法继续管理本届赛事</h1>
        <p role="alert">{error}</p>
        <Link to="/events">返回赛事中心</Link>
      </main>
    );
  return (
    <Frame event={event} others={others} userName={userName} busy={!!busy} alerts={alerts}>
      <div className="st-body">
        <div className="st-title">
          <h1>AI 赛事管家</h1>
          <span>赛程导入</span>
          {available && !publicId && !uncertain && (
            <button disabled={!!busy} onClick={() => setModal('history')}>
              <FileClock size={21} />
              导入记录
            </button>
          )}
        </div>
        <Steps step={step} />
        {busy && (
          <div className="st-info" role="status">
            正在{busy}赛程，请稍候…
          </div>
        )}
        {notice && (
          <div className="st-info" role="status">
            {notice}
          </div>
        )}
        {error && (
          <div className="st-error" role="alert">
            {error}
          </div>
        )}
        {publicId ? (
          <section className="st-panel st-result">
            <CircleCheck size={56} />
            <h2>{desk.scheduleNotice ? '本届已有公开赛程' : '赛程公告已发布'}</h2>
            <p>48 场小组赛和 8 场附加赛已列入公开目录，观众免登录查看。</p>
            <p>球员名单仍需补录和审核，正式记分尚未开放。</p>
            <a
              className="st-main"
              target="_blank"
              rel="noopener noreferrer"
              href={'/watch/' + encodeURIComponent(publicId)}
            >
              查看公开赛程
            </a>
            <Link to={base + '/registration'}>管理报名</Link>
          </section>
        ) : uncertain ? (
          <section className="st-panel st-result">
            <h2>请先刷新赛事状态</h2>
            <p>发布状态或预览可能已变化。重新读取后可查看现有公告，或从本次导入记录重新核对。</p>
            <button className="st-main" onClick={reload}>
              刷新赛事状态
            </button>
          </section>
        ) : !available ? (
          <section className="st-panel st-result">
            <h2>当前赛事不支持导入公告</h2>
            <p>仅支持分组后淘汰赛制，且须在正式排赛前导入。</p>
            <Link to={base + '/scheduling'}>前往赛程管理</Link>
          </section>
        ) : (
          <>
            {(event.status === 'DRAFT' || !desk.courts.length || error) && (
              <div className="st-info st-links">
                核对发布条件<Link to="/courts">比赛场地</Link>
                <Link to={base + '/registration'}>开放报名</Link>
                <Link to={base + '/standings'}>锁定积分规则</Link>
              </div>
            )}
            {draft && preview ? (
              <>
                <Metrics draft={draft} replace={busy ? undefined : () => reset()} />
                <div className="st-pair final">
                  <ScheduleTable draft={draft} preview={preview} onEdit={setEdit} busy={!!busy} />
                  <Findings
                    draft={draft}
                    preview={preview}
                    accepted={accepted}
                    confirm={confirm}
                    edit={setEdit}
                    busy={!!busy}
                  />
                </div>
              </>
            ) : (
              <div className="st-pair">
                <Upload
                  draft={draft}
                  start={event.startDate}
                  busy={!!busy}
                  onFile={parse}
                  onRows={() => setModal('rows')}
                />
                <Recognition
                  desk={desk}
                  draft={draft}
                  update={update}
                  agreed={agreed}
                  agree={agree}
                  busy={!!busy}
                  onDates={() => setModal('dates')}
                />
              </div>
            )}
          </>
        )}
      </div>
      {available && !publicId && !uncertain && (
        <footer className="st-actions">
          {preview ? (
            <>
              <Eye />
              <div>
                公开后可免登录查看<small>列入公开目录，仅发布赛程，暂不开记分</small>
              </div>
              <button
                className="st-link"
                disabled={!!busy}
                onClick={() => {
                  setPreview(undefined);
                  confirm(false);
                  setNotice('');
                }}
              >
                返回修改
              </button>
              <button
                className="st-secondary"
                disabled={!!busy}
                onClick={() => {
                  remember(draft!, true);
                  setNotice('草稿保存在本次会话内，刷新或退出后清除。');
                }}
              >
                存为草稿
              </button>
              <button className="st-main" disabled={!!busy || step !== 4} onClick={publish}>
                {busy ? '正在发布…' : '一键确认发布 ' + games(draft!).length + ' 场'}
              </button>
            </>
          ) : (
            <>
              <ShieldCheck />
              <div>当前仅预览，尚未写入赛事</div>
              {draft && (
                <button className="st-secondary" disabled={!!busy} onClick={() => reset()}>
                  上一步
                </button>
              )}
              <button
                className="st-main"
                disabled={
                  !!busy || !draft || needsDates || event.status === 'DRAFT' || !desk.courts.length
                }
                onClick={inspect}
              >
                确认并检查冲突 <ArrowRight size={22} />
              </button>
            </>
          )}
        </footer>
      )}
      {modal === 'history' && (
        <Dialog title="导入记录" close={() => setModal(undefined)}>
          <p>本次会话内的最近 5 条记录，刷新或退出后清除。载入会替换当前预览，须重新检查。</p>
          {!records.length && <p>本届暂无导入记录</p>}
          {records.map(({ draft: d, at, version, saved }, i) => (
            <div className="st-file" key={i}>
              <div>
                <strong>{d.filename}</strong>
                <span>
                  {new Date(at).toLocaleTimeString('zh-CN')} · {saved ? '草稿' : '原始识别'}
                  {version !== event.version ? ' · 赛事已更新' : ''}
                </span>
              </div>
              <button
                disabled={version !== event.version}
                className="st-secondary"
                onClick={() => reset(d)}
              >
                载入
              </button>
            </div>
          ))}
        </Dialog>
      )}
      {modal === 'dates' && draft && (
        <Dialog title="跨年日期核对" close={() => setModal(undefined)}>
          <p>以下场次仅建议修改年份，原表时间保持不变。</p>
          <table>
            <thead>
              <tr>
                <th>场次</th>
                <th>原表日期</th>
                <th>建议日期</th>
              </tr>
            </thead>
            <tbody>
              {draft.corrections.map((c) => (
                <tr key={c.officialOrder}>
                  <td>{c.officialOrder}</td>
                  <td>{c.from}</td>
                  <td>{c.to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Dialog>
      )}
      {modal === 'rows' && draft && (
        <Dialog title="核对识别结果" close={() => setModal(undefined)}>
          <ScheduleTable draft={draft} onEdit={setEdit} busy={!!busy} />
        </Dialog>
      )}
      {edit && (
        <EditGame
          game={edit}
          courts={desk.courts.map((c) => c.name)}
          close={() => setEdit(undefined)}
          onSave={saveMatch}
        />
      )}
    </Frame>
  );
}
