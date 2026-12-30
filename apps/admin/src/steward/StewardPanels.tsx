import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Bell,
  CalendarDays,
  CalendarClock,
  Check,
  CheckCircle2,
  CircleHelp,
  Clock3,
  FileSpreadsheet,
  Settings2,
  Trophy,
  UserRound,
  Sparkles,
  UsersRound,
  Video,
  LayoutGrid,
  MapPin,
  MonitorPlay,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { EventRecord } from '../domain/types';
import { games, shortDate, template } from './schedule';
import type { Desk, Draft, Match, Preview } from './schedule';
import { Dialog } from './ScheduleTable';

export function Frame({
  event,
  others,
  userName,
  children,
  busy,
  alerts,
}: {
  event: EventRecord;
  others: EventRecord[];
  userName: string;
  children: ReactNode;
  busy: boolean;
  alerts: string[];
}) {
  const [modal, set] = useState<'help' | 'alerts'>();
  const base = '/events/' + encodeURIComponent(event.id);
  const navigate = useNavigate();
  const nav = [
    [LayoutGrid, '赛事概览', base],
    [Sparkles, 'AI 赛事管家', base + '/steward'],
    [UsersRound, '球队管理', base + '/registration'],
    [CalendarDays, '赛程管理', base + '/scheduling'],
    [MonitorPlay, '现场记分', base + '/scoring'],
    [Video, '直播管理', '/live?eventId=' + encodeURIComponent(event.id)],
    [Settings2, '赛事设置', base],
  ] as const;
  return (
    <div className="st-root">
      <aside>
        <Link className="st-logo" to="/">
          <svg width="42" viewBox="0 0 44 44" fill="#f5601c" aria-hidden="true">
            <circle cx="22" cy="22" r="21" />
            <g stroke="white" strokeWidth="2" fill="none" transform="rotate(-20 22 22)">
              <path d="M1 22h42M9 6Q34 16 34 39M21 2Q9 14 8 37M1 17Q20 15 33 4M3 29Q22 24 31 41" />
            </g>
          </svg>
          小城市篮球
        </Link>
        <nav aria-label="赛事工作导航">
          {nav.map(([Icon, name, path]) => (
            <Link key={name} to={path} aria-current={name === 'AI 赛事管家' ? 'page' : undefined}>
              <Icon size={23} />
              {name}
            </Link>
          ))}
        </nav>
        <div className="st-who">
          <UserRound size={36} />
          <div>
            <strong>{userName}</strong>
            <p>主办方</p>
          </div>
        </div>
      </aside>
      <main>
        <header className="st-head">
          <Trophy size={24} color="#f59800" />
          <select
            aria-label="切换赛事"
            value={event.id}
            disabled={busy}
            onChange={(e) => navigate('/events/' + encodeURIComponent(e.target.value) + '/steward')}
          >
            <option value={event.id}>{event.name}</option>
            {others
              .filter(
                (e) =>
                  e.id !== event.id &&
                  e.format === 'GROUP_KNOCKOUT' &&
                  e.permissions?.canManageEvent,
              )
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
          <button onClick={() => set('help')}>
            <CircleHelp size={20} />
            帮助
          </button>
          <button
            aria-label="查看待办"
            className={alerts.length ? 'st-dot' : ''}
            onClick={() => set('alerts')}
          >
            <Bell size={20} />
          </button>
        </header>
        {children}
      </main>
      {modal === 'help' && (
        <Dialog title="如何发布赛程" close={() => set(undefined)}>
          <p>
            适用于 32 队、8 组的分组后淘汰赛事。请先设置场地和报名规则、开放报名、锁定积分规则。已有
            32 队时也可在报名结束、名单冻结前公告。
          </p>
          <p>
            上传包含 48 场小组赛及 8 场附加赛的第一张可见工作表。附加赛按名次填写，例如 A2 对
            C3。使用示例模板时请替换全部示例数据。
          </p>
          <p>
            识别只生成预览。核对时间、对阵、球队和场地后，一次发布并列入公开赛事目录。球员资料仍需补录审核，冻结名单后再走正式排赛流程。
          </p>
          <div className="st-links">
            <Link to="/courts">管理场地</Link>
            <Link to={base + '/registration'}>报名规则</Link>
            <Link to={base + '/standings'}>积分排名</Link>
          </div>
        </Dialog>
      )}
      {modal === 'alerts' && (
        <Dialog title="本届待办" close={() => set(undefined)}>
          {alerts.length ? alerts.map((s, i) => <p key={i}>{s}</p>) : <p>没有待处理的检查项</p>}
        </Dialog>
      )}
    </div>
  );
}
export function Steps({ step }: { step: number }) {
  return (
    <ol className="st-steps" aria-label="发布进度">
      {['上传赛程表', 'AI 自动识别', '冲突检查', '确认发布'].map((label, i) => (
        <li
          key={label}
          aria-current={i + 1 === step ? 'step' : undefined}
          className={i + 1 < step ? 'done' : ''}
        >
          <span>{i + 1 < step ? <Check size={18} strokeWidth={3} /> : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}
function Excel({ large = false }: { large?: boolean }) {
  return (
    <span className={large ? 'st-excel big' : 'st-excel'} aria-hidden="true">
      <FileSpreadsheet size={large ? 76 : 38} strokeWidth={1.7} />
      {large && <ArrowUp size={30} strokeWidth={3} />}
    </span>
  );
}
export function Metrics({ draft, replace }: { draft: Draft; replace?: () => void }) {
  const teams = new Set(draft.rows.flatMap((r) => [r.home, r.away]));
  return (
    <div className="st-metrics">
      {replace && (
        <div className="st-source">
          <Excel />
          <div>
            <strong>{draft.filename}</strong>
            <span>
              {draft.method === 'AI' ? 'AI 辅助识别' : '规则识别'} ·{' '}
              <button onClick={replace}>重新上传</button>
            </span>
          </div>
        </div>
      )}
      {[
        [teams.size, '支球队'],
        [new Set(draft.rows.map((r) => r.group)).size, '个小组'],
        [draft.rows.length, '场小组赛'],
        [draft.slots.length, '场附加赛'],
      ].map(([n, text]) => (
        <div key={text}>
          <strong>{n}</strong>
          {text}
        </div>
      ))}
    </div>
  );
}
export function Upload({
  draft,
  start,
  busy,
  onFile,
  onRows,
}: {
  draft?: Draft;
  start: string;
  busy: boolean;
  onFile: (file: File) => void;
  onRows: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [hover, setHover] = useState(false);
  return (
    <section className="st-panel st-upload">
      <h2>上传赛程表</h2>
      <input
        hidden
        type="file"
        aria-label="选择赛程表"
        accept=".xlsx,.csv"
        ref={picker}
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <div
        className={'st-drop' + (hover ? ' hover' : '')}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setHover(true);
        }}
        onDragLeave={() => setHover(false)}
        onDrop={(e) => {
          e.preventDefault();
          setHover(false);
          const file = e.dataTransfer.files[0];
          if (file && !busy) onFile(file);
        }}
      >
        <button disabled={busy} onClick={() => picker.current?.click()}>
          <Excel large />
          <strong>
            拖入赛程表，或 <span>点击选择文件</span>
          </strong>
        </button>
        <p>支持 .xlsx、.csv 文件，最大 512 KB</p>
        <a className="st-link" download="赛程模板（请替换示例数据）.csv" href={template(start)}>
          下载模板
        </a>
      </div>
      {draft ? (
        <>
          <div className="st-file">
            <Excel />
            <div>
              <strong>{draft.filename}</strong>
              <span>
                <Check size={16} /> 已上传
              </span>
            </div>
            <button
              className="st-secondary"
              disabled={busy}
              onClick={() => picker.current?.click()}
            >
              替换
            </button>
          </div>
          <div className="st-sheet">
            <span>读取工作表</span>
            <strong>{draft.sheetName || '首个工作表'}</strong>
          </div>
          <div className="st-sheet">
            <button className="st-link" disabled={busy} onClick={onRows}>
              核对原表与编辑
            </button>
            <span>
              已识别 <b>{games(draft).length}</b> 场
            </span>
          </div>
        </>
      ) : (
        <p>读取第一张可见工作表，自动区分小组赛和附加赛。</p>
      )}
    </section>
  );
}
export function Recognition({
  desk,
  draft,
  update,
  agreed,
  agree,
  onDates,
  busy,
}: {
  desk: Desk;
  draft?: Draft;
  update: (d: Draft) => void;
  agreed: boolean;
  agree: (v: boolean) => void;
  onDates: () => void;
  busy: boolean;
}) {
  const correction = draft?.corrections[0];
  const row = draft && games(draft).find((r) => r.officialOrder === correction?.officialOrder);
  const courts = draft && new Set(games(draft).map((r) => r.court));
  return (
    <section className="st-panel st-read">
      <header>
        <h2>
          <Sparkles size={24} /> AI 识别结果
        </h2>
        {draft && (
          <span className="st-good">
            <CheckCircle2 size={17} />
            {draft.method === 'AI' ? 'AI 辅助识别' : '规则识别'}完成
          </span>
        )}
      </header>
      {!draft ? (
        <div className="st-guide">
          <h3>{busy ? '正在识别赛程…' : '上传后自动完成'}</h3>
          <p>
            <UsersRound /> 提取球队、组别和对阵
          </p>
          <p>
            <CalendarDays /> 核对跨年日期和开赛时间
          </p>
          <p>
            <Clock3 /> 检查重复场次和场地冲突
          </p>
          <small>适用于 32 支球队、48 场小组赛和 8 场附加赛。无法使用 AI 时按表头规则识别。</small>
        </div>
      ) : (
        <>
          <Metrics draft={draft} />
          <div className="st-bound">
            <CalendarDays size={20} />
            赛事日期
            <strong>
              {desk.event.startDate.replaceAll('-', '.')} –{' '}
              {desk.event.endDate.replaceAll('-', '.')}
            </strong>
          </div>
          <label className="st-bound">
            <MapPin size={20} />
            比赛场地
            <select
              aria-label="统一比赛场地"
              value={courts?.size === 1 ? draft.rows[0].court : ''}
              disabled={busy}
              onChange={(e) => {
                const court = e.target.value;
                if (court)
                  update({
                    ...draft,
                    rows: draft.rows.map((r) => ({ ...r, court })),
                    slots: draft.slots.map((r) => ({ ...r, court })),
                  });
              }}
            >
              <option value="">
                {courts && courts.size > 1 ? '多个场地 · 选择后统一替换' : '请选择场地'}
              </option>
              {desk.courts.map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="st-bound">
            <MapPin size={20} />
            公开地区
            <input
              aria-label="公开地区"
              maxLength={20}
              placeholder="填写所在城市，便于地区筛选"
              disabled={busy}
              value={draft.city}
              onChange={(e) => update({ ...draft, city: e.target.value })}
            />
          </label>
          {correction ? (
            <section className="st-amber">
              <header>
                <h3>
                  <CalendarClock /> 跨年日期待核对
                </h3>
                <b>{draft.corrections.length} 场</b>
              </header>
              <p>原表部分日期不在赛事期间，建议按赛事年份调整。</p>
              <div className="st-compare">
                <strong>第 {correction.officialOrder} 场</strong>{' '}
                <span>
                  {correction.from} {row?.time}
                </span>{' '}
                →{' '}
                <strong>
                  {correction.to} {row?.time}
                </strong>
              </div>
              <div className="st-split">
                <span>仅调整年份，保留开赛时间</span>
                <button className="st-link" onClick={onDates}>
                  查看全部 ›
                </button>
              </div>
              <label className="st-check">
                <input
                  type="checkbox"
                  checked={agreed}
                  disabled={busy}
                  onChange={(e) => agree(e.target.checked)}
                />
                同意以上调整
              </label>
            </section>
          ) : (
            <p className="st-good">
              <CheckCircle2 size={20} /> 日期无需跨年调整，请继续检查冲突。
            </p>
          )}
        </>
      )}
    </section>
  );
}
export function Findings({
  draft,
  preview,
  accepted,
  confirm,
  edit,
  busy,
}: {
  draft: Draft;
  preview: Preview;
  accepted: boolean;
  confirm: (v: boolean) => void;
  edit: (m: Match) => void;
  busy: boolean;
}) {
  const risk = preview.shortGapWarnings.filter((w) => w.requiresConfirmation);
  const changes = preview.shortGapWarnings.filter((w) => !w.requiresConfirmation);
  const gamesByOrder = new Map(games(draft).map((g) => [g.officialOrder, g]));
  return (
    <section className="st-panel st-findings">
      <header>
        <h2>冲突检查</h2>
        <strong className={preview.conflicts.length ? 'st-bad' : 'st-good'}>
          {preview.conflicts.length} 项冲突
        </strong>
      </header>
      {preview.conflicts.length ? (
        preview.conflicts.map((c, i) => (
          <p role="alert" className="st-bad" key={i}>
            {c.message}
          </p>
        ))
      ) : (
        <>
          <p>
            <CheckCircle2 />
            分组及对阵完整
          </p>
          <p>
            <CheckCircle2 />
            无重复场次
          </p>
        </>
      )}
      {!!risk.length && (
        <div className="st-amber">
          <h3>
            <Clock3 />
            {risk.length} 处短间隔
          </h3>
          {risk.map((w, i) => {
            const a = gamesByOrder.get(w.officialOrder),
              b = gamesByOrder.get(w.nextOfficialOrder);
            return a && b ? (
              <div key={i} className="st-risk">
                <p>
                  {shortDate(a.date)}　·　第 {a.officialOrder}、{b.officialOrder} 场
                </p>
                <strong>
                  {a.time}　→　{b.time}　间隔 {w.gapMinutes} 分钟
                </strong>
                <div className="st-split">
                  前场超时，后场顺延
                  <button disabled={busy} className="st-link" onClick={() => edit(b)}>
                    调整时间
                  </button>
                </div>
              </div>
            ) : (
              <p key={i}>{w.message}</p>
            );
          })}
          <label className="st-check">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => confirm(e.target.checked)}
              disabled={busy}
            />
            保留原定时间
          </label>
        </div>
      )}
      {!!changes.length && (
        <details>
          <summary>其他场次占场提示（{changes.length}）</summary>
          {changes.map((w, i) => (
            <p key={i}>{w.message}</p>
          ))}
        </details>
      )}
      <p>
        发布时新增 {preview.newTeamCount} 队，复用 {preview.reusedTeamCount} 队
      </p>
    </section>
  );
}
