import { scopedPosterStorageKey, usePosterStudio } from '../context';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ClipboardCopy,
  Download,
  Expand,
  History,
  LockKeyhole,
  Pencil,
  Plus,
  Shuffle,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createDrawRound,
  drawText,
  parseDrawBook,
  revealDraw,
  serializeDrawBook,
  validateDrawConfig,
} from '../lib/tournament-draw';
import type { DrawBook, DrawConfig, DrawRound } from '../lib/tournament-draw';
import { downloadDrawImage } from '../lib/tournament-draw-image';

const drawStorageBaseKey = 'tournament-draw:v1';
const keyOf = (name: string) => name.trim().normalize('NFKC').replace(/\s+/gu, ' ').toLowerCase();
const splitNames = (text: string) =>
  text
    .split(/[\n,，;；]+/)
    .map((name) => name.trim())
    .filter(Boolean);
const localTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
function checkNames(names: string[]) {
  if (names.length > 16) throw new Error('最多支持16支球队。');
  if (names.some((name) => !name.trim() || name.trim().length > 40))
    throw new Error('球队名称须为1–40字，不能留空。');
  if (new Set(names.map(keyOf)).size !== names.length)
    throw new Error('球队名称重复，请检查大小写、全半角及首尾空格。');
}
function downloadJson(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DrawWorkspace({
  eventName,
  teamNames,
  onApplyGroups,
}: {
  eventName: string;
  teamNames: string[];
  onApplyGroups: (round: DrawRound) => void;
}) {
  const { scopeKey } = usePosterStudio();
  const drawStorageKey = scopedPosterStorageKey(drawStorageBaseKey, scopeKey);
  const [book, setBook] = useState<DrawBook>({
    version: 1,
    draft: { eventName, mode: 'groups', teams: [], seeds: [] },
    rounds: [],
    activeId: null,
  });
  const [ready, setReady] = useState(false);
  const [writable, setWritable] = useState(true);
  const [notice, setNotice] = useState('正在读取本机抽签记录…');
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [bulk, setBulk] = useState(teamNames.join('\n'));
  const [editing, setEditing] = useState<{ index: number; name: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [redrawing, setRedrawing] = useState<'redraw' | 'edit' | null>(null);
  const [reason, setReason] = useState('');
  const [large, setLarge] = useState(false);
  const [drawView, setDrawView] = useState<'prepare' | 'stage' | 'history'>('prepare');
  const [sharing, setSharing] = useState(false);
  const [shareStatus, setShareStatus] = useState('');
  const [seedPickerOpen, setSeedPickerOpen] = useState(false);
  const [seedHint, setSeedHint] = useState('');
  const stageRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const rawRef = useRef<string | null>(null);
  const bookRef = useRef(book);
  bookRef.current = book;
  const redrawRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(drawStorageKey);
      rawRef.current = raw;
      if (raw) {
        const restored = parseDrawBook(raw);
        bookRef.current = restored;
        setBook(restored);
        if (restored.activeId) setDrawView('stage');
        setBulk(restored.draft.teams.join('\n'));
        setNotice('已恢复抽签记录与揭晓进度。');
      } else {
        let teams: string[] = [];
        try {
          checkNames(teamNames);
          teams = teamNames.map((name) => name.trim());
        } catch {
          setError('赛程页名单需要检查，请在批量输入中修正重复或过长队名后导入。');
        }
        const initial: DrawBook = {
          version: 1,
          draft: { eventName, mode: 'groups', teams, seeds: [] },
          rounds: [],
          activeId: null,
        };
        bookRef.current = initial;
        setBook(initial);
        setNotice('已载入赛程页球队。先公开名单与种子规则，再开始抽签。');
      }
    } catch {
      setWritable(false);
      setNotice('原抽签记录未能读取，已保留原数据。请先下载原始记录再启用新记录。');
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (redrawing) redrawRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [redrawing, drawView]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLarge(false);
    };
    const fullscreen = () => {
      if (!document.fullscreenElement) setLarge(false);
    };
    window.addEventListener('keydown', escape);
    document.addEventListener('fullscreenchange', fullscreen);
    return () => {
      window.removeEventListener('keydown', escape);
      document.removeEventListener('fullscreenchange', fullscreen);
    };
  }, []);

  const active = book.rounds.find((round) => round.id === book.activeId) ?? null;
  const locked = !!active;
  const config = active?.config ?? book.draft;
  const publicEntries = active?.entries.slice(0, active.revealed) ?? [];
  const latest = publicEntries.at(-1);
  const complete = !!active && active.revealed === active.entries.length;
  const issues = validateDrawConfig(book.draft);
  const resultText = active ? drawText(active) : '';

  function commit(next: DrawBook) {
    if (!ready || !writable) throw new Error('本机记录尚不可保存，请先处理原始记录。');
    const raw = serializeDrawBook(next);
    // Save before revealing anything: a failed write must not create an unrecorded redraw.
    localStorage.setItem(drawStorageKey, raw);
    bookRef.current = next;
    setBook(next);
    rawRef.current = raw;
    setError('');
    setShareStatus('');
    setSeedHint('');
    setNotice('已保存在当前浏览器，刷新可继续。');
  }
  function changeDraft(patch: Partial<DrawConfig>) {
    try {
      if (bookRef.current.activeId)
        throw new Error('名单已锁定。如需修改，请说明原因并保留本轮记录。');
      commit({ ...bookRef.current, draft: { ...bookRef.current.draft, ...patch } });
      setConfirming(false);
      setAgreed(false);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  function replaceNames(names: string[]) {
    checkNames(names);
    return changeDraft({
      teams: names.map((name) => name.trim()),
      seeds: bookRef.current.draft.seeds.filter((seed) => names.includes(seed)),
    });
  }
  function toggleSeed(team: string) {
    const current = bookRef.current;
    if (current.activeId) {
      setSeedHint('本轮已锁定，请先归档并说明修改原因。');
      return;
    }
    if (current.draft.mode !== 'groups') {
      setSeedHint('请先切换为小组抽签，再选择种子队。');
      return;
    }
    const selected = current.draft.seeds.includes(team);
    if (!selected && current.draft.seeds.length >= 2) {
      setSeedHint('最多选择2支种子队，请先点已选队名取消，再选择其他球队。');
      return;
    }
    if (
      changeDraft({
        seeds: selected
          ? current.draft.seeds.filter((seed) => seed !== team)
          : [...current.draft.seeds, team],
      })
    )
      setSeedHint('');
    else setSeedHint('本次选择未保存，请查看上方的错误提示。');
  }
  function importNames(names: string[]) {
    try {
      if (replaceNames(names)) setBulk(names.join('\n'));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function addTeam() {
    try {
      const name = newName.trim();
      if (replaceNames([...bookRef.current.draft.teams, name])) setNewName('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function renameTeam() {
    if (!editing) return;
    try {
      const old = bookRef.current.draft.teams[editing.index],
        name = editing.name.trim();
      const teams = bookRef.current.draft.teams.map((team, i) =>
        i === editing.index ? name : team,
      );
      checkNames(teams);
      if (
        changeDraft({
          teams,
          seeds: bookRef.current.draft.seeds.map((seed) => (seed === old ? name : seed)),
        })
      )
        setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function lockDraw() {
    try {
      const current = bookRef.current;
      if (current.activeId) throw new Error('本轮已经锁定，无需重复开始。');
      if (!agreed) throw new Error('请先确认名单与公开规则。');
      if (current.rounds.length >= 100) throw new Error('抽签记录已达100轮，请先导出备份。');
      const round = createDrawRound(current.draft);
      commit({
        ...current,
        draft: round.config,
        rounds: [...current.rounds, round],
        activeId: round.id,
      });
      setConfirming(false);
      setDrawView('stage');
      setAgreed(false);
      setEditing(null);
      setNotice('名单与规则已锁定，点击「抽下一队」逐队揭晓。');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function reveal(all = false) {
    try {
      const current = bookRef.current,
        round = current.rounds.find((item) => item.id === current.activeId);
      if (!round) return;
      const next = revealDraw(round, all);
      commit({
        ...current,
        rounds: current.rounds.map((item) => (item.id === round.id ? next : item)),
      });
    } catch (e) {
      setError(`未能保存揭晓进度：${(e as Error).message}`);
    }
  }
  function restart() {
    try {
      if (!reason.trim() || reason.trim().length > 200)
        throw new Error('请填写1–200字的重新抽签或修改原因。');
      const current = bookRef.current,
        round = current.rounds.find((item) => item.id === current.activeId);
      if (!round) return;
      if (redrawing === 'redraw' && current.rounds.length >= 100)
        throw new Error('抽签记录已达100轮，请先导出备份。');
      const archived = {
        ...round,
        closedAt: new Date().toISOString(),
        redrawReason: reason.trim().replace(/\s+/gu, ' '),
      };
      const rounds = current.rounds.map((item) => (item.id === round.id ? archived : item));
      const next = redrawing === 'redraw' ? createDrawRound(round.config) : null;
      commit({
        ...current,
        draft: round.config,
        rounds: next ? [...rounds, next] : rounds,
        activeId: next?.id ?? null,
      });
      setRedrawing(null);
      setDrawView(next ? 'stage' : 'prepare');
      setReason('');
      setConfirming(false);
      setBulk(round.config.teams.join('\n'));
      setNotice(
        next
          ? '旧轮次与原因已保留，新一轮已锁定，可以开始揭晓。'
          : '原结果与原因已归档，现在可以修改名单与规则。',
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function selectResult() {
    textRef.current?.focus({ preventScroll: true });
    textRef.current?.select();
  }
  async function copyResult() {
    setShareStatus('正在复制…');
    let timer: number | undefined;
    try {
      selectResult();
      let copied = false;
      try {
        copied = document.execCommand('copy');
      } catch {
        /* Try modern clipboard. */
      }
      if (!copied)
        await Promise.race([
          navigator.clipboard.writeText(resultText),
          new Promise<never>((_, reject) => {
            timer = window.setTimeout(() => reject(new Error('timeout')), 2000);
          }),
        ]);
      setShareStatus('抽签结果已复制，可粘贴到微信群。');
    } catch {
      selectResult();
      setShareStatus('请点击「全选文字」后按 Ctrl+C，手机可长按复制。');
    } finally {
      if (timer !== undefined) window.clearTimeout(timer);
    }
  }
  async function showLarge() {
    setLarge(true);
    try {
      await stageRef.current?.requestFullscreen?.();
    } catch {
      /* The large overlay works without fullscreen permission. */
    }
  }
  function closeLarge() {
    setLarge(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
  async function importBackup(file?: File) {
    if (!file) return;
    try {
      if (bookRef.current.activeId)
        throw new Error('当前抽签已锁定，请先归档本轮并说明原因，再导入其他记录。');
      if (file.size > 1000000) throw new Error('备份不得超过1MB。');
      const next = parseDrawBook(await file.text());
      if (
        bookRef.current.rounds.length &&
        !window.confirm('导入将替换本机抽签记录。请先导出当前备份，确定继续？')
      )
        return;
      commit(next);
      setBulk(next.draft.teams.join('\n'));
      setEditing(null);
      setConfirming(false);
      setRedrawing(null);
      setDrawView(next.activeId ? 'stage' : 'prepare');
      setNotice('抽签记录和揭晓进度已恢复。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  }
  function resultBoard(round: DrawRound) {
    const visible = round.entries.slice(0, round.revealed),
      shown = new Set(visible.map((entry) => entry.team));
    if (round.config.mode === 'groups')
      return (
        <div className="scbp-dws-groups">
          {['A', 'B'].map((group) => (
            <section key={group}>
              <h4>
                {group}组{' '}
                <span>
                  {visible.filter((entry) => entry.group === group).length} /{' '}
                  {round.entries.filter((entry) => entry.group === group).length}
                </span>
              </h4>
              {visible
                .filter((entry) => entry.group === group)
                .map((entry) => (
                  <div className="scbp-dws-result-team" key={entry.team}>
                    <strong>{entry.team}</strong>
                    {round.config.seeds.includes(entry.team) && (
                      <span>
                        <Star size={12} />
                        种子
                      </span>
                    )}
                  </div>
                ))}
              {!visible.some((entry) => entry.group === group) && (
                <p className="scbp-dws-placeholder">等待揭晓</p>
              )}
            </section>
          ))}
        </div>
      );
    const pairs = [
      ...new Set(visible.filter((entry) => !entry.bye).map((entry) => entry.pair!)),
    ].sort((a, b) => a - b);
    return (
      <div className="scbp-dws-pairs">
        {pairs.map((pair) => {
          const entries = round.entries.filter((entry) => entry.pair === pair);
          return (
            <div key={pair}>
              <small>第{pair}场</small>
              <strong>{shown.has(entries[0].team) ? entries[0].team : '待揭晓'}</strong>
              <b>VS</b>
              <strong>{shown.has(entries[1].team) ? entries[1].team : '待揭晓'}</strong>
            </div>
          );
        })}
        {visible
          .filter((entry) => entry.bye)
          .map((entry) => (
            <div className="scbp-dws-bye" key={entry.team}>
              <small>随机轮空</small>
              <strong>{entry.team}</strong>
              <span>首轮无需比赛</span>
            </div>
          ))}
        {!visible.length && <p className="scbp-dws-placeholder">首轮对阵等待揭晓</p>}
      </div>
    );
  }

  return (
    <div className="scbp-dws-workspace">
      <nav className="scbp-dws-view-tabs" aria-label="抽签工作区">
        {(
          [
            ['prepare', '抽签准备'],
            ['stage', '揭晓舞台'],
            ['history', '结果与历史'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={drawView === value}
            onClick={() => setDrawView(value)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="scbp-dws-savebar">
        <span role="status">{notice}</span>
        <div>
          <button
            className="scbp-tw-button"
            disabled={!ready}
            onClick={() => downloadJson(serializeDrawBook(book), '篮球抽签记录.json')}
          >
            <Download size={14} />
            抽签备份
          </button>
          <button
            className="scbp-tw-button"
            disabled={!ready || !writable || locked}
            onClick={() => importRef.current?.click()}
          >
            <Upload size={14} />
            导入记录
          </button>
          <input
            ref={importRef}
            hidden
            type="file"
            accept=".json,application/json"
            onChange={(event) => void importBackup(event.target.files?.[0])}
          />
        </div>
      </div>
      {!writable && (
        <div className="scbp-tw-alert">
          <p>原记录尚未覆盖。</p>
          <button
            className="scbp-tw-button"
            onClick={() => rawRef.current && downloadJson(rawRef.current, '抽签原始记录.json')}
          >
            下载原始记录
          </button>
          <button
            className="scbp-tw-button"
            onClick={() => {
              if (window.confirm('启用后，新操作将替换原始记录。请确认已下载原始记录。')) {
                setWritable(true);
                setError('');
                setNotice('已启用新抽签记录，请重新填写名单。');
              }
            }}
          >
            启用新记录
          </button>
        </div>
      )}
      {error && (
        <div className="scbp-tw-alert scbp-tw-error" role="alert">
          {error}
          <button aria-label="关闭抽签错误" onClick={() => setError('')}>
            ×
          </button>
        </div>
      )}
      <section className="scbp-dws-card" hidden={drawView !== 'prepare'}>
        <div className="scbp-dws-step">
          <span>01</span>
          <div>
            <small>EVENT & RULES</small>
            <h3>赛事设置</h3>
          </div>
          {locked && (
            <b>
              <LockKeyhole size={14} />
              已锁定
            </b>
          )}
        </div>
        <fieldset disabled={!ready || !writable || locked}>
          <div className="scbp-dws-settings">
            <label htmlFor="draw-event-name">
              赛事名称
              <input
                id="draw-event-name"
                value={config.eventName}
                maxLength={80}
                onChange={(event) => changeDraft({ eventName: event.target.value })}
              />
            </label>
            <div className="scbp-dws-modes">
              {[
                { value: 'groups', title: '小组抽签', note: '随机分入A、B组，人数均衡' },
                { value: 'pairs', title: '首轮对阵', note: '随机配对，奇数队随机轮空' },
              ].map((mode) => (
                <label
                  className={config.mode === mode.value ? 'scbp-is-selected' : ''}
                  key={mode.value}
                >
                  <input
                    type="radio"
                    name="draw-mode"
                    value={mode.value}
                    checked={config.mode === mode.value}
                    onChange={() =>
                      changeDraft({ mode: mode.value as DrawConfig['mode'], seeds: [] })
                    }
                  />
                  <strong>{mode.title}</strong>
                  <small>{mode.note}</small>
                </label>
              ))}
            </div>
          </div>
        </fieldset>
        <div className="scbp-dws-seeds">
          <div className="scbp-dws-seed-heading">
            <button
              type="button"
              className="scbp-dws-seed-toggle"
              aria-expanded={seedPickerOpen}
              aria-controls="draw-seed-picker"
              onClick={() => setSeedPickerOpen((open) => !open)}
            >
              <Star size={16} />
              <strong>设置公开种子队</strong>
              <span>已选 {config.seeds.length}/2</span>
              <small>{seedPickerOpen ? '收起' : '点击展开'}</small>
            </button>
            {locked && (
              <button
                type="button"
                className="scbp-tw-button"
                disabled={!ready || !writable}
                onClick={() => {
                  setDrawView('history');
                  setRedrawing('edit');
                  setReason('');
                  setError('');
                }}
              >
                归档并修改种子
              </button>
            )}
          </div>
          <p>
            {locked
              ? '本轮名单与种子已锁定。需要调整时，先点击「归档并修改种子」，填写原因并确认；原结果会保留。'
              : config.mode === 'pairs'
                ? '首轮对阵不设置种子队；如需种子分组，展开后切换为「小组抽签」。'
                : '展开后直接点击队名选择或取消，最多2支；两支种子随机分入不同组，须在抽签前公开。'}
          </p>
          {config.seeds.length > 0 && (
            <p className="scbp-dws-selected-seeds">已选种子：{config.seeds.join('、')}</p>
          )}
          {seedPickerOpen && (
            <div id="draw-seed-picker">
              {config.mode === 'pairs' ? (
                <button
                  type="button"
                  className="scbp-tw-button"
                  disabled={!ready || !writable || locked}
                  onClick={() => {
                    if (changeDraft({ mode: 'groups', seeds: [] })) setSeedHint('');
                  }}
                >
                  切换为小组抽签并设置种子
                </button>
              ) : config.teams.length > 0 ? (
                <div className="scbp-dws-seed-options" role="group" aria-label="公开种子队选择">
                  {config.teams.map((team) => (
                    <button
                      type="button"
                      key={team}
                      aria-pressed={config.seeds.includes(team)}
                      disabled={!ready || !writable || locked}
                      onClick={() => toggleSeed(team)}
                    >
                      {config.seeds.includes(team) ? <Check size={15} /> : <Plus size={15} />}
                      <span>{team}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p>请先在下方添加球队或导入球队名单，再选择种子队。</p>
              )}
              <p className="scbp-dws-seed-hint" role="status" aria-live="polite">
                {seedHint ||
                  (locked
                    ? '当前种子设置只读，原抽签结果不会被直接修改。'
                    : '可以不设置种子队；点击已选队名可取消选择。')}
              </p>
            </div>
          )}
        </div>
      </section>
      <section className="scbp-dws-card" hidden={drawView !== 'prepare'}>
        <div className="scbp-dws-step">
          <span>02</span>
          <div>
            <small>TEAM ROSTER</small>
            <h3>球队名单</h3>
          </div>
          <b>{config.teams.length} 支球队</b>
        </div>
        <fieldset disabled={!ready || !writable || locked}>
          <div className="scbp-dws-roster-layout">
            <div>
              <div className="scbp-dws-add-team">
                <label className="scbp-dws-sr-only" htmlFor="draw-new-team">
                  添加球队名称
                </label>
                <input
                  id="draw-new-team"
                  value={newName}
                  maxLength={40}
                  placeholder="输入一支球队名称"
                  onChange={(event) => setNewName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      addTeam();
                    }
                  }}
                />
                <button className="scbp-tw-button" onClick={addTeam}>
                  <Plus size={15} />
                  添加
                </button>
              </div>
              <ol className="scbp-dws-team-list">
                {config.teams.map((team, index) => (
                  <li key={`${index}-${team}`}>
                    <span>{String(index + 1).padStart(2, '0')}</span>
                    {editing?.index === index ? (
                      <>
                        <input
                          aria-label={`修改${team}名称`}
                          value={editing.name}
                          maxLength={40}
                          onChange={(event) => setEditing({ index, name: event.target.value })}
                        />
                        <button aria-label="保存队名" onClick={renameTeam}>
                          <Check size={16} />
                        </button>
                        <button aria-label="取消修改队名" onClick={() => setEditing(null)}>
                          <X size={16} />
                        </button>
                      </>
                    ) : (
                      <>
                        <strong>{team}</strong>
                        {config.seeds.includes(team) && (
                          <Star size={13} className="scbp-dws-seed-star" />
                        )}
                        <button
                          aria-label={`修改${team}`}
                          onClick={() => setEditing({ index, name: team })}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          aria-label={`删除${team}`}
                          onClick={() => {
                            try {
                              replaceNames(book.draft.teams.filter((_, i) => i !== index));
                              setEditing(null);
                            } catch (e) {
                              setError((e as Error).message);
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ol>
              {!config.teams.length && (
                <p className="scbp-dws-placeholder">添加球队或批量粘贴名单</p>
              )}
            </div>
            <div className="scbp-dws-bulk">
              <label htmlFor="draw-bulk-teams">批量粘贴球队</label>
              <textarea
                id="draw-bulk-teams"
                rows={7}
                value={bulk}
                maxLength={1000}
                placeholder="每行一队，也支持逗号分隔"
                onChange={(event) => setBulk(event.target.value)}
              />
              <div>
                <button className="scbp-tw-button" onClick={() => importNames(splitNames(bulk))}>
                  用粘贴名单替换
                </button>
                <button className="scbp-tw-text-button" onClick={() => importNames(teamNames)}>
                  使用赛程页球队
                </button>
              </div>
              <small>支持2–16队，球队名称不可重复。小组抽签至少4队。</small>
            </div>
          </div>
        </fieldset>
        {locked && (
          <p className="scbp-dws-locked-note">
            <LockKeyhole size={14} />
            名单与种子已锁定，临时换队须归档本轮并说明原因。
          </p>
        )}
      </section>
      {drawView === 'prepare' && (
        <button
          className="scbp-tw-button scbp-tw-primary scbp-dws-go-stage"
          type="button"
          disabled={!ready}
          onClick={() => setDrawView('stage')}
        >
          前往舞台核对名单与规则
          <ArrowRight size={16} />
        </button>
      )}
      <section
        ref={stageRef}
        hidden={drawView !== 'stage' && !large}
        className={`scbp-dws-stage${large ? ' scbp-is-large' : ''}`}
        aria-label="抽签舞台"
      >
        <div className="scbp-dws-stage-top">
          <div className="scbp-dws-step">
            <span>03</span>
            <div>
              <small>LIVE REVEAL</small>
              <h3>抽签舞台</h3>
            </div>
          </div>
          <button
            className="scbp-dws-screen-button"
            onClick={() => (large ? closeLarge() : void showLarge())}
          >
            {large ? <X size={18} /> : <Expand size={18} />}
            {large ? '退出大屏' : '现场大屏'}
          </button>
        </div>
        <div className="scbp-dws-stage-event">{config.eventName || '篮球赛事抽签'}</div>
        <div className="scbp-dws-progress">
          <span>{locked ? (complete ? '全部揭晓' : '正在抽签') : '等待名单确认'}</span>
          <strong>
            {publicEntries.length}
            <small> / {config.teams.length}</small>
          </strong>
        </div>
        <div className="scbp-dws-progress-track">
          <i
            style={{
              width: `${config.teams.length ? (publicEntries.length / config.teams.length) * 100 : 0}%`,
            }}
          />
        </div>
        <div
          className="scbp-dws-reveal"
          aria-live="polite"
          key={active ? `${active.id}-${active.revealed}` : 'ready'}
        >
          {latest ? (
            <>
              <small>第 {publicEntries.length} 支揭晓</small>
              <h2>{latest.team}</h2>
              <strong>
                {config.mode === 'groups'
                  ? `${latest.group}组${config.seeds.includes(latest.team) ? ' · 公开种子队' : ''}`
                  : latest.bye
                    ? '随机轮空 · 首轮无需比赛'
                    : `第${latest.pair}场 · ${publicEntries.some((entry) => entry.team === latest.opponent) ? `对阵 ${latest.opponent}` : '对手待揭晓'}`}
              </strong>
            </>
          ) : (
            <>
              <Shuffle size={48} strokeWidth={1.2} />
              <h2>{locked ? '准备揭晓第一队' : '让每支球队，有自己的签位'}</h2>
              <p>
                {locked
                  ? '签位已生成并保存，刷新不会重新随机。'
                  : '名单与公开规则确认后，系统锁定本轮结果。'}
              </p>
            </>
          )}
        </div>
        <div className="scbp-dws-stage-rules">
          <span>
            <ShieldCheck size={14} />
            球队不重复、不遗漏
          </span>
          <span>
            {config.mode === 'groups'
              ? '两组人数相差不超过1支'
              : `${config.teams.length % 2 ? '随机1支轮空' : '无轮空'} · 随机配对`}
          </span>
          {config.seeds.length > 0 && <span>种子：{config.seeds.join('、')}</span>}
        </div>
        {!locked && !confirming && (
          <>
            <button
              className="scbp-dws-start"
              disabled={!ready || !writable || !!editing || issues.length > 0}
              onClick={() => {
                setConfirming(true);
                setAgreed(false);
              }}
            >
              <LockKeyhole size={16} />
              确认名单，开始抽签
              <ArrowRight size={17} />
            </button>
            {issues.length > 0 && <p className="scbp-dws-stage-note">{issues[0]}</p>}
          </>
        )}
        {confirming && !locked && (
          <div className="scbp-dws-confirm">
            <h4>开始前，请各队领队共同确认</h4>
            <p>
              {book.draft.eventName} · {book.draft.teams.length}队 ·{' '}
              {book.draft.mode === 'groups' ? 'A、B两组' : '首轮随机配对'}
            </p>
            <p>名单：{book.draft.teams.join('、')}</p>
            <p>
              种子：{book.draft.seeds.join('、') || '不设置种子队'}
              {book.draft.mode === 'groups' && book.draft.seeds.length === 2
                ? '（分入不同组）'
                : ''}
            </p>
            <label>
              <input
                type="checkbox"
                checked={agreed}
                onChange={(event) => setAgreed(event.target.checked)}
              />
              名单及规则已公开确认，锁定后不临时换队
            </label>
            <div>
              <button className="scbp-dws-start" disabled={!agreed} onClick={lockDraw}>
                确认锁定并开始
              </button>
              <button className="scbp-dws-light-button" onClick={() => setConfirming(false)}>
                返回修改
              </button>
            </div>
          </div>
        )}
        {locked && (
          <div className="scbp-dws-reveal-buttons">
            <button
              className="scbp-dws-start"
              disabled={complete || !writable}
              onClick={() => reveal()}
            >
              <Shuffle size={18} />
              {complete ? '抽签已完成' : '抽下一队'}
            </button>
            <button
              className="scbp-dws-light-button"
              disabled={complete || !writable}
              onClick={() => reveal(true)}
            >
              一键揭晓
            </button>
          </div>
        )}
        {error && (locked || confirming) && (
          <p className="scbp-dws-stage-error" role="alert">
            {error}
          </p>
        )}
        {active && <div className="scbp-dws-stage-board">{resultBoard(active)}</div>}
        {active && (
          <p className="scbp-dws-stage-note">
            本轮编号 {active.id} · 锁定于 {localTime(active.createdAt)}
          </p>
        )}
      </section>
      <section className="scbp-dws-card" hidden={drawView !== 'history'}>
        <div className="scbp-dws-step">
          <span>04</span>
          <div>
            <small>RESULTS & RECORDS</small>
            <h3>结果展示</h3>
          </div>
          {complete && (
            <b>
              <Check size={14} />
              全部完成
            </b>
          )}
        </div>
        {active ? (
          <>
            {resultBoard(active)}
            <div className="scbp-dws-share">
              <div className="scbp-dws-share-buttons">
                <button
                  className="scbp-tw-button scbp-tw-primary"
                  disabled={!active.revealed}
                  onClick={() => void copyResult()}
                >
                  <ClipboardCopy size={15} />
                  复制文字
                </button>
                <button
                  className="scbp-tw-button"
                  disabled={!complete || sharing}
                  onClick={async () => {
                    setSharing(true);
                    setShareStatus('正在生成结果图…');
                    try {
                      await downloadDrawImage(active);
                      setShareStatus('结果图片已生成并开始下载。');
                    } catch (e) {
                      setShareStatus((e as Error).message);
                    } finally {
                      setSharing(false);
                    }
                  }}
                >
                  <Download size={15} />
                  {sharing ? '生成图片中…' : '下载结果图片'}
                </button>
                {config.mode === 'groups' && (
                  <button
                    className="scbp-tw-button"
                    disabled={!complete}
                    onClick={() => {
                      try {
                        onApplyGroups(active);
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    用此分组生成赛程
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>
              <p role="status" aria-live="polite">
                {shareStatus ||
                  (!complete
                    ? '完整图片和赛程分组将在全部揭晓后开放。'
                    : '分享的是本轮已锁定结果；下方可导出备份留存。')}
              </p>
              <label htmlFor="draw-result-text">抽签结果文字（仅含已揭晓球队）</label>
              <textarea
                id="draw-result-text"
                ref={textRef}
                value={resultText}
                readOnly
                rows={6}
                onFocus={(event) => event.currentTarget.select()}
              />
              <button className="scbp-tw-text-button" onClick={selectResult}>
                全选文字
              </button>
            </div>
            <div className="scbp-dws-redraw-actions">
              <button
                className="scbp-tw-button"
                disabled={!writable}
                onClick={() => {
                  setDrawView('history');
                  setRedrawing('redraw');
                  setReason('');
                  setError('');
                }}
              >
                <Shuffle size={15} />
                重新抽签
              </button>
              <button
                className="scbp-tw-text-button"
                disabled={!writable}
                onClick={() => {
                  setDrawView('history');
                  setRedrawing('edit');
                  setReason('');
                  setError('');
                }}
              >
                归档本轮并修改名单
              </button>
            </div>
          </>
        ) : (
          <p className="scbp-dws-placeholder">名单确认并开始抽签后，结果会在这里逐队出现。</p>
        )}
        {redrawing && (
          <form
            ref={redrawRef}
            className="scbp-dws-redraw-form"
            onSubmit={(event) => {
              event.preventDefault();
              restart();
            }}
          >
            <h4>{redrawing === 'redraw' ? '说明原因，再重新抽签' : '归档原结果，再修改名单'}</h4>
            <p>
              旧轮次、已揭晓结果及本次原因会继续保留。
              {redrawing === 'redraw'
                ? '新一轮使用相同名单和规则。'
                : '修改后的名单须重新公开确认。'}
            </p>
            <label htmlFor="draw-redraw-reason">
              原因
              <textarea
                id="draw-redraw-reason"
                required
                maxLength={200}
                rows={2}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="例如：某队退出，经所有领队确认重新抽签"
              />
            </label>
            <div>
              <button
                className="scbp-tw-button scbp-tw-primary"
                type="submit"
                disabled={!reason.trim()}
              >
                确认并保留原记录
              </button>
              <button className="scbp-tw-button" type="button" onClick={() => setRedrawing(null)}>
                取消
              </button>
            </div>
          </form>
        )}
        <div className="scbp-dws-history">
          <h4>
            <History size={16} />
            抽签历史 <span>{book.rounds.length}轮</span>
          </h4>
          {book.rounds
            .slice()
            .reverse()
            .map((round, index) => (
              <details key={round.id}>
                <summary>
                  <strong>
                    第{book.rounds.length - index}轮 · {round.config.eventName}
                  </strong>
                  <span>
                    {round.closedAt
                      ? '已归档'
                      : round.revealed === round.entries.length
                        ? '已完成'
                        : `已揭晓 ${round.revealed}/${round.entries.length}`}{' '}
                    · {localTime(round.createdAt)}
                  </span>
                </summary>
                {round.redrawReason && (
                  <p>
                    <b>重抽／修改原因：</b>
                    {round.redrawReason}
                    <small> · {localTime(round.closedAt!)}</small>
                  </p>
                )}
                <pre>{drawText(round)}</pre>
              </details>
            ))}
          {!book.rounds.length && <p>开始抽签后自动保留轮次记录。</p>}
        </div>
        <p className="scbp-dws-storage-note">
          当前为本机现场抽签，记录只保存在此浏览器。建议公开操作并下载备份；换设备请导入记录，网页链接不会同步本机结果。
        </p>
      </section>
    </div>
  );
}
