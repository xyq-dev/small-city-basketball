import { printTournamentPreview } from '../lib/tournament-print';
import { scopedPosterStorageKey, usePosterStudio } from '../context';
import { Link, useSearchParams } from 'react-router-dom';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardCopy,
  ChevronDown,
  Download,
  Flag,
  GripVertical,
  List,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  Shuffle,
  Trophy,
  Undo2,
  Upload,
  Users,
} from 'lucide-react';
import {
  generateTournament,
  getStandings,
  resolveMatch,
  scheduleCsv,
  scheduleText,
  setRanking,
  setScore,
  validateConfig,
} from '../lib/tournament';
import type { Match, Standing, Tournament, TournamentConfig } from '../lib/tournament';
import {
  chinaToday,
  defaultDraft,
  parseTeamNames,
  parseWorkspace,
  serializeWorkspace,
  tournamentStorageKey as tournamentStorageBaseKey,
} from '../lib/tournament-workspace';
import type { TournamentDraft } from '../lib/tournament-workspace';
import {
  randomizeMatchTimes,
  rescheduleMatch,
  standardizeSecondMatchTimes,
} from '../lib/tournament-schedule';
import { arrangeAlternateDays } from '../lib/tournament-cadence';
import { buildSchedulePosterPrompt } from '../lib/tournament-prompt';
import type { DragEvent } from 'react';
import type { DrawRound } from '../lib/tournament-draw';
import DrawWorkspace from './draw-workspace';
import GroupEditor from './group-editor';

const formats = [
  { id: 'groups', name: '分组循环＋淘汰', note: '每队有多场机会，8队首选' },
  { id: 'round-robin', name: '单循环积分赛', note: '所有球队各交手一次' },
  { id: 'knockout', name: '单败淘汰赛', note: '胜者晋级，赛程更紧凑' },
] as const;
const formatName = (format: string) => formats.find((f) => f.id === format)?.name ?? format;
function createSchedule(config: TournamentConfig) {
  return randomizeMatchTimes(
    arrangeAlternateDays(generateTournament(config), Math.random() < 0.5 ? 'A' : 'B'),
  );
}
function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日 周${'日一二三四五六'[d.getUTCDay()]}`;
}
function download(contents: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function fileName(name: string) {
  return name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || '篮球赛事';
}
function champion(t: Tournament) {
  if (t.config.format === 'round-robin') {
    const table = getStandings(t);
    return table.complete && (!table.tied || t.rankingOverrides.all)
      ? table.rows[0]?.team.name
      : null;
  }
  const final = t.matches.find((m) => m.stage === '决赛');
  if (!final || !t.scores[final.id]) return null;
  const pair = resolveMatch(t, final),
    score = t.scores[final.id];
  return (score.home > score.away ? pair.home : pair.away)?.name;
}

function RankingTable({
  tournament,
  group,
  onRanking,
}: {
  tournament: Tournament;
  group?: string;
  onRanking: (group: string, ids: string[]) => void;
}) {
  const table = getStandings(tournament, group);
  const key = group ?? 'all';
  const [order, setOrder] = useState<string[]>([]);
  const rows =
    order.length === table.rows.length
      ? order.map((id) => table.rows.find((row) => row.team.id === id)!).filter(Boolean)
      : table.rows;
  const needsConfirmation = table.complete && table.tied && !tournament.rankingOverrides[key];
  const equal = (a: Standing, b: Standing) =>
    a.points === b.points && a.diff === b.diff && a.pointsFor === b.pointsFor;
  function move(index: number, offset: number) {
    const next = rows.map((row) => row.team.id);
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setOrder(next);
  }
  return (
    <section className="scbp-tw-table-card">
      <div className="scbp-tw-table-heading">
        <h3>{group ? `${group}组积分榜` : '联赛积分榜'}</h3>
        <span>{table.complete ? (needsConfirmation ? '同分待确认' : '已完成') : '进行中'}</span>
      </div>
      <div className="scbp-tw-table-scroll">
        <table>
          <thead>
            <tr>
              <th>名次 / 球队</th>
              <th>场次</th>
              <th>胜</th>
              <th>负</th>
              <th>得分</th>
              <th>失分</th>
              <th>净胜</th>
              <th>积分</th>
              {needsConfirmation && <th>同分排序</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.team.id} className={group && index < 2 ? 'scbp-tw-qualify' : ''}>
                <td>
                  <b className="scbp-tw-rank">{index + 1}</b>
                  <strong>{row.team.name}</strong>
                </td>
                <td>{row.played}</td>
                <td>{row.won}</td>
                <td>{row.lost}</td>
                <td>{row.pointsFor}</td>
                <td>{row.pointsAgainst}</td>
                <td>
                  {row.diff > 0 ? '+' : ''}
                  {row.diff}
                </td>
                <td>
                  <b>{row.points}</b>
                </td>
                {needsConfirmation && (
                  <td className="scbp-tw-rank-actions">
                    <button
                      aria-label={`${row.team.name}排名上移`}
                      disabled={index === 0 || !equal(row, rows[index - 1])}
                      onClick={() => move(index, -1)}
                    >
                      ↑
                    </button>
                    <button
                      aria-label={`${row.team.name}排名下移`}
                      disabled={index === rows.length - 1 || !equal(row, rows[index + 1])}
                      onClick={() => move(index, 1)}
                    >
                      ↓
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {needsConfirmation && (
        <div className="scbp-tw-tie-note">
          <p>
            积分、净胜分和总得分均相同。请按赛前约定或抽签确定并列球队顺序，再确认排名；确认前不会自动分配晋级名额。
          </p>
          <button
            className="scbp-tw-button scbp-tw-primary"
            onClick={() =>
              onRanking(
                key,
                rows.map((r) => r.team.id),
              )
            }
          >
            <Check size={16} />
            确认同分排名
          </button>
        </div>
      )}
      {!!tournament.rankingOverrides[key] && (
        <p className="scbp-tw-table-note">同分排序已由主办方确认；修改本组比分后需重新确认。</p>
      )}
      {group && (
        <p className="scbp-tw-table-note">
          前两名晋级 · 赛中排名仅供参考，全部小组赛结束且名次确定后，自动进入半决赛。
        </p>
      )}
    </section>
  );
}

export default function TournamentPage() {
  const { scopeKey } = usePosterStudio();
  const tournamentStorageKey = scopedPosterStorageKey(tournamentStorageBaseKey, scopeKey);
  const [draft, setDraft] = useState<TournamentDraft>(() => defaultDraft(''));
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [ready, setReady] = useState(false);
  const [writable, setWritable] = useState(true);
  const [saveStatus, setSaveStatus] = useState('正在读取本机赛事…');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState('schedule');
  const [section, setSection] = useState<'setup' | 'teams' | 'schedule' | 'rankings'>('setup');
  const [stageFilter, setStageFilter] = useState('全部');
  const [editing, setEditing] = useState<{ id: string; home: string; away: string } | null>(null);
  const [copyFallback, setCopyFallback] = useState('');
  const [moveEditor, setMoveEditor] = useState<{ id: string; date: string; time: string } | null>(
    null,
  );
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [targetTime, setTargetTime] = useState('');
  const [moveHistory, setMoveHistory] = useState<{ before: Tournament; after: Tournament } | null>(
    null,
  );
  const [moveErrorId, setMoveErrorId] = useState<string | null>(null);
  const [promptCopy, setPromptCopy] = useState<'idle' | 'copying' | 'success' | 'manual'>('idle');
  const [searchParams, setSearchParams] = useSearchParams();
  const [workspaceView, setWorkspaceView] = useState<'schedule' | 'draw'>(
    searchParams.get('view') === 'draw' ? 'draw' : 'schedule',
  );
  useEffect(() => {
    setWorkspaceView(searchParams.get('view') === 'draw' ? 'draw' : 'schedule');
  }, [searchParams]);
  const importRef = useRef<HTMLInputElement>(null);
  const rawRef = useRef<string | null>(null);
  const draggingRef = useRef<string | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const printRef = useRef<HTMLElement>(null);
  const pendingDropRef = useRef<(() => void) | null>(null);
  const latestTournamentRef = useRef(tournament);
  const promptCopyAttempt = useRef(0);
  latestTournamentRef.current = tournament;

  useEffect(
    () => () => {
      pendingDropRef.current = null;
    },
    [],
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(tournamentStorageKey);
      rawRef.current = raw;
      if (raw) {
        const restored = parseWorkspace(raw, true);
        setDraft(restored.draft);
        setTournament(restored.tournament);
        if (restored.tournament) setSection('schedule');
        if (restored.timingError) setError(restored.timingError);
        setNotice(
          restored.timingUpdated
            ? '已恢复上次赛事；默认第二场已调整为20:15，比赛日期和已完赛时间保持不变。'
            : '已恢复上次赛事和比分。',
        );
      } else {
        const example = defaultDraft(chinaToday());
        setDraft(example);
        setTournament(createSchedule(example.config));
        setNotice('已载入8队示例。替换队名、调整分组后，点击「生成完整赛程」。');
      }
    } catch {
      setDraft(defaultDraft(chinaToday()));
      setWritable(false);
      setSaveStatus('原赛事未能读取，已保留原记录；新操作暂不自动保存，请先导出备份。');
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || !writable) return;
    try {
      localStorage.setItem(tournamentStorageKey, serializeWorkspace(draft, tournament));
      setSaveStatus('已自动保存在当前浏览器');
    } catch {
      setSaveStatus('本机保存失败，请下载赛事备份，避免关闭后丢失。');
    }
  }, [ready, writable, draft, tournament]);

  const names = parseTeamNames(draft.teamText);
  const config = {
    ...draft.config,
    teamNames: names,
    groupA: draft.config.groupA.filter((n) => names.includes(n)),
  };
  const dirty = !!tournament && JSON.stringify(config) !== JSON.stringify(tournament.config);
  const days = tournament ? [...new Set(tournament.matches.map((m) => m.date))] : [];
  const completed = tournament ? Object.keys(tournament.scores).length : 0;
  const winner = tournament ? champion(tournament) : null;
  const stages = tournament ? [...new Set(tournament.matches.map((m) => m.stage))] : [];
  const visibleMatches =
    tournament?.matches.filter((m) => stageFilter === '全部' || m.stage === stageFilter) ?? [];
  const visibleDates = [...new Set(visibleMatches.map((m) => m.date))];
  const groupNames = tournament?.config.format === 'groups' ? ['A', 'B'] : [undefined];
  const moveChanges =
    moveHistory && tournament && moveHistory.after === tournament
      ? tournament.matches.flatMap((match) => {
          const old = moveHistory.before.matches.find((m) => m.id === match.id)!;
          return old.date !== match.date || old.time !== match.time ? [{ old, next: match }] : [];
        })
      : [];
  const schedulePrompt = tournament ? buildSchedulePosterPrompt(tournament) : '';
  useEffect(() => {
    promptCopyAttempt.current++;
    setPromptCopy('idle');
  }, [schedulePrompt]);
  const dropDate = targetDate || tournament?.config.startDate || '';
  const dropTime = targetTime || tournament?.config.startTime || '19:30';

  function clearDrag() {
    setDragging(null);
    draggingRef.current = null;
    setDropTarget('');
  }
  function resetMoveUI() {
    pendingDropRef.current = null;
    clearDrag();
    setMoveEditor(null);
    setMoveErrorId(null);
    setMoveHistory(null);
    setTargetDate('');
    setTargetTime('');
  }
  function moveMatch(matchId: string, date: string, time: string) {
    pendingDropRef.current = null;
    if (!tournament) return;
    try {
      const next = rescheduleMatch(tournament, matchId, date, time);
      if (next === tournament) {
        setNotice('日期和时间未改变，无需重排。');
        setMoveEditor(null);
        setMoveErrorId(null);
        setError('');
        return;
      }
      const changed = next.matches.filter((match) => {
        const old = tournament.matches.find((m) => m.id === match.id)!;
        return old.date !== match.date || old.time !== match.time;
      }).length;
      setMoveHistory({ before: tournament, after: next });
      setTournament(next);
      setMoveEditor(null);
      setEditing(null);
      setMoveErrorId(null);
      setError('');
      setCopyFallback('');
      const timeOnly = tournament.matches.find((match) => match.id === matchId)!.date === date;
      setNotice(
        timeOnly
          ? `${matchId} 开赛时间已保存为 ${time}，比赛日期保持 ${date}；提示词和导出已同步更新。`
          : `${matchId} 已调整到 ${date} ${time}，另有 ${changed - 1} 场比赛自动调整；提示词和导出已同步更新。`,
      );
    } catch (e) {
      setMoveErrorId(matchId);
      setError((e as Error).message);
    }
  }
  function allowDrop(event: DragEvent, date: string, time: string) {
    if (!draggingRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    setDropTarget(`${date}|${time}`);
  }
  function dropMatch(event: DragEvent, date: string, time: string) {
    const id = draggingRef.current;
    if (!id || event.dataTransfer.getData('application/x-yuwang-match') !== id) return;
    event.preventDefault();
    event.stopPropagation();
    clearDrag();
    // Keep the source card mounted until the browser has dispatched dragend.
    // Moving it between date sections during drop interrupts native drag cleanup.
    const commitDrop = () => {
      if (pendingDropRef.current !== commitDrop) return;
      pendingDropRef.current = null;
      if (latestTournamentRef.current === tournament) moveMatch(id, date, time);
    };
    pendingDropRef.current = commitDrop;
    window.setTimeout(commitDrop, 0);
  }
  function timeSlots(date: string) {
    if (!tournament) return [];
    const [hours, minutes] = tournament.config.startTime.split(':').map(Number);
    const slots = Array.from({ length: tournament.config.slotsPerDay }, (_, index) => {
      const value =
        hours * 60 +
        minutes +
        index * (tournament.config.matchMinutes + tournament.config.gapMinutes);
      return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
    });
    return [
      ...new Set([
        ...slots,
        ...tournament.matches.filter((m) => m.date === date).map((m) => m.time),
      ]),
    ].sort();
  }
  function unifySecondTimes() {
    if (!tournament) return;
    try {
      const next = standardizeSecondMatchTimes(tournament);
      if (next !== tournament) {
        setMoveHistory({ before: tournament, after: next });
        setTournament(next);
      }
      setError('');
      setCopyFallback('');
      setNotice(
        '每天未赛第二场已统一为20:15，比赛日期、对阵和比分保留；导出及设计图提示词已同步更新。',
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function shuffleTimes() {
    if (!tournament) return;
    try {
      const firstGroup =
        tournament.config.format === 'groups' && !Object.keys(tournament.scores).length
          ? Math.random() < 0.5
            ? 'A'
            : 'B'
          : undefined;
      const next = randomizeMatchTimes(arrangeAlternateDays(tournament, firstGroup));
      pendingDropRef.current = null;
      clearDrag();
      setMoveEditor(null);
      setEditing(null);
      setMoveErrorId(null);
      if (next !== tournament) {
        setMoveHistory({ before: tournament, after: next });
        setTournament(next);
      }
      setError('');
      setCopyFallback('');
      setNotice(
        next === tournament
          ? '赛程已符合隔日安排，本次场次未改变；对阵和比分保留。'
          : '随机分配与隔日安排已一起完成：先按隔日优先排日期，再随机同日第一、第二场；对阵、比分及已完赛时间保留，导出和提示词已同步更新。',
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function applyAlternateDays() {
    if (!tournament) return;
    try {
      const next = randomizeMatchTimes(arrangeAlternateDays(tournament));
      pendingDropRef.current = null;
      clearDrag();
      setMoveEditor(null);
      setEditing(null);
      setMoveErrorId(null);
      if (next !== tournament) {
        setMoveHistory({ before: tournament, after: next });
        setTournament(next);
      }
      setError('');
      setCopyFallback('');
      setNotice(
        '未赛场次已优先按隔日安排，并随机轮换第一、第二场；对阵、比分和已完赛时间保留，导出及提示词已同步更新。',
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function selectPrompt() {
    const field = promptRef.current;
    if (!field) return false;
    field.focus({ preventScroll: true });
    field.select();
    field.setSelectionRange(0, field.value.length);
    return true;
  }
  async function copyPrompt() {
    const attempt = ++promptCopyAttempt.current;
    setPromptCopy('copying');
    let timer: number | undefined;
    try {
      // Try synchronous copying while the click still has user activation.
      let copied = false;
      try {
        copied =
          selectPrompt() &&
          typeof document.execCommand === 'function' &&
          document.execCommand('copy');
      } catch {
        /* Fall back to the Clipboard API. */
      }
      if (!copied) {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await Promise.race([
          navigator.clipboard.writeText(schedulePrompt),
          new Promise<never>((_, reject) => {
            timer = window.setTimeout(() => reject(new Error('Clipboard timeout')), 2000);
          }),
        ]);
      }
      if (promptCopyAttempt.current !== attempt) return;
      setPromptCopy('success');
      setNotice('设计图提示词已复制，包含当前调整后的完整赛程。');
    } catch {
      if (promptCopyAttempt.current !== attempt) return;
      selectPrompt();
      setPromptCopy('manual');
    } finally {
      if (timer !== undefined) window.clearTimeout(timer);
    }
  }

  function update<K extends keyof TournamentConfig>(key: K, value: TournamentConfig[K]) {
    setDraft((d) => ({ ...d, config: { ...d.config, [key]: value } }));
  }
  function changeTeams(text: string) {
    const next = parseTeamNames(text);
    const old = parseTeamNames(draft.teamText);
    setDraft((d) => ({
      teamText: text,
      config: {
        ...d.config,
        teamNames: next,
        groupA: next.filter((n, i) =>
          old.includes(n) ? d.config.groupA.includes(n) : i % 2 === 0,
        ),
      },
    }));
  }
  function regroup(random: boolean) {
    const list = [...names];
    if (random)
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    update(
      'groupA',
      list.filter((_, i) => i % 2 === 0),
    );
  }
  function applyDrawGroups(round: DrawRound) {
    if (round.config.mode !== 'groups' || round.revealed !== round.entries.length)
      throw new Error('请先揭晓全部小组抽签结果。');
    const nextConfig: TournamentConfig = {
      ...config,
      name: round.config.eventName,
      format: 'groups',
      teamNames: [...round.config.teams],
      groupA: round.entries.filter((entry) => entry.group === 'A').map((entry) => entry.team),
    };
    const next = createSchedule(nextConfig);
    if (
      tournament &&
      Object.keys(tournament.scores).length &&
      !window.confirm('用抽签分组重新生成赛程将清除当前比分。请先下载赛事备份，确定继续？')
    )
      return;
    setDraft({ config: next.config, teamText: next.config.teamNames.join('\n') });
    setTournament(next);
    resetMoveUI();
    setTab('schedule');
    setSection('schedule');
    setStageFilter('全部');
    setEditing(null);
    setCopyFallback('');
    setError('');
    setNotice(
      `已使用抽签结果生成赛程：${next.teams.length}支球队，${next.matches.length}场比赛。抽签原记录继续保留。`,
    );
    setWorkspaceView('schedule');
    setSearchParams({});
  }
  function generate() {
    setError('');
    const issues = validateConfig(config);
    if (issues.length) {
      setError(issues.join('；'));
      return;
    }
    if (
      tournament &&
      Object.keys(tournament.scores).length &&
      !window.confirm('重新生成将清除当前赛事的全部比分和已确认排名。请先下载赛事备份。确定继续？')
    )
      return;
    try {
      const next = createSchedule(config);
      setTournament(next);
      setDraft((d) => ({ ...d, config: next.config }));
      resetMoveUI();
      setTab('schedule');
      setSection('schedule');
      setStageFilter('全部');
      setEditing(null);
      setCopyFallback('');
      setNotice(
        `赛程已生成：${next.teams.length}支球队，${next.matches.length}场比赛；优先隔日比赛，第一、第二场随机轮换。`,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function newTournament() {
    if (
      tournament &&
      !window.confirm('开始新赛事将替换当前赛事。需要保留时，请先下载赛事备份。继续？')
    )
      return;
    const next = defaultDraft(chinaToday());
    next.teamText = '';
    next.config.teamNames = [];
    next.config.groupA = [];
    next.config.name = '新篮球赛事';
    setDraft(next);
    setTournament(null);
    setEditing(null);
    setCopyFallback('');
    setError('');
    setStageFilter('全部');
    setSection('teams');
    setNotice('请输入参赛球队，每行一队。');
    resetMoveUI();
  }
  function applyScore(match: Match, remove = false) {
    if (!tournament) return;
    try {
      if (
        !remove &&
        (!editing || !/^\d{1,3}$/.test(editing.home) || !/^\d{1,3}$/.test(editing.away))
      )
        throw new Error('请填写双方完整比分（0–999整数）');
      const next = setScore(
        tournament,
        match.id,
        remove ? null : { home: Number(editing!.home), away: Number(editing!.away) },
      );
      const cleared = Object.keys(tournament.scores).filter(
        (id) => id !== match.id && !next.scores[id],
      ).length;
      setTournament(next);
      setEditing(null);
      setError('');
      setCopyFallback('');
      setNotice(
        `${remove ? '比分已清除' : '比分已保存，积分与晋级已更新'}${cleared ? `；${cleared}场后续比赛的参与队伍改变，旧比分已清除` : ''}。`,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function applyRanking(group: string, ids: string[]) {
    if (!tournament) return;
    try {
      setTournament(setRanking(tournament, group, ids));
      setError('');
      setNotice('同分排名已确认，晋级对阵已更新。');
      setCopyFallback('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function copySchedule() {
    if (!tournament) return;
    const text = scheduleText(tournament);
    try {
      await navigator.clipboard.writeText(text);
      setNotice('完整赛程已复制，可直接粘贴到微信群。');
    } catch {
      setCopyFallback(text);
      setNotice('自动复制不可用，请在下方文本框全选复制。');
    }
  }
  async function importBackup(file?: File) {
    if (!file) return;
    try {
      if (file.size > 1000000) throw new Error('备份文件不能超过1MB');
      const restored = parseWorkspace(await file.text());
      if (tournament && !window.confirm('导入会替换当前赛事与设置，确定继续？')) return;
      setDraft(restored.draft);
      setTournament(restored.tournament);
      setEditing(null);
      setStageFilter('全部');
      setTab('schedule');
      setSection('schedule');
      setError('');
      setWritable(true);
      setCopyFallback('');
      setNotice('赛事备份已导入，比分与排名已恢复。');
      resetMoveUI();
    } catch (e) {
      setError(`导入失败：${(e as Error).message}。当前赛事未改变。`);
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  }
  function matchCard(match: Match, bracket = false) {
    if (!tournament) return null;
    const pair = resolveMatch(tournament, match),
      score = tournament.scores[match.id],
      isEditing = editing?.id === match.id;
    const isMoving = moveEditor?.id === match.id;
    const draggable = !bracket && !score && !isEditing && !isMoving;
    const resolved = !!pair.home && !!pair.away;
    return (
      <article
        className={`scbp-tw-match ${bracket ? 'scbp-tw-bracket-match' : ''} ${score ? 'is-finished' : ''}${dragging === match.id ? ' scbp-is-dragging' : ''}${dropTarget === `${match.date}|${match.time}` && dragging !== match.id ? ' scbp-is-drop-target' : ''}`}
        key={match.id}
        data-match-id={match.id}
        draggable={draggable}
        onDragStart={(event) => {
          if (
            !draggable ||
            (event.target as HTMLElement).closest?.('input, textarea, select, button')
          ) {
            event.preventDefault();
            return;
          }
          pendingDropRef.current = null;
          draggingRef.current = match.id;
          setDragging(match.id);
          setDropTarget('');
          event.dataTransfer.setData('application/x-yuwang-match', match.id);
          event.dataTransfer.setData('text/plain', match.id);
          event.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          if (!draggingRef.current || draggingRef.current === match.id) clearDrag();
        }}
        onDragOver={(event) => {
          if (!bracket) allowDrop(event, match.date, match.time);
        }}
        onDrop={(event) => {
          if (!bracket) dropMatch(event, match.date, match.time);
        }}
      >
        <div className="scbp-tw-match-meta">
          <span className="scbp-tw-match-drag-label">
            {!bracket && !score && <GripVertical size={14} aria-label="可拖动调整比赛时间" />}
            {match.id} · {match.stage}
            {match.stage.includes('循环') || match.stage === '小组赛' ? ` 第${match.round}轮` : ''}
          </span>
          <b className={score ? 'scbp-is-done' : !resolved ? 'scbp-is-pending' : ''}>
            {score ? '已完赛' : resolved ? '待开赛' : '待晋级'}
          </b>
        </div>
        <div className="scbp-tw-match-body">
          <time>
            <strong>{match.time}</strong>
            {bracket && <small>{dayLabel(match.date)}</small>}
          </time>
          <div className="scbp-tw-team scbp-tw-home">
            {pair.homeLabel}
            {pair.home?.group && <small>{pair.home.group}组</small>}
          </div>
          <div className={`scbp-tw-score ${score ? 'scbp-has-score' : ''}`}>
            {score ? `${score.home} : ${score.away}` : 'VS'}
          </div>
          <div className="scbp-tw-team">
            {pair.awayLabel}
            {pair.away?.group && <small>{pair.away.group}组</small>}
          </div>
        </div>
        <div className="scbp-tw-match-bottom">
          <span>
            <MapPin size={13} />
            {tournament.config.venue || '地点待定'}
          </span>
          <div className="scbp-tw-match-actions">
            {!score && (
              <button
                className="scbp-tw-text-button"
                onClick={() => {
                  setMoveEditor({ id: match.id, date: match.date, time: match.time });
                  setEditing(null);
                  setError('');
                }}
              >
                <CalendarDays size={13} />
                调整时间
              </button>
            )}
            <button
              className="scbp-tw-text-button"
              disabled={!resolved}
              title={!resolved ? '前序比赛结束并确定晋级后可录入' : undefined}
              onClick={() => {
                setEditing({
                  id: match.id,
                  home: score ? String(score.home) : '',
                  away: score ? String(score.away) : '',
                });
                setMoveEditor(null);
                setError('');
              }}
            >
              {score ? '修改比分' : '录入比分'}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
        {!isMoving && moveErrorId === match.id && error && (
          <p className="scbp-tw-match-move-error" role="alert">
            调整未生效：{error} 请换一个日期或时段后再拖动。
          </p>
        )}
        {isMoving && (
          <form
            className="scbp-tw-move-editor"
            onSubmit={(event) => {
              event.preventDefault();
              moveMatch(match.id, moveEditor.date, moveEditor.time);
            }}
          >
            <div className="scbp-tw-move-inputs">
              <label htmlFor={`move-date-${match.id}`}>
                调整到日期
                <input
                  id={`move-date-${match.id}`}
                  type="date"
                  min={tournament.config.startDate}
                  max="2100-12-31"
                  required
                  value={moveEditor.date}
                  onChange={(event) => setMoveEditor({ ...moveEditor, date: event.target.value })}
                />
              </label>
              <label htmlFor={`move-time-${match.id}`}>
                开赛时间
                <input
                  id={`move-time-${match.id}`}
                  type="time"
                  required
                  value={moveEditor.time}
                  onChange={(event) => setMoveEditor({ ...moveEditor, time: event.target.value })}
                />
              </label>
            </div>
            <p>只改时间：直接保存，日期和其他场次不变。修改日期：其他未赛场次自动重排。</p>
            {error && (
              <p role="alert" className="scbp-tw-inline-error">
                {error}
              </p>
            )}
            <div className="scbp-tw-editor-actions">
              <button type="submit" className="scbp-tw-button scbp-tw-primary">
                保存调整
              </button>
              <button type="button" className="scbp-tw-button" onClick={() => setMoveEditor(null)}>
                取消
              </button>
            </div>
          </form>
        )}
        {isEditing && (
          <form
            className="scbp-tw-score-editor"
            onSubmit={(event) => {
              event.preventDefault();
              applyScore(match);
            }}
          >
            <div>
              <label>
                {pair.homeLabel}
                <input
                  aria-label={`${pair.homeLabel}比分`}
                  type="number"
                  min="0"
                  max="999"
                  step="1"
                  required
                  value={editing.home}
                  onChange={(e) => setEditing({ ...editing, home: e.target.value })}
                />
              </label>
              <span>:</span>
              <label>
                {pair.awayLabel}
                <input
                  aria-label={`${pair.awayLabel}比分`}
                  type="number"
                  min="0"
                  max="999"
                  step="1"
                  required
                  value={editing.away}
                  onChange={(e) => setEditing({ ...editing, away: e.target.value })}
                />
              </label>
            </div>
            <p>填写最终比分（含加时），篮球比赛不能以平局结束。</p>
            {error && (
              <p role="alert" className="scbp-tw-inline-error">
                {error}
              </p>
            )}
            <div className="scbp-tw-editor-actions">
              <button className="scbp-tw-button scbp-tw-primary" type="submit">
                保存比分
              </button>
              <button className="scbp-tw-button" type="button" onClick={() => setEditing(null)}>
                取消
              </button>
              {score && (
                <button
                  className="scbp-tw-button scbp-tw-danger"
                  type="button"
                  onClick={() => {
                    if (window.confirm('清除此场比分？受影响的后续晋级与比分也会重置。'))
                      applyScore(match, true);
                  }}
                >
                  清除
                </button>
              )}
            </div>
          </form>
        )}
      </article>
    );
  }

  return (
    <div className="scbp-tournament-shell">
      <header className="scbp-tw-v2-heading">
        <div>
          <h1>{workspaceView === 'draw' ? '抽签舞台' : '赛程预演'}</h1>
          <span className="scbp-tw-local-label">本机预演</span>
        </div>
        <p>仅保存在当前账号与机构的本设备，不修改正式赛事、赛程或比分。</p>
      </header>
      <nav className="scbp-tw-v2-tools" aria-label="工作台导航">
        <Link to="/posters">海报制作</Link>
        <Link
          to="/posters/tournament"
          aria-current={workspaceView === 'schedule' ? 'page' : undefined}
        >
          赛程预演
        </Link>
        <Link
          to="/posters/tournament?view=draw"
          aria-current={workspaceView === 'draw' ? 'page' : undefined}
        >
          抽签舞台
        </Link>
      </nav>
      <main className="scbp-tw-main scbp-tw-v2-main">
        {workspaceView === 'draw' && (
          <DrawWorkspace
            eventName={config.name}
            teamNames={names}
            onApplyGroups={applyDrawGroups}
          />
        )}
        <div hidden={workspaceView !== 'schedule'}>
          <div className="scbp-tw-workspace-bar">
            <div>
              <strong>
                <span
                  className={writable ? 'scbp-tw-save-dot' : 'scbp-tw-save-dot scbp-is-warning'}
                />
                {saveStatus}
              </strong>
              <small>仅限当前浏览器，换设备可使用赛事备份。</small>
            </div>
            <div className="scbp-tw-toolbar">
              <details
                className="scbp-tw-export-menu"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.currentTarget.open = false;
                    event.currentTarget.querySelector('summary')?.focus();
                  }
                }}
              >
                <summary>
                  <Download size={16} />
                  导出与备份
                  <ChevronDown size={16} />
                </summary>
                <div className="scbp-tw-export-options">
                  <button disabled={!ready || !tournament} onClick={() => void copySchedule()}>
                    <ClipboardCopy size={16} />
                    复制完整赛程
                  </button>
                  <button
                    disabled={!ready || !tournament}
                    onClick={() =>
                      tournament &&
                      download(
                        scheduleCsv(tournament),
                        `${fileName(tournament.config.name)}-赛程.csv`,
                        'text/csv;charset=utf-8',
                      )
                    }
                  >
                    <Download size={16} />
                    导出赛程 CSV
                  </button>
                  <button
                    disabled={!ready || !tournament}
                    onClick={() => {
                      try {
                        printTournamentPreview(printRef.current);
                      } catch (caught) {
                        setError((caught as Error).message);
                      }
                    }}
                  >
                    <Printer size={16} />
                    打印 / 另存 PDF
                  </button>
                  <button
                    disabled={!ready}
                    onClick={() =>
                      download(
                        serializeWorkspace(draft, tournament),
                        `${fileName(tournament?.config.name ?? config.name)}-赛事备份.json`,
                        'application/json',
                      )
                    }
                  >
                    <Download size={16} />
                    导出赛事备份 JSON
                  </button>
                  <button disabled={!ready} onClick={() => importRef.current?.click()}>
                    <Upload size={16} />
                    导入备份
                  </button>
                  <small>备份用于换设备恢复；导入前会确认替换当前预演。</small>
                </div>
              </details>
              <button className="scbp-tw-button" disabled={!ready} onClick={newTournament}>
                <Plus size={16} />
                新建赛事
              </button>
              <input
                hidden
                type="file"
                accept=".json,application/json"
                ref={importRef}
                onChange={(e) => void importBackup(e.target.files?.[0])}
              />
            </div>
          </div>
          {copyFallback && (
            <div className="scbp-tw-copy-fallback">
              <label htmlFor="copy-schedule">完整赛程（点击后全选复制）</label>
              <textarea
                id="copy-schedule"
                readOnly
                rows={8}
                value={copyFallback}
                onFocus={(e) => e.currentTarget.select()}
              />
              <button className="scbp-tw-text-button" onClick={() => setCopyFallback('')}>
                收起
              </button>
            </div>
          )}
          {!writable && (
            <div className="scbp-tw-alert">
              <p>原记录尚未被覆盖。可导出原始记录，或确认后启用新赛事保存。</p>
              {rawRef.current && (
                <button
                  className="scbp-tw-button"
                  onClick={() => download(rawRef.current!, '赛事原始记录.json', 'application/json')}
                >
                  导出原始记录
                </button>
              )}
              <button
                className="scbp-tw-button"
                onClick={() => {
                  if (window.confirm('启用后将以当前赛事替换原记录。确定继续？')) setWritable(true);
                }}
              >
                启用当前赛事保存
              </button>
            </div>
          )}
          <div role="status" aria-live="polite" className="scbp-tw-notice">
            {notice}
          </div>
          {error && (
            <div role="alert" className="scbp-tw-alert scbp-tw-error">
              {error}
              <button aria-label="关闭错误提示" onClick={() => setError('')}>
                ×
              </button>
            </div>
          )}
          <nav className="scbp-tw-section-tabs" aria-label="赛程预演步骤">
            {(
              [
                ['setup', '赛事设置'],
                ['teams', '球队与分组'],
                ['schedule', '赛程与比分'],
                ['rankings', '排名与晋级'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={section === value}
                aria-controls={
                  value === 'setup' || value === 'teams'
                    ? 'tournament-setup-panel'
                    : 'tournament-results-panel'
                }
                onClick={() => {
                  setSection(value);
                  setEditing(null);
                  if (value === 'schedule') setTab('schedule');
                  if (value === 'rankings')
                    setTab(tournament?.config.format === 'knockout' ? 'bracket' : 'standings');
                }}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="scbp-tw-workspace scbp-tw-v2-workspace">
            <aside
              id="tournament-setup-panel"
              className="scbp-tw-setup"
              hidden={section !== 'setup' && section !== 'teams'}
            >
              <fieldset disabled={!ready}>
                <div className="scbp-tw-section-head">
                  <span>{section === 'teams' ? '02' : '01'}</span>
                  <div>
                    <h3>{section === 'teams' ? '球队与分组' : '赛事设置'}</h3>
                  </div>
                </div>
                <div className="scbp-tw-field" hidden={section !== 'setup'}>
                  <label htmlFor="event-name">赛事名称</label>
                  <input
                    id="event-name"
                    value={config.name}
                    maxLength={80}
                    onChange={(e) => update('name', e.target.value)}
                  />
                </div>
                <div className="scbp-tw-field scbp-tw-teams-field" hidden={section !== 'teams'}>
                  <div className="scbp-tw-label-row">
                    <label htmlFor="team-names">参赛球队</label>
                    <span>{names.length} 支球队</span>
                  </div>
                  <textarea
                    id="team-names"
                    rows={8}
                    value={draft.teamText}
                    maxLength={4000}
                    placeholder={'每行一支球队，例如：\n青锋队\n金山队'}
                    onChange={(e) => changeTeams(e.target.value)}
                  />
                  <small>每行一队，也支持逗号分隔。支持2–16队，名称不能重复。</small>
                </div>
                <div className="scbp-tw-field" hidden={section !== 'setup'}>
                  <label>选择赛制</label>
                  <div className="scbp-tw-format-options">
                    {formats.map((format) => (
                      <label
                        key={format.id}
                        className={config.format === format.id ? 'scbp-is-selected' : ''}
                      >
                        <input
                          type="radio"
                          name="format"
                          value={format.id}
                          checked={config.format === format.id}
                          onChange={() => update('format', format.id)}
                        />
                        <div>
                          <strong>{format.name}</strong>
                          <small>{format.note}</small>
                        </div>
                        {config.format === format.id && <Check size={17} />}
                      </label>
                    ))}
                  </div>
                </div>
                {section === 'teams' && config.format === 'groups' && (
                  <div className="scbp-tw-group-editor">
                    <div className="scbp-tw-label-row">
                      <strong>分组安排</strong>
                      <div>
                        <button type="button" onClick={() => regroup(false)}>
                          顺序分组
                        </button>
                        <button type="button" onClick={() => regroup(true)}>
                          <Shuffle size={12} />
                          随机
                        </button>
                      </div>
                    </div>
                    <GroupEditor
                      names={names}
                      groupA={config.groupA}
                      onChange={(nextNames, nextGroupA) =>
                        setDraft((d) => ({
                          teamText: nextNames.join('\n'),
                          config: { ...d.config, teamNames: nextNames, groupA: nextGroupA },
                        }))
                      }
                    />
                    <p>调整后点击“生成完整赛程”生效；已生成的对阵不会随名单拖动改变。</p>
                  </div>
                )}
                <div className="scbp-tw-v2-settings" hidden={section !== 'setup'}>
                  <div className="scbp-tw-settings-title">
                    <CalendarDays size={16} />
                    <strong>比赛安排</strong>
                  </div>
                  <div className="scbp-tw-input-grid">
                    <div className="scbp-tw-field">
                      <label htmlFor="start-date">首场日期</label>
                      <input
                        id="start-date"
                        type="date"
                        value={config.startDate}
                        onChange={(e) => update('startDate', e.target.value)}
                      />
                    </div>
                    <div className="scbp-tw-field">
                      <label htmlFor="start-time">每天首场开赛</label>
                      <input
                        id="start-time"
                        type="time"
                        value={config.startTime}
                        onChange={(e) => update('startTime', e.target.value)}
                      />
                    </div>
                    <div className="scbp-tw-field">
                      <label htmlFor="daily-slots">每天最多场次</label>
                      <select
                        id="daily-slots"
                        value={config.slotsPerDay}
                        onChange={(e) => update('slotsPerDay', Number(e.target.value))}
                      >
                        {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                          <option key={n} value={n}>
                            {n} 场
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="scbp-tw-field">
                      <label htmlFor="match-duration">单场预留（分钟）</label>
                      <input
                        id="match-duration"
                        type="number"
                        min="30"
                        max="240"
                        step="5"
                        value={config.matchMinutes}
                        onChange={(e) => update('matchMinutes', Number(e.target.value))}
                      />
                    </div>
                    <div className="scbp-tw-field">
                      <label htmlFor="match-gap">场间间隔（分钟）</label>
                      <input
                        id="match-gap"
                        type="number"
                        min="0"
                        max="180"
                        step="5"
                        value={config.gapMinutes}
                        onChange={(e) => update('gapMinutes', Number(e.target.value))}
                      />
                    </div>
                    <div className="scbp-tw-field">
                      <label htmlFor="event-venue">比赛地点</label>
                      <input
                        id="event-venue"
                        maxLength={100}
                        value={config.venue}
                        onChange={(e) => update('venue', e.target.value)}
                      />
                    </div>
                  </div>
                  {config.format !== 'round-robin' && (
                    <label className="scbp-tw-checkbox">
                      <input
                        type="checkbox"
                        checked={config.thirdPlace}
                        onChange={(e) => update('thirdPlace', e.target.checked)}
                      />
                      安排季军赛 <span>至少4队时生效</span>
                    </label>
                  )}
                  <div className="scbp-tw-rule-note">
                    <Flag size={15} />
                    <p>
                      自动排赛优先每队隔日一场：比赛一天、休息一天。8队、每天2场时两组交替比赛日；晋级赛至少休息一天后开赛。
                    </p>
                  </div>
                </div>
                <button className="scbp-tw-generate" onClick={generate}>
                  <RefreshCw size={17} />
                  生成完整赛程
                  <ArrowRight size={18} />
                </button>
                {dirty && (
                  <p className="scbp-tw-dirty-note">设置已修改，重新生成后才会更新预演赛程。</p>
                )}
              </fieldset>
            </aside>
            <section
              id="tournament-results-panel"
              className="scbp-tw-results"
              hidden={section !== 'schedule' && section !== 'rankings'}
            >
              {tournament ? (
                <>
                  <div className="scbp-tw-results-heading">
                    <div>
                      <span className="scbp-tw-eyebrow">02 / MATCH CENTER</span>
                      <h2>{tournament.config.name}</h2>
                      <p>
                        {formatName(tournament.config.format)}
                        <span>·</span>
                        {tournament.matches[0]?.date ?? tournament.config.startDate} 开始
                        <span>·</span>
                        {tournament.config.venue || '地点待定'}
                      </p>
                    </div>
                    <span className="scbp-tw-season-badge">
                      <Trophy size={18} />
                      {winner ? '赛事已决出冠军' : completed ? '赛事进行中' : '等待开赛'}
                    </span>
                  </div>
                  <div className="scbp-tw-stats">
                    <div>
                      <Users size={19} />
                      <strong>
                        {tournament.teams.length}
                        <small>支</small>
                      </strong>
                      <span>参赛球队</span>
                    </div>
                    <div>
                      <List size={19} />
                      <strong>
                        {tournament.matches.length}
                        <small>场</small>
                      </strong>
                      <span>完整赛程</span>
                    </div>
                    <div>
                      <CalendarDays size={19} />
                      <strong>
                        {days.length}
                        <small>天</small>
                      </strong>
                      <span>比赛日</span>
                    </div>
                    <div>
                      <Flag size={19} />
                      <strong>
                        {completed}
                        <small> / {tournament.matches.length}</small>
                      </strong>
                      <span>已完成比赛</span>
                    </div>
                  </div>
                  {winner && (
                    <div className="scbp-tw-champion">
                      <Trophy size={28} />
                      <div>
                        <small>本届赛事冠军</small>
                        <strong>{winner}</strong>
                      </div>
                      <span>CHAMPIONS</span>
                    </div>
                  )}
                  <div className="scbp-tw-result-toolbar" hidden={section !== 'rankings'}>
                    <nav className="scbp-tw-tabs" aria-label="赛程视图">
                      <button
                        aria-pressed={tab === 'schedule'}
                        onClick={() => {
                          setTab('schedule');
                          setSection('schedule');
                          setEditing(null);
                        }}
                      >
                        <CalendarDays size={16} />
                        按日赛程
                      </button>
                      {tournament.config.format !== 'knockout' && (
                        <button
                          aria-pressed={tab === 'standings'}
                          onClick={() => {
                            setTab('standings');
                            setEditing(null);
                          }}
                        >
                          <List size={16} />
                          积分榜
                        </button>
                      )}
                      {tournament.config.format !== 'round-robin' && (
                        <button
                          aria-pressed={tab === 'bracket'}
                          onClick={() => {
                            setTab('bracket');
                            setEditing(null);
                          }}
                        >
                          <Trophy size={16} />
                          晋级图
                        </button>
                      )}
                    </nav>
                  </div>
                  {tab === 'schedule' && (
                    <>
                      <section
                        className={`scbp-tw-drag-guide${dragging ? ' scbp-is-active' : ''}`}
                        aria-label="赛程拖拽调整"
                      >
                        <div>
                          <strong>
                            <GripVertical size={16} />
                            调整日期与时间
                          </strong>
                          <p>
                            “随机分配场次”已包含隔日安排：先排比赛日期，再随机同日第一、第二场。8队、每天2场时每队小组赛隔日一场，如20日打、21日休息、22日再打；两组交替比赛日，已完赛场次固定。
                          </p>
                          <button
                            type="button"
                            className="scbp-tw-button"
                            onClick={applyAlternateDays}
                          >
                            <CalendarDays size={15} />
                            按隔日安排
                          </button>{' '}
                          <button type="button" className="scbp-tw-button" onClick={shuffleTimes}>
                            <Shuffle size={15} />
                            随机分配场次
                          </button>{' '}
                          <button
                            type="button"
                            className="scbp-tw-button"
                            onClick={unifySecondTimes}
                          >
                            <CalendarDays size={15} />
                            第二场统一20:15
                          </button>
                        </div>
                        <div className="scbp-tw-custom-drop-controls">
                          <label htmlFor="drop-date">
                            目标日期
                            <input
                              id="drop-date"
                              type="date"
                              min={tournament.config.startDate}
                              max="2100-12-31"
                              value={dropDate}
                              onChange={(event) => setTargetDate(event.target.value)}
                            />
                          </label>
                          <label htmlFor="drop-time">
                            开赛时间
                            <input
                              id="drop-time"
                              type="time"
                              value={dropTime}
                              onChange={(event) => setTargetTime(event.target.value)}
                            />
                          </label>
                          <div
                            className={`scbp-tw-custom-drop${dropTarget === `${dropDate}|${dropTime}` ? ' scbp-is-over' : ''}`}
                            onDragOver={(event) => allowDrop(event, dropDate, dropTime)}
                            onDrop={(event) => dropMatch(event, dropDate, dropTime)}
                          >
                            <CalendarDays size={18} />
                            <span>
                              将比赛拖到这里
                              <small>
                                {dropDate} {dropTime}
                              </small>
                            </span>
                          </div>
                        </div>
                      </section>
                      {moveChanges.length > 0 && (
                        <section className="scbp-tw-move-result" aria-label="本次排程调整">
                          <div>
                            <strong>
                              <Check size={15} />
                              已更新 {moveChanges.length} 场比赛的时间
                            </strong>
                            <button
                              className="scbp-tw-button"
                              onClick={() => {
                                if (moveHistory?.after !== tournament) return;
                                setTournament(moveHistory.before);
                                setMoveHistory(null);
                                setMoveEditor(null);
                                setEditing(null);
                                setError('');
                                setCopyFallback('');
                                setNotice('已撤销本次调整，赛程和提示词恢复到调整前。');
                              }}
                            >
                              <Undo2 size={14} />
                              撤销本次调整
                            </button>
                          </div>
                          <details>
                            <summary>查看调整明细</summary>
                            <div className="scbp-tw-move-change-list">
                              {moveChanges.map(({ old, next }) => (
                                <p key={next.id}>
                                  <b>{next.id}</b>
                                  <span>
                                    {old.date} {old.time}
                                  </span>
                                  <ArrowRight size={13} />
                                  <strong>
                                    {next.date} {next.time}
                                  </strong>
                                </p>
                              ))}
                            </div>
                          </details>
                        </section>
                      )}
                      {error && !moveEditor && (
                        <div className="scbp-tw-alert scbp-tw-error" role="alert">
                          {error}
                        </div>
                      )}
                      <div className="scbp-tw-filter">
                        <span>赛事阶段</span>
                        {['全部', ...stages].map((stage) => (
                          <button
                            key={stage}
                            aria-pressed={stageFilter === stage}
                            onClick={() => {
                              setStageFilter(stage);
                              setEditing(null);
                            }}
                          >
                            {stage}
                          </button>
                        ))}
                      </div>
                      <div className="tw-day-list">
                        {visibleDates.map((date) => (
                          <section
                            className="scbp-tw-day"
                            key={date}
                            onDragOver={(event) =>
                              allowDrop(event, date, tournament.config.startTime)
                            }
                            onDrop={(event) => dropMatch(event, date, tournament.config.startTime)}
                          >
                            <div className="scbp-tw-day-heading">
                              <div>
                                <span className="scbp-tw-day-number">
                                  {String(days.indexOf(date) + 1).padStart(2, '0')}
                                </span>
                                <div>
                                  <h3>{dayLabel(date)}</h3>
                                  <small>{date}</small>
                                </div>
                              </div>
                              <span>
                                {visibleMatches.filter((m) => m.date === date).length} 场比赛
                              </span>
                            </div>
                            <div
                              className={`scbp-tw-day-drop-slots${dragging ? ' scbp-is-active' : ''}`}
                            >
                              {timeSlots(date).map((time) => (
                                <div
                                  key={time}
                                  className={`scbp-tw-drop-slot${dropTarget === `${date}|${time}` ? ' scbp-is-over' : ''}`}
                                  onDragOver={(event) => allowDrop(event, date, time)}
                                  onDrop={(event) => dropMatch(event, date, time)}
                                >
                                  {time}
                                  <span>拖入此时段</span>
                                </div>
                              ))}
                            </div>
                            <div className="scbp-tw-day-matches">
                              {visibleMatches
                                .filter((m) => m.date === date)
                                .map((m) => matchCard(m))}
                            </div>
                          </section>
                        ))}
                      </div>
                    </>
                  )}
                  {tab === 'standings' && (
                    <div className="tw-standings">
                      <div className="scbp-tw-standings-explainer">
                        <strong>本赛事积分规则</strong>
                        <p>
                          胜2分、负1分，无平局。依次比较积分 → 净胜分 →
                          总得分；仍并列时由主办方确认顺序。
                          {tournament.config.format === 'groups'
                            ? '每组前两名交叉晋级：A1对B2、B1对A2。'
                            : '所有比赛完成后按积分榜决定名次。'}
                        </p>
                      </div>
                      {groupNames.map((group) => (
                        <RankingTable
                          key={`${group ?? 'all'}-${JSON.stringify(tournament.scores)}-${JSON.stringify(tournament.rankingOverrides)}`}
                          tournament={tournament}
                          group={group}
                          onRanking={applyRanking}
                        />
                      ))}
                    </div>
                  )}
                  {tab === 'bracket' && (
                    <div className="tw-bracket">
                      <p className="scbp-tw-bracket-intro">
                        {tournament.config.format === 'groups'
                          ? '各组前两名交叉进入半决赛，胜者争冠，败者参加季军赛（如已开启）。'
                          : '输入顺序即种子顺序，靠前的球队优先轮空；轮空自动晋级，不计为比赛。'}{' '}
                        前序结果确定后，待定位置自动替换为球队名称。
                      </p>
                      <div className="scbp-tw-bracket-columns">
                        {[
                          ...new Set(
                            tournament.matches
                              .filter((m) => m.stage !== '小组赛')
                              .map((m) => m.round),
                          ),
                        ].map((round) => (
                          <section className="scbp-tw-bracket-round" key={round}>
                            <h3>
                              {[
                                ...new Set(
                                  tournament.matches
                                    .filter((m) => m.round === round && m.stage !== '小组赛')
                                    .map((m) => m.stage),
                                ),
                              ].join(' / ')}
                            </h3>
                            {tournament.matches
                              .filter((m) => m.round === round && m.stage !== '小组赛')
                              .map((m) => matchCard(m, true))}
                          </section>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="scbp-tw-bottom-note">
                    <Check size={15} />
                    <span>
                      手动开赛时间按填写值保存，不因预留时长顺延日期。比分、备份、导出和提示词使用当前赛程。
                    </span>
                  </div>
                  <section className="scbp-tw-prompt-panel" aria-label="赛程设计图提示词">
                    <div className="scbp-tw-prompt-heading">
                      <div>
                        <span className="scbp-tw-eyebrow">03 / POSTER DESIGN</span>
                        <h3>把完整赛程，变成一张设计图</h3>
                        <p>
                          提示词实时同步当前赛程。复制到图片生成工具，即可制作蓝橙篮球风格海报。
                        </p>
                      </div>
                      <span>
                        {tournament.matches.length}场 · {Math.ceil(tournament.matches.length / 16)}
                        张海报
                      </span>
                    </div>
                    <label htmlFor="schedule-design-prompt">当前赛程的完整设计提示词</label>
                    <textarea
                      id="schedule-design-prompt"
                      ref={promptRef}
                      value={schedulePrompt}
                      readOnly
                      rows={10}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <div className="scbp-tw-prompt-actions">
                      <small>超过16场自动分张；待定对阵保留晋级来源，不虚构比分。</small>
                      <button
                        type="button"
                        className="scbp-tw-button scbp-tw-primary"
                        disabled={promptCopy === 'copying'}
                        onClick={copyPrompt}
                      >
                        {promptCopy === 'success' ? (
                          <Check size={16} />
                        ) : (
                          <ClipboardCopy size={16} />
                        )}
                        {promptCopy === 'copying'
                          ? '正在复制…'
                          : promptCopy === 'success'
                            ? '已复制设计图提示词'
                            : '复制设计图提示词'}
                      </button>
                    </div>
                    <div
                      className={`scbp-tw-prompt-copy-status ${promptCopy}`}
                      role="status"
                      aria-live="polite"
                    >
                      {promptCopy === 'success'
                        ? '复制成功，可直接粘贴到图片生成工具。'
                        : promptCopy === 'manual'
                          ? '请手动复制：点击「全选提示词」后按 Ctrl+C（Mac：⌘C），手机可长按复制。'
                          : promptCopy === 'copying'
                            ? '正在复制，请稍候…'
                            : '也可全选上方提示词后手动复制。'}
                      <button
                        type="button"
                        className="scbp-tw-text-button"
                        onClick={() => {
                          promptCopyAttempt.current++;
                          selectPrompt();
                          setPromptCopy('manual');
                        }}
                      >
                        全选提示词
                      </button>
                    </div>
                  </section>
                </>
              ) : (
                <div className="scbp-tw-empty">
                  <Trophy size={54} strokeWidth={1.4} />
                  <span>READY FOR TIP-OFF</span>
                  <h2>还没有生成赛程</h2>
                  <p>
                    输入参赛队名，选择赛制和开赛日期，
                    <br />
                    再点击“生成完整赛程”，查看本机预演。
                  </p>
                  <button
                    className="scbp-tw-button scbp-tw-primary"
                    onClick={() => setSection('setup')}
                  >
                    返回赛事设置
                  </button>
                  <ol>
                    <li>
                      <b>1</b>填写球队
                    </li>
                    <li>
                      <b>2</b>确认安排
                    </li>
                    <li>
                      <b>3</b>一键生成
                    </li>
                  </ol>
                </div>
              )}
            </section>
          </div>
        </div>
        {tournament && (
          <section className="scbp-tw-print-only" ref={printRef}>
            <h1>{tournament.config.name}</h1>
            <p>
              {formatName(tournament.config.format)} · {tournament.teams.length}队 ·{' '}
              {tournament.matches.length}场 · 地点：{tournament.config.venue || '地点待定'}
            </p>
            <table>
              <thead>
                <tr>
                  <th>场次</th>
                  <th>日期</th>
                  <th>时间</th>
                  <th>阶段</th>
                  <th>对阵</th>
                  <th>比分</th>
                </tr>
              </thead>
              <tbody>
                {tournament.matches.map((match) => {
                  const pair = resolveMatch(tournament, match),
                    score = tournament.scores[match.id];
                  return (
                    <tr key={match.id}>
                      <td>{match.id}</td>
                      <td>{match.date}</td>
                      <td>{match.time}</td>
                      <td>{match.stage}</td>
                      <td>
                        {pair.homeLabel} — {pair.awayLabel}
                      </td>
                      <td>{score ? `${score.home}:${score.away}` : '待赛'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p>
              {tournament.config.format === 'knockout'
                ? '单败淘汰；胜者晋级，轮空自动晋级。'
                : '胜2分、负1分；按积分、净胜分、总得分排序。完全同分由主办方确认。'}
            </p>
          </section>
        )}
        <footer className="scbp-tw-footer">
          <Link to="/posters">
            <ArrowLeft size={14} />
            返回海报制作
          </Link>
          <span>热爱不散场，篮球聚同心。</span>
        </footer>
      </main>
    </div>
  );
}
