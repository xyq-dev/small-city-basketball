import type {
  GroupKnockoutProjection,
  PublicGroupKnockoutData,
} from '@small-city-basketball/contracts';
import { Bracket, PublicBracket } from '../knockout/Bracket';
import { RuleSummary, StandingsTable } from '../viewing/StandingsTable';

export function GroupTables({ competition }: { competition: GroupKnockoutProjection }) {
  const isPlayin = competition.advancementMode === 'GROUP_PLAYIN_TOP16';
  return (
    <>
      <div className="view-note">
        <p>
          {isPlayin
            ? `${competition.groupCount}组组内单循环 · 每组第1名直通十六强，第2/3名进入交叉附加淘汰赛，第4名淘汰 · 平分加时。影响第1–3名归属的同分须先完成独立保存的抽签。`
            : `${competition.groupCount}组组内单循环 · 每组前二晋级 · 平分加时。积分与已锁定细则仍同分时，晋级顺序由独立保存的抽签决定；不跨组比较第三名。`}
        </p>
      </div>
      {competition.groups.map((group) => (
        <div key={group.groupKey}>
          <StandingsTable data={group.standings} title={`${group.label} · 组内积分`} />
          <section className="panel view-panel" aria-label={`${group.label}晋级状态`}>
            {group.qualifiedEntryIds ? (
              <p>
                小组晋级顺序：
                {group.qualifiedEntryIds
                  .map(
                    (entryId) =>
                      group.participants.find((p) => p.entryId === entryId)?.teamName ??
                      '冻结参赛队',
                  )
                  .join(' → ')}
              </p>
            ) : (
              <p>
                {group.unresolvedTieEntryIds.length
                  ? '晋级顺序存在同分，须先独立保存抽签。'
                  : '等待全部组赛有效独立确认或行政裁定。'}
              </p>
            )}
            {group.draw && (
              <details>
                <summary>已保存的同分抽签记录</summary>
                <p>
                  {group.draw.orderedEntryIds
                    .map(
                      (id) =>
                        group.participants.find((p) => p.entryId === id)?.teamName ?? '冻结参赛队',
                    )
                    .join(' → ')}
                </p>
                <p>{group.draw.reason}</p>
                <p>
                  {new Date(group.draw.createdAt).toLocaleString('zh-CN', {
                    timeZone: 'Asia/Shanghai',
                  })}{' '}
                  · 中国标准时间
                </p>
              </details>
            )}
          </section>
        </div>
      ))}
      {competition.playinSlots && competition.playinSlots.length > 0 && (
        <section className="panel view-panel" aria-label="十六强附加淘汰赛">
          <h2>第二阶段 · 十六强附加淘汰赛（{competition.playinSlots.length} 场）</h2>
          <ol className="ko-placements">
            {competition.playinSlots.map((slot) => (
              <li key={slot.slotCode}>
                <strong>
                  {slot.slotCode} ·{' '}
                  {new Date(slot.startsAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                </strong>
                <span>
                  {slot.homeTeam?.teamName ?? slot.homeSourceLabel} VS{' '}
                  {slot.awayTeam?.teamName ?? slot.awaySourceLabel} · {slot.courtName} ·{' '}
                  {slot.status === 'FINAL'
                    ? `已确认${slot.winner ? `（胜队：${slot.winner.teamName}）` : ''}`
                    : slot.status === 'PUBLISHED'
                      ? '已绑定球队'
                      : slot.status === 'READY'
                        ? '待发布'
                        : slot.status === 'TIE_BREAK_REQUIRED'
                          ? '小组同分待抽签'
                          : '待定占位'}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {competition.roundOf16 && competition.roundOf16.qualifiedTeams.length > 0 && (
        <section className="panel view-panel" aria-label="正式十六强名单">
          <h2>正式十六强名单（{competition.roundOf16.qualifiedTeams.length} 支）</h2>
          <ol className="ko-placements">
            {competition.roundOf16.qualifiedTeams.map((q, idx) => (
              <li key={q.entryId}>
                <strong>
                  第 {idx + 1} 席 · {q.teamName}
                </strong>
                <span>{q.sourceLabel}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {competition.bracket && (
        <Bracket
          bracket={competition.bracket}
          participants={competition.groups.flatMap((g) => g.participants)}
          hidePlacements
        />
      )}
      <GroupPlacements complete={competition.isComplete} rows={competition.placements} />
    </>
  );
}

function GroupPlacements({
  complete,
  rows,
}: {
  complete: boolean;
  rows: {
    entryId: string;
    teamName: string;
    groupKey: string;
    groupRank: number | null;
    stage: 'KNOCKOUT' | 'GROUP_ELIMINATED';
    rank: number | null;
    tied: boolean;
  }[];
}) {
  return (
    <section className="panel view-panel" aria-label="分组淘汰最终名次">
      <h2>最终名次与小组出局</h2>
      <p>淘汰阶段不设三四名赛，同轮淘汰者共享名次；小组出局仅列本组名次，不推算跨组总排名。</p>
      {complete ? (
        <ol className="ko-placements">
          {rows.map((row) => (
            <li key={row.entryId}>
              <strong>
                {row.stage === 'GROUP_ELIMINATED'
                  ? '小组出局'
                  : `${row.tied ? '并列' : ''}第${row.rank}名`}
              </strong>
              <span>
                {row.teamName} · {row.groupKey}组
                {row.groupRank === null ? '' : `第${row.groupRank}名`}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p>本届尚未全部决出，最终名次未产生。</p>
      )}
    </section>
  );
}

export function PublicGroupTables({ data }: { data: PublicGroupKnockoutData }) {
  const isPlayin = data.advancementMode === 'GROUP_PLAYIN_TOP16';
  return (
    <>
      <div className="view-note">
        <p>
          {isPlayin
            ? `${data.groupCount}组组内单循环 · 每组第1名直通十六强，第2/3名进入交叉附加淘汰赛，第4名淘汰；平分均进入加时。影响第1–3名归属的同分须完成独立抽签。`
            : `${data.groupCount}组组内单循环，每组前二晋级；组内赛及淘汰赛平分均进入加时。晋级顺序同分时须完成独立抽签，不跨组比较第三名。`}
        </p>
      </div>
      {data.groups.map((group) => (
        <div key={group.groupKey}>
          <StandingsTable
            title={`${group.label} · 组内积分`}
            data={{
              publicEventId: data.publicEventId,
              sourceHash: data.sourceHash,
              asOf: data.asOf,
              rules: data.rules,
              ...(group.resolvedMatchCount !== undefined
                ? {
                    resolvedMatchCount: group.resolvedMatchCount,
                    adjudicatedMatchCount: group.adjudicatedMatchCount,
                    cancelledMatchCount: group.cancelledMatchCount,
                  }
                : {}),
              confirmedMatchCount: group.confirmedMatchCount,
              totalMatchCount: group.totalMatchCount,
              isComplete: group.isComplete,
              hasSharedRanks: group.rows.some((r) => r.tied),
              rows: group.rows,
            }}
          />
          <section className="panel view-panel" aria-label={`${group.label}公开晋级状态`}>
            {group.qualified.length ? (
              <p>小组晋级顺序：{group.qualified.map((t) => t.teamName).join(' → ')}</p>
            ) : (
              <p>
                {group.tieBreakRequired
                  ? '晋级顺序同分，等待独立抽签。'
                  : '等待全部组赛有效独立确认或行政裁定。'}
              </p>
            )}
            {group.tieDrawApplied && <p>已应用独立保存的同分抽签。</p>}
          </section>
        </div>
      ))}
      <section className="panel view-panel">
        <h2>已锁定的组内积分规则</h2>
        <RuleSummary rules={data.rules} />
        <p>以上积分细则仍同分且影响晋级顺序时，须完成独立保存的抽签。</p>
      </section>
      {data.playinSlots && data.playinSlots.length > 0 && (
        <section className="panel view-panel" aria-label="公开十六强附加淘汰赛">
          <h2>十六强附加淘汰赛（{data.playinSlots.length} 场）</h2>
          <ol className="ko-placements">
            {data.playinSlots.map((slot) => (
              <li key={slot.slotCode}>
                <strong>
                  {slot.slotCode} ·{' '}
                  {new Date(slot.startsAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                </strong>
                <span>
                  {slot.home ? slot.home.teamName : slot.homeSourceLabel}{' '}
                  {slot.score ? `${slot.score.home} : ${slot.score.away}` : 'VS'}{' '}
                  {slot.away ? slot.away.teamName : slot.awaySourceLabel} · {slot.courtName}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {data.roundOf16 && data.roundOf16.qualifiedTeams.length > 0 && (
        <section className="panel view-panel" aria-label="公开十六强名单">
          <h2>正式十六强名单（{data.roundOf16.qualifiedTeams.length} 支）</h2>
          <ol className="ko-placements">
            {data.roundOf16.qualifiedTeams.map((q, idx) => (
              <li key={q.team.teamKey}>
                <strong>
                  第 {idx + 1} 席 · {q.team.teamName}
                </strong>
                <span>{q.sourceLabel}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {data.bracket ? (
        <PublicBracket data={data.bracket} groupStage />
      ) : (
        <section className="panel view-panel">
          <h2>淘汰阶段尚未发布</h2>
          <p>全部组赛有效独立确认、晋级顺序确定后，由主办方显式发布固定交叉首轮。</p>
        </section>
      )}
      <GroupPlacements
        complete={data.isComplete}
        rows={data.placements.map((p) => ({
          ...p,
          entryId: p.team.teamKey,
          teamName: p.team.teamName,
        }))}
      />
    </>
  );
}
