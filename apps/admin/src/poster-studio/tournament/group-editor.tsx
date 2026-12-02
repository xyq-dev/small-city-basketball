import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { moveGroupTeam, shiftGroupTeam, type GroupArrangement } from '../lib/tournament-groups';

type GroupEditorProps = {
  names: string[];
  groupA: string[];
  onChange: (names: string[], groupA: string[]) => void;
};

export default function GroupEditor({ names, groupA, onChange }: GroupEditorProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const dragSource = useRef<string | null>(null);
  const pendingDrop = useRef<{ commit: () => void; timer: number } | null>(null);
  const latestSignature = useRef('');
  latestSignature.current = JSON.stringify([names, groupA]);
  const active = selected !== null && names.includes(selected) ? selected : null;

  function cancelPendingDrop() {
    if (pendingDrop.current) window.clearTimeout(pendingDrop.current.timer);
    pendingDrop.current = null;
  }

  useEffect(
    () => () => {
      if (pendingDrop.current) window.clearTimeout(pendingDrop.current.timer);
      pendingDrop.current = null;
    },
    [],
  );

  function finishDrag() {
    dragSource.current = null;
    setDragging(null);
    setOver(null);
  }

  function commit(next: GroupArrangement, source: string) {
    const group = next.groupA.includes(source) ? 'A' : 'B';
    const members = next.names.filter((name) => next.groupA.includes(name) === (group === 'A'));
    onChange(next.names, next.groupA);
    setSelected(null);
    setStatus(`${source}已调整到${group}组第${members.indexOf(source) + 1}位。`);
  }

  function move(source: string, target: string) {
    cancelPendingDrop();
    if (source === target) {
      setSelected(null);
      setStatus('已取消选择。');
      return;
    }
    try {
      commit(moveGroupTeam(names, groupA, source, target), source);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '调整失败，请检查球队名单。');
    }
  }

  function shift(name: string, direction: -1 | 1) {
    cancelPendingDrop();
    try {
      commit(shiftGroupTeam(names, groupA, name, direction), name);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '调整失败，请检查球队名单。');
    }
  }

  return (
    <div className="scbp-tw-team-order">
      <p className="scbp-tw-team-order-guide">
        拖动调整组内顺序，跨组拖到另一支球队可互换。手机也可先点球队，再点目标；序号仅代表名单顺序，不是积分排名。
      </p>
      {active && (
        <div className="scbp-tw-team-order-selection">
          <span>
            已选 <strong>{active}</strong>，请点目标球队
          </span>
          <button
            type="button"
            onClick={() => {
              cancelPendingDrop();
              setSelected(null);
              setStatus('已取消选择。');
            }}
          >
            取消
          </button>
        </div>
      )}
      <div className="scbp-tw-team-order-columns">
        {(['A', 'B'] as const).map((group) => {
          const members = names.filter((name) => groupA.includes(name) === (group === 'A'));
          return (
            <section
              key={group}
              className={`scbp-tw-team-order-group scbp-group-${group.toLowerCase()}`}
              aria-label={`${group}组名单顺序`}
            >
              <div className="scbp-tw-team-order-heading">
                <strong>{group}组</strong>
                <span>{members.length}队</span>
              </div>
              <ol>
                {members.map((name, index) => (
                  <li
                    key={name}
                    data-team-name={name}
                    className={`${active === name ? 'scbp-is-selected ' : ''}${dragging === name ? 'scbp-is-dragging ' : ''}${over === name ? 'scbp-is-over' : ''}`}
                    draggable
                    onDragStart={(event) => {
                      cancelPendingDrop();
                      if ((event.target as HTMLElement).closest('[data-order-arrow]')) {
                        event.preventDefault();
                        return;
                      }
                      dragSource.current = name;
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('application/x-yuwang-group-team', name);
                      event.dataTransfer.setData('text/plain', name);
                      setSelected(null);
                      setDragging(name);
                      setOver(null);
                    }}
                    onDragOver={(event) => {
                      if (!dragSource.current || dragSource.current === name) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      setOver(name);
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                        setOver((current) => (current === name ? null : current));
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      const source = dragSource.current;
                      finishDrag();
                      if (!source || source === name) return;
                      cancelPendingDrop();
                      const signature = latestSignature.current;
                      // Keep the source row mounted while the browser finishes native drag cleanup.
                      const commitDrop = () => {
                        if (pendingDrop.current?.commit !== commitDrop) return;
                        pendingDrop.current = null;
                        if (latestSignature.current === signature) move(source, name);
                      };
                      pendingDrop.current = {
                        commit: commitDrop,
                        timer: window.setTimeout(commitDrop, 0),
                      };
                    }}
                    onDragEnd={() => {
                      if (!dragSource.current || dragSource.current === name) finishDrag();
                    }}
                  >
                    <button
                      type="button"
                      className="scbp-tw-team-order-name"
                      aria-pressed={active === name}
                      aria-label={`${name}，${group}组第${index + 1}位，${active ? (active === name ? '取消选择' : `调整${active}到这里`) : '选择后点击目标球队调整'}`}
                      onClick={() => {
                        cancelPendingDrop();
                        if (active) move(active, name);
                        else {
                          setSelected(name);
                          setStatus(`已选${name}，点击同组球队可调整顺序，点击另一组球队可互换。`);
                        }
                      }}
                    >
                      <GripVertical size={13} aria-hidden="true" />
                      <span className="scbp-tw-team-order-index">{index + 1}</span>
                      <span>{name}</span>
                    </button>
                    <div className="scbp-tw-team-order-arrows">
                      <button
                        type="button"
                        data-order-arrow
                        aria-label={`${name}上移`}
                        title="上移一位"
                        disabled={index === 0}
                        onClick={() => shift(name, -1)}
                      >
                        <ArrowUp size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        data-order-arrow
                        aria-label={`${name}下移`}
                        title="下移一位"
                        disabled={index === members.length - 1}
                        onClick={() => shift(name, 1)}
                      >
                        <ArrowDown size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
              {!members.length && <p className="scbp-tw-team-order-empty">暂无球队</p>}
            </section>
          );
        })}
      </div>
      <p className="scbp-tw-team-order-status" role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
