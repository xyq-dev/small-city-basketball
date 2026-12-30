import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Clock3, MapPin, PencilLine, X } from 'lucide-react';
import type { Draft, Match, Preview } from './schedule';
import { games, shortDate, sides } from './schedule';

export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = ref.current!;
    if (modal.showModal) modal.showModal();
    else modal.open = true;
    return () => modal.close?.();
  }, []);
  return (
    <dialog ref={ref} className="st-dialog" aria-label={title} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
const groupLetters = [...'ABCDEFGH'];
function groupOptions() {
  return groupLetters.map((x) => (
    <option value={x} key={x}>
      {x}组
    </option>
  ));
}

export function EditGame({
  game,
  courts,
  close,
  onSave,
}: {
  game: Match;
  courts: string[];
  close: () => void;
  onSave: (m: Match) => void;
}) {
  const [row, set] = useState(game);
  return (
    <Dialog title={'编辑第 ' + row.officialOrder + ' 场'} close={close}>
      <form
        className="st-edit"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(row);
        }}
      >
        {'home' in row ? (
          <>
            <label>
              主队
              <input
                required
                maxLength={80}
                value={row.home}
                onChange={(e) => set({ ...row, home: e.target.value })}
              />
            </label>
            <label>
              客队
              <input
                required
                maxLength={80}
                value={row.away}
                onChange={(e) => set({ ...row, away: e.target.value })}
              />
            </label>
            <label className="st-wide">
              小组
              <select value={row.group} onChange={(e) => set({ ...row, group: e.target.value })}>
                {groupOptions()}
              </select>
            </label>
          </>
        ) : (
          <>
            {(['home', 'away'] as const).map((side) => {
              const key = `${side}GroupKey` as const,
                rank = `${side}GroupRank` as const;
              return (
                <label key={key}>
                  {side === 'home' ? '主队' : '客队'}名次来源
                  <select
                    value={row[key] + row[rank]}
                    onChange={(e) =>
                      set({ ...row, [key]: e.target.value[0], [rank]: Number(e.target.value[1]) })
                    }
                  >
                    {groupLetters.flatMap((g) =>
                      [2, 3].map((n) => (
                        <option key={g + n} value={g + n}>
                          {g}组第{n}名
                        </option>
                      )),
                    )}
                  </select>
                </label>
              );
            })}
          </>
        )}
        <label>
          日期
          <input
            type="date"
            required
            value={row.date}
            onChange={(e) => set({ ...row, date: e.target.value })}
          />
        </label>
        <label>
          时间
          <input
            type="time"
            required
            value={row.time}
            onChange={(e) => set({ ...row, time: e.target.value })}
          />
        </label>
        <label className="st-wide">
          场地
          <select
            required
            value={row.court}
            onChange={(e) => set({ ...row, court: e.target.value })}
          >
            <option value="">请选择有效场地</option>
            {courts.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <p className="st-wide">仅调整这一场，修改后须重新检查冲突。</p>
        <button type="button" className="st-secondary" onClick={close}>
          取消
        </button>
        <button className="st-main">保存修改</button>
      </form>
    </Dialog>
  );
}

export function ScheduleTable({
  draft,
  preview,
  onEdit,
  busy,
}: {
  draft: Draft;
  preview?: Preview;
  onEdit?: (row: Match) => void;
  busy: boolean;
}) {
  const matches = games(draft);
  const [stage, setStage] = useState('全部');
  const [group, setGroup] = useState('');
  const [team, setTeam] = useState('');
  const risk = preview?.shortGapWarnings.filter((w) => w.requiresConfirmation) ?? [];
  const [start, setStart] = useState(() => Math.max(0, (risk[0]?.officialOrder ?? 1) - 3));
  const groupRows = draft.rows.filter((r) => !group || r.group === group);
  const members = [...new Set(groupRows.flatMap(sides))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN'),
  );
  const filtered = matches.filter((m) => {
    if ('home' in m)
      return (
        stage !== '附加赛' && (!group || m.group === group) && (!team || sides(m).includes(team))
      );
    return (
      stage !== '小组赛' && !team && (!group || [m.homeGroupKey, m.awayGroupKey].includes(group))
    );
  });
  const courts = new Set(filtered.map((m) => m.court));
  const count = 5;
  return (
    <section className="st-panel st-preview">
      <header>
        <h2>
          赛程预览 <span>{filtered.length} 场</span>
        </h2>
        <select
          aria-label="筛选小组"
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setTeam('');
            setStart(0);
          }}
        >
          <option value="">全部小组</option>
          {groupOptions()}
        </select>
        <select
          aria-label="筛选球队"
          value={team}
          disabled={stage === '附加赛'}
          onChange={(e) => {
            setTeam(e.target.value);
            setStart(0);
          }}
        >
          <option value="">全部球队</option>
          {members.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </header>
      <div className="st-tabs">
        {['全部', '小组赛', '附加赛'].map((name, i) => (
          <button
            key={name}
            aria-pressed={name === stage}
            onClick={() => {
              setStage(name);
              setStart(0);
              if (name === '附加赛') setTeam('');
            }}
          >
            {name} {[matches.length, draft.rows.length, draft.slots.length][i]}
          </button>
        ))}
      </div>
      <div className="st-scroll">
        <table>
          <thead>
            <tr>
              <th>场次</th>
              <th>日期</th>
              <th>时间</th>
              <th>组别</th>
              <th>对阵</th>
              {onEdit && <th aria-label="操作" />}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(start, start + count).map((m) => {
              const warn = risk.some(
                (r) =>
                  r.officialOrder === m.officialOrder || r.nextOfficialOrder === m.officialOrder,
              );
              const [h, a] = sides(m);
              return (
                <tr key={m.officialOrder} className={warn ? 'st-highlight' : ''}>
                  <td>
                    {warn && <Clock3 size={15} />}
                    {m.officialOrder}
                  </td>
                  <td title={m.date}>{shortDate(m.date)}</td>
                  <td>{m.time}</td>
                  <td>{'group' in m ? m.group + '组' : m.slotCode}</td>
                  <td>
                    {h} <span>vs</span> {a}
                    {courts.size > 1 && <small>{m.court || '未指定场地'}</small>}
                  </td>
                  {onEdit && (
                    <td>
                      <button
                        aria-label={'编辑第' + m.officialOrder + '场'}
                        disabled={busy}
                        onClick={() => onEdit(m)}
                      >
                        <PencilLine size={18} />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!filtered.length && <p>没有符合筛选条件的场次</p>}
      <footer>
        <MapPin size={18} />
        <span>
          {courts.size > 1 ? courts.size + ' 个场地' : filtered[0]?.court || '场地待确认'}
        </span>
        {filtered.length > 0 && (
          <small>
            {start + 1}–{Math.min(start + count, filtered.length)} / {filtered.length}
          </small>
        )}
        <button
          aria-label="上一页"
          disabled={start === 0}
          onClick={() => setStart(Math.max(0, start - count))}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          aria-label="下一页"
          disabled={start + count >= filtered.length}
          onClick={() => setStart(start + count)}
        >
          <ChevronRight size={18} />
        </button>
      </footer>
    </section>
  );
}
