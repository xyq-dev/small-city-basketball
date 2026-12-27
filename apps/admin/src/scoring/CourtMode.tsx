import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CirclePlus,
  Clock3,
  History,
  Keyboard,
  LockKeyhole,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  TimerReset,
  Undo2,
} from 'lucide-react';
import type {
  ScoreSnapshot,
  ScoringCommandPayload,
  ScoringEventData,
  ScoringSide,
  ScoringStatKind,
} from '@small-city-basketball/contracts';
import type { useWorkbench } from './useWorkbench';
import { activeStats, ClockDialog, CorrectionDialog } from './Dialogs';
import { PlayerSelector } from './PlayerStatistics';
import { clockLabel } from './clock';
import './court-mode.css';

type Editor = { version: number } & (
  | { type: 'clock' | 'add' }
  | { type: 'edit'; mode: 'REPLACE_STAT' | 'VOID_STAT'; event: ScoringEventData }
);
type CourtProps = {
  model: ReturnType<typeof useWorkbench>;
  snapshot: ScoreSnapshot;
  remaining: number;
  hasControl: boolean;
  blocked: boolean;
  record: boolean;
  correct: boolean;
  selectedPlayers: Record<ScoringSide, string>;
  onSelect: (side: ScoringSide, memberId: string) => void;
  onStat: (side: ScoringSide, kind: ScoringStatKind, value: number) => Promise<void>;
  onExit: () => void;
};

function periodName(period: number, regulation: number) {
  return period > regulation ? '加时 ' + (period - regulation) : '第 ' + period + ' 节';
}

export function CourtMode({
  model,
  snapshot,
  remaining,
  hasControl,
  blocked,
  record,
  correct,
  selectedPlayers,
  onSelect,
  onStat,
  onExit,
}: CourtProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [keys, setKeys] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    if (!hasControl || !model.online) setKeys(false);
  }, [hasControl, model.online]);

  const { workbench: wb, events } = model.data!;
  const { rules, clock, totals, version } = snapshot;
  const ready = wb.match.status === 'READY';
  const live =
    wb.match.status === 'LIVE' && snapshot.status === 'LIVE' && version === wb.match.version;
  const canScore = record && live;
  // The snapshot and paged event feed are read separately. Never choose an
  // older "last basket" if either read has overtaken the other.
  const lastSeq = useMemo(() => events.reduce((n, event) => Math.max(n, event.seq), 0), [events]);
  const aligned = lastSeq === snapshot.lastEventSeq && version === wb.match.version;
  const canEdit = correct && live && aligned;
  const recent = useMemo(() => activeStats(events).sort((a, b) => b.seq - a.seq), [events]);
  const lastScore = recent.find((event) => event.payload.kind === 'SCORE');
  const finalPeriod = clock.period >= rules.regulationPeriods;
  const overtime =
    finalPeriod && rules.tiePolicy === 'OVERTIME' && totals.home.score === totals.away.score;
  const atZero = !clock.running && remaining === 0;
  const editableClock = canScore && !atZero;
  const status = !model.online
    ? '网络已断开'
    : model.stale
      ? '等待同步'
      : hasControl
        ? '本页记分中'
        : wb.lease.held
          ? '其他页面记分中'
          : '只读预览';

  function edit(event: ScoringEventData, mode: 'REPLACE_STAT' | 'VOID_STAT') {
    if (canEdit) setEditor({ type: 'edit', event, mode, version });
  }
  function toggleClock() {
    if (editableClock)
      void model.send({ type: clock.running ? 'CLOCK_PAUSE' : 'CLOCK_START', payload: {} }, true);
  }
  // Submitting disables the clicked button, which moves focus back to body in Chromium.
  const shortcut = useEffectEvent((e: KeyboardEvent) => {
    if (
      !keys ||
      window.innerWidth <= 850 ||
      editor ||
      !canScore ||
      e.isComposing ||
      e.defaultPrevented ||
      !(e.target instanceof HTMLElement) ||
      (e.target !== document.body && !ref.current?.contains(e.target)) ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.target.closest('select, input, textarea, [contenteditable]')
    )
      return;
    if (!['1', '2', '3', '7', '8', '9', 't', 'T'].includes(e.key)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.key.toLowerCase() === 't') return toggleClock();
    const point = rules.allowedScoreValues.find(
      (n) => String(n) === e.key || String(n + 6) === e.key,
    );
    if (point) void onStat(Number(e.key) < 4 ? 'HOME' : 'AWAY', 'SCORE', point);
  });
  useEffect(() => {
    if (!keys) return;
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [keys]);
  const changed = editor && (editor.version !== version || version !== wb.match.version);
  const editorProps = {
    snapshot,
    busy: model.busy,
    disabled: Boolean(changed) || (editor?.type === 'clock' ? !canScore : !canEdit),
    error: changed
      ? '比赛记录已变化，请关闭后重新核对。'
      : !model.online || !hasControl
        ? '记分控制不可用，请重新核对本场权限。'
        : model.error,
    onSubmit: (command: ScoringCommandPayload) => {
      if (!editor || changed || (editor.type === 'clock' ? !canScore : !canEdit))
        return Promise.resolve(false);
      return model.send(command, true, editor.version);
    },
    onClose: () => setEditor(null),
  };

  function team(side: ScoringSide) {
    const home = side === 'HOME',
      label = home ? '主队' : '客队',
      key = home ? 'home' : 'away';
    const total = totals[key];
    return (
      <section className={'court-team court-' + key} aria-label={label}>
        <div className="court-side">
          <span>{label}</span>
          <h2>{snapshot[key].teamName}</h2>
        </div>
        <strong className="court-total" aria-label={label + '比分'}>
          {total.score}
        </strong>
        <div className="court-counts">
          <span>
            犯规 <b>{total.fouls}</b>
          </span>
          <span>
            暂停 <b>{total.timeouts}</b>
          </span>
        </div>
        {snapshot.playerStatistics && (
          <PlayerSelector
            label={label + '球员归属'}
            players={wb.playerRoster[key]}
            value={selectedPlayers[side]}
            disabled={!canScore}
            onChange={(id) => onSelect(side, id)}
          />
        )}
        <div className="court-points">
          {rules.allowedScoreValues.map((value) => (
            <button
              key={value}
              disabled={!canScore}
              aria-label={label + '加' + value + '分'}
              onClick={() => void onStat(side, 'SCORE', value)}
            >
              +{value}
              {keys && <kbd>{home ? value : value + 6}</kbd>}
            </button>
          ))}
        </div>
        <div className="court-secondary">
          <button
            disabled={!canScore}
            aria-label={label + '犯规加1'}
            onClick={() => void onStat(side, 'FOUL', 1)}
          >
            犯规 +1
          </button>
          <button
            disabled={!canScore}
            aria-label={label + '暂停加1'}
            onClick={() => void onStat(side, 'TIMEOUT', 1)}
          >
            暂停 +1
          </button>
        </div>
      </section>
    );
  }
  return (
    <dialog
      aria-label="现场记分台"
      className="court-mode"
      ref={ref}
      onKeyDownCapture={(e) => {
        if (editor && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (!model.busy) setEditor(null);
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!model.busy) {
          if (editor) setEditor(null);
          else onExit();
        }
      }}
    >
      <div className="court-content" inert={Boolean(editor)}>
        <div className="court-header">
          <div className="court-id">
            <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <circle cx="18" cy="18" r="17" fill="#ff783f" />
              <g stroke="#182f4a" strokeWidth="1.8" transform="rotate(-32 18 18)">
                <path d="M1 18h34M18 1v34M6 6Q20 18 6 30M30 6Q16 18 30 30" />
              </g>
            </svg>
            <div>
              <h1>现场记分台</h1>
              <span>
                {wb.event.name} · {wb.match.courtName}
              </span>
            </div>
          </div>
          <div className="court-tools">
            <button
              aria-pressed={keys}
              className="court-keys"
              disabled={!hasControl || !live || !model.online}
              onClick={() => setKeys(!keys)}
            >
              <Keyboard size={18} />
              快捷键{keys ? '开' : '关'}
            </button>
            <button disabled={model.busy} onClick={onExit}>
              <ArrowLeft size={17} />
              退出现场模式
            </button>
          </div>
        </div>
        <div className="court-strip">
          <div role="status" className="court-state">
            <span className={hasControl && model.online && !model.stale ? 'court-ok' : ''}>
              {hasControl ? <ShieldCheck size={17} /> : <LockKeyhole size={16} />}
              {status}
            </span>
            <span>{model.busy ? '正在处理…' : '数据版本 ' + version}</span>
          </div>
          <div className="court-tools">
            <button disabled={model.busy || !model.online} onClick={() => void model.refresh()}>
              <RefreshCw size={15} />
              刷新
            </button>
            {hasControl ? (
              <button disabled={blocked} onClick={() => void model.release()}>
                释放控制权
              </button>
            ) : wb.capabilities.canAcquireControl ? (
              <button
                className="court-get"
                disabled={blocked || wb.lease.held}
                onClick={() => void model.acquire()}
              >
                取得记分控制权
              </button>
            ) : (
              <span>无本场记分授权</span>
            )}
          </div>
        </div>
        {(!model.online || model.error || model.stale || !aligned) && (
          <div role="alert" className="court-alert">
            {!model.online
              ? '已停止写入，显示上次数据。断网不会暂停比赛时钟。'
              : model.error ||
                (model.stale ? '正在核对最新比分…' : '记录与比分正在同步，暂不可更正。')}
          </div>
        )}
        <div className="court-grid">
          {team('HOME')}
          <section className="court-timer" aria-label="比赛计时">
            <span className="court-period">
              {periodName(clock.period, rules.regulationPeriods)}
            </span>
            <strong aria-label="比赛剩余时间">{clockLabel(remaining)}</strong>
            <span className={'court-running' + (clock.running ? ' is-live' : '')}>
              <Clock3 size={15} />
              {ready
                ? '等待开赛'
                : !remaining && clock.running
                  ? '已到零，请暂停'
                  : clock.running
                    ? '计时中'
                    : '已暂停'}
            </span>
            {ready ? (
              <button
                className="court-start"
                disabled={!hasControl || blocked || !wb.capabilities.canAcquireControl}
                onClick={() =>
                  void model.send(
                    { type: 'START_MATCH', payload: { expectedEventVersion: wb.event.version } },
                    true,
                  )
                }
              >
                <Play size={20} />
                开始比赛
              </button>
            ) : (
              <button className="court-start" disabled={!editableClock} onClick={toggleClock}>
                {clock.running ? (
                  <Pause size={21} fill="currentColor" />
                ) : (
                  <Play size={21} fill="currentColor" />
                )}
                {clock.running ? '暂停时钟' : '启动时钟'}
                {keys && <kbd>T</kbd>}
              </button>
            )}
            <div className="court-secondary">
              <button disabled={!canScore} onClick={() => setEditor({ type: 'clock', version })}>
                <TimerReset size={17} />
                校时
              </button>
              {finalPeriod && !overtime ? (
                <button disabled={model.busy || !atZero} onClick={onExit}>
                  返回结算
                </button>
              ) : (
                <button
                  disabled={!canScore || !atZero}
                  onClick={() =>
                    void model.send(
                      { type: overtime ? 'START_OVERTIME' : 'NEXT_PERIOD', payload: {} },
                      true,
                    )
                  }
                >
                  <SkipForward size={16} />
                  {overtime ? '加时' : '下一节'}
                </button>
              )}
            </div>
          </section>
          {team('AWAY')}
        </div>
        <div className="court-lower">
          <section className="court-card">
            <div className="court-title">
              <h2>
                <History size={19} />
                最近记录
              </h2>
              <div className="court-tools">
                <button
                  disabled={!canEdit || !lastScore}
                  onClick={() => lastScore && edit(lastScore, 'VOID_STAT')}
                >
                  <Undo2 size={16} />
                  撤销上次得分
                </button>
                <button disabled={!canEdit} onClick={() => setEditor({ type: 'add', version })}>
                  <CirclePlus size={16} />
                  补录
                </button>
              </div>
            </div>
            {!recent.length && <p>暂无有效统计记录</p>}
            {recent.slice(0, 3).map((event) => {
              const { side, period, value, kind, memberId } = event.payload;
              const k = side === 'HOME' ? 'home' : 'away';
              const player = wb.playerRoster?.[k]?.find((p) => p.memberId === memberId);
              return (
                <div className={'court-row court-' + k} key={event.id}>
                  <span>#{event.seq}</span>
                  <span>{periodName(Number(period), rules.regulationPeriods)}</span>
                  <b>
                    {snapshot[k].teamName}
                    {player && ' · ' + player.jerseyNo + '号'}
                  </b>
                  <strong>
                    {kind === 'SCORE' ? '得分' : kind === 'FOUL' ? '犯规' : '暂停'} +{String(value)}
                  </strong>
                  <button disabled={!canEdit} onClick={() => edit(event, 'REPLACE_STAT')}>
                    {kind === 'SCORE' ? '改分' : '更正'}
                  </button>
                </div>
              );
            })}
          </section>
          <section className="court-card">
            <div className="court-title">
              <h2>各节比分</h2>
              <span>分差 {Math.abs(totals.home.score - totals.away.score)}</span>
            </div>
            <div className="court-scroll">
              <table>
                <thead>
                  <tr>
                    <th>球队</th>
                    {snapshot.periods.map((p) => (
                      <th key={p.period}>
                        {p.period > rules.regulationPeriods
                          ? 'OT' + (p.period - rules.regulationPeriods)
                          : 'Q' + p.period}
                      </th>
                    ))}
                    <th>总分</th>
                  </tr>
                </thead>
                <tbody>
                  {(['home', 'away'] as const).map((k) => (
                    <tr key={k} className={'court-' + k}>
                      <th scope="row">{snapshot[k].teamName}</th>
                      {snapshot.periods.map((p) => (
                        <td key={p.period}>{p[k].score}</td>
                      ))}
                      <td>{totals[k].score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <div className="court-foot">
          {keys ? '按对应数字加分，T 键启停时钟。' : '球队暂停只记次数，停表请点「暂停时钟」。'}{' '}
          退出现场模式会保留本页控制权，换设备请先释放。
        </div>
      </div>
      {editor?.type === 'clock' && <ClockDialog {...editorProps} useMinutes />}
      {editor && editor.type !== 'clock' && (
        <CorrectionDialog
          {...editorProps}
          playerRoster={wb.playerRoster}
          events={events}
          initialEdit={editor.type === 'edit' ? editor : undefined}
        />
      )}
    </dialog>
  );
}
