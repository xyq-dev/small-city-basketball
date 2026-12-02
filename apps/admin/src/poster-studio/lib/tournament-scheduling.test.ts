import { describe, expect, it } from 'vitest';
import { arrangeAlternateDays, arrangeCrossGroupMatches } from './tournament-cadence';
import { generateTournament, resolveMatch, setScore, type Tournament } from './tournament';
import {
  randomizeMatchTimes,
  rescheduleMatch,
  restoreSchedule,
  standardizeSecondMatchTimes,
} from './tournament-schedule';
import { defaultDraft, parseWorkspace, serializeWorkspace } from './tournament-workspace';

const makeTournament = () => generateTournament(defaultDraft('2026-10-20').config);
const byId = (tournament: Tournament, id: string) =>
  tournament.matches.find((match) => match.id === id)!;
const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000;

function expectRestDays(tournament: Tournament) {
  const dates = new Map<string, number[]>();
  for (const match of tournament.matches) {
    const resolved = resolveMatch(tournament, match);
    for (const team of [resolved.home, resolved.away]) {
      if (!team) continue;
      dates.set(team.id, [...(dates.get(team.id) ?? []), day(match.date)]);
    }
  }
  for (const teamDates of dates.values()) {
    teamDates.sort((a, b) => a - b);
    for (let index = 1; index < teamDates.length; index++)
      expect(teamDates[index] - teamDates[index - 1]).toBeGreaterThanOrEqual(2);
  }
}

describe('宣传赛程调整与隔日安排', () => {
  it('跨日移动固定目标日期，保留对阵、场次数和前序轮次', () => {
    const before = makeTournament();
    const target = before.matches.find((match) => match.round === 2)!;
    const after = rescheduleMatch(before, target.id, '2026-10-25', '20:15');
    expect(byId(after, target.id)).toMatchObject({ date: '2026-10-25', time: '20:15' });
    expect(after.matches).toHaveLength(before.matches.length);
    for (const match of before.matches) {
      expect(byId(after, match.id)).toMatchObject({
        home: match.home,
        away: match.away,
        round: match.round,
      });
      if (match.round < target.round) expect(byId(after, match.id)).toEqual(match);
    }
    const later = after.matches.filter((match) => match.round > 2);
    expect(later.every((match) => match.date > '2026-10-25')).toBe(true);
  });

  it('同日时间修改不被估计时长阻止且不会更换任何日期', () => {
    const draft = defaultDraft('2026-10-20');
    const before = generateTournament({ ...draft.config, matchMinutes: 90 });
    const target = before.matches[1];
    const after = rescheduleMatch(before, target.id, target.date, '20:15');
    expect(after.config).toBe(before.config);
    expect(byId(after, target.id).time).toBe('20:15');
    for (const match of before.matches) {
      expect(byId(after, match.id).date).toBe(match.date);
      if (match.id !== target.id) expect(byId(after, match.id)).toBe(match);
    }
    expect(rescheduleMatch(after, target.id, target.date, '20:15')).toBe(after);
  });

  it('已录入比分场次不能移动，其他场次改期保留其时间和比分', () => {
    const before = setScore(makeTournament(), 'M1', { home: 60, away: 50 });
    expect(() => rescheduleMatch(before, 'M1', '2026-10-21', '19:30')).toThrow(/已录入比分/);
    const after = rescheduleMatch(before, 'M2', '2026-10-22', '19:30');
    expect(byId(after, 'M1')).toBe(byId(before, 'M1'));
    expect(after.scores).toBe(before.scores);
  });

  it('不能把未赛轮次推迟到已完赛后轮之后', () => {
    const before = setScore(makeTournament(), 'M5', { home: 60, away: 50 });
    const snapshot = JSON.stringify(before);
    expect(() => rescheduleMatch(before, 'M1', '2026-10-25', '19:30')).toThrow(/已完赛|固定/);
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('拒绝开始日前、无效日期、非法时间及跨日跨午夜安排', () => {
    const tournament = makeTournament();
    expect(() => rescheduleMatch(tournament, 'M1', '2026-10-19', '19:30')).toThrow(/早于/);
    expect(() => rescheduleMatch(tournament, 'M1', '2026-02-30', '19:30')).toThrow(/有效比赛日期/);
    expect(() => rescheduleMatch(tournament, 'M1', '2026-10-21', '24:00')).toThrow(/有效比赛时间/);
    expect(() => rescheduleMatch(tournament, 'M1', '2026-10-21', '23:50')).toThrow(/午夜/);
  });

  it('备份只恢复合法完整的日期时间，不采纳对阵覆盖字段', () => {
    const before = makeTournament();
    const placements = before.matches.map((match) => ({
      id: match.id,
      date: match.date,
      time: match.id === 'M2' ? '20:17' : match.time,
      home: { type: 'team', teamId: 'forged' },
    }));
    const restored = restoreSchedule(before, placements);
    expect(byId(restored, 'M2').time).toBe('20:17');
    expect(byId(restored, 'M2').home).toEqual(byId(before, 'M2').home);
    expect(() => restoreSchedule(before, placements.slice(1))).toThrow(/完整/);
    expect(() =>
      restoreSchedule(
        before,
        placements.map((value, index) => (index === 1 ? placements[0] : value)),
      ),
    ).toThrow(/重复/);
    expect(() =>
      restoreSchedule(
        before,
        placements.map((value, index) => (index === 1 ? { ...value, id: 'M999' } : value)),
      ),
    ).toThrow(/未知/);
  });

  it('一键第二场为20:15保留日期、首场、估计时长及已完赛时间', () => {
    const draft = defaultDraft('2026-10-20');
    const before = setScore(generateTournament({ ...draft.config, matchMinutes: 90 }), 'M2', {
      home: 60,
      away: 50,
    });
    const after = standardizeSecondMatchTimes(before);
    expect(after.config).toBe(before.config);
    expect(byId(after, 'M2').time).toBe('21:15');
    for (const date of new Set(before.matches.map((match) => match.date))) {
      const matches = before.matches.filter((match) => match.date === date);
      expect(byId(after, matches[0].id)).toEqual(matches[0]);
      if (matches[1] && matches[1].id !== 'M2')
        expect(byId(after, matches[1].id).time).toBe('20:15');
      for (const match of matches) expect(byId(after, match.id).date).toBe(match.date);
    }
  });

  it('第一场不早于20:15时统一失败且不修改源赛程', () => {
    const before = rescheduleMatch(makeTournament(), 'M1', '2026-10-20', '20:16');
    const second = rescheduleMatch(before, 'M2', '2026-10-20', '21:00');
    const snapshot = JSON.stringify(second);
    expect(() => standardizeSecondMatchTimes(second)).toThrow(/首场/);
    expect(JSON.stringify(second)).toBe(snapshot);
  });

  it('隔日赛程为每队保留整天休息，支持B组先开赛且重复安排不漂移', () => {
    const tournament = arrangeAlternateDays(makeTournament(), 'B');
    expectRestDays(tournament);
    expect(resolveMatch(tournament, tournament.matches[0]).home!.group).toBe('B');
    expect(tournament.matches.slice(0, 2).map((match) => match.time)).toEqual(['19:30', '20:15']);
    expect(arrangeAlternateDays(tournament)).toBe(tournament);
  });

  it('隔日安排保持已完赛记录，固定记录已连续参赛时明确拒绝', () => {
    const initial = makeTournament();
    const before = setScore(initial, 'M1', { home: 60, away: 50 });
    const after = arrangeAlternateDays(before);
    expect(byId(after, 'M1')).toBe(byId(before, 'M1'));
    expect(after.scores).toBe(before.scores);
    expectRestDays(after);
    const draft = defaultDraft('2026-10-20');
    let conflicting = generateTournament({
      ...draft.config,
      format: 'round-robin',
      teamNames: ['甲', '乙', '丙'],
      groupA: [],
    });
    conflicting = setScore(conflicting, 'M1', { home: 60, away: 50 });
    conflicting = setScore(conflicting, 'M2', { home: 60, away: 50 });
    expect(() => arrangeAlternateDays(conflicting)).toThrow(/连续比赛日期/);
  });

  it('随机场次只交换同日时段，保留隔日休息、已完赛和淘汰赛', () => {
    let tournament = arrangeAlternateDays(makeTournament());
    tournament = setScore(tournament, 'M1', { home: 60, away: 50 });
    let state = 17;
    const random = () => ((state = (state * 16807) % 2147483647) - 1) / 2147483646;
    const changed = randomizeMatchTimes(tournament, random);
    expectRestDays(changed);
    expect(changed.matches.some((match) => match.time !== byId(tournament, match.id).time)).toBe(
      true,
    );
    for (const match of changed.matches) {
      const original = byId(tournament, match.id);
      expect(match).toMatchObject({
        date: original.date,
        home: original.home,
        away: original.away,
      });
      if (match.id === 'M1' || match.stage !== '小组赛') expect(match).toEqual(original);
    }
    for (const date of new Set(tournament.matches.map((match) => match.date))) {
      expect(
        changed.matches
          .filter((match) => match.date === date)
          .map((match) => match.time)
          .sort(),
      ).toEqual(
        tournament.matches
          .filter((match) => match.date === date)
          .map((match) => match.time)
          .sort(),
      );
    }
    expect(
      parseWorkspace(serializeWorkspace(defaultDraft('2026-10-20'), changed)).tournament,
    ).toEqual(changed);
  });

  it('随机跨组安排每天各一场A/B组，仍满足休息日与全场覆盖', () => {
    const before = makeTournament();
    const after = arrangeCrossGroupMatches(before, () => 0.25);
    expectRestDays(after);
    expect(new Set(after.matches.map((match) => match.id))).toEqual(
      new Set(before.matches.map((match) => match.id)),
    );
    for (const date of new Set(
      after.matches.filter((match) => match.stage === '小组赛').map((match) => match.date),
    )) {
      const matches = after.matches.filter((match) => match.date === date);
      expect(matches).toHaveLength(2);
      expect(new Set(matches.map((match) => resolveMatch(after, match).home!.group))).toEqual(
        new Set(['A', 'B']),
      );
    }
  });
});
