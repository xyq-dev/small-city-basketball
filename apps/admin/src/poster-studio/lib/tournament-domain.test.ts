import { describe, expect, it } from 'vitest';
import {
  generateTournament,
  getStandings,
  resolveMatch,
  scheduleCsv,
  setRanking,
  setScore,
  validateConfig,
  type TournamentConfig,
} from './tournament';
import { moveGroupTeam, shiftGroupTeam } from './tournament-groups';
import { buildSchedulePosterPrompt } from './tournament-prompt';
import {
  chinaToday,
  defaultDraft,
  parseTeamNames,
  parseWorkspace,
  serializeWorkspace,
} from './tournament-workspace';

const config = (overrides: Partial<TournamentConfig> = {}): TournamentConfig => ({
  name: '小城市篮球测试杯',
  format: 'groups',
  teamNames: ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛'],
  groupA: ['甲', '乙', '丙', '丁'],
  startDate: '2026-10-20',
  startTime: '19:30',
  slotsPerDay: 2,
  matchMinutes: 30,
  gapMinutes: 15,
  venue: '测试球场',
  thirdPlace: true,
  ...overrides,
});

describe('宣传赛程的领域行为', () => {
  it('八队分组完整生成十六场及交叉半决赛', () => {
    const tournament = generateTournament(config());
    expect(tournament.matches).toHaveLength(16);
    expect(tournament.matches.filter((match) => match.stage === '小组赛')).toHaveLength(12);
    const semis = tournament.matches.filter((match) => match.stage === '半决赛');
    expect(semis.map((match) => [match.home, match.away])).toEqual([
      [
        { type: 'seed', group: 'A', rank: 1 },
        { type: 'seed', group: 'B', rank: 2 },
      ],
      [
        { type: 'seed', group: 'B', rank: 1 },
        { type: 'seed', group: 'A', rank: 2 },
      ],
    ]);
    expect(resolveMatch(tournament, semis[0]).home).toBeNull();
  });

  it('2 至 16 队单循环每对只赛一次，同队同日不重赛', () => {
    for (let count = 2; count <= 16; count++) {
      const tournament = generateTournament(
        config({
          format: 'round-robin',
          teamNames: Array.from({ length: count }, (_, index) => `队${index}`),
          groupA: [],
        }),
      );
      const pairs = new Set<string>();
      const participation = new Set<string>();
      for (const match of tournament.matches) {
        const pair = resolveMatch(tournament, match);
        expect(pair.home).not.toBeNull();
        expect(pair.away).not.toBeNull();
        pairs.add([pair.home!.id, pair.away!.id].sort().join('/'));
        for (const team of [pair.home!, pair.away!]) {
          const key = `${match.date}/${team.id}`;
          expect(participation.has(key)).toBe(false);
          participation.add(key);
        }
      }
      expect(tournament.matches).toHaveLength((count * (count - 1)) / 2);
      expect(pairs.size).toBe(tournament.matches.length);
    }
  });

  it('奇数队淘汰赛自动轮空且全部真实比赛可完成', () => {
    for (const count of [3, 5, 9, 15]) {
      let tournament = generateTournament(
        config({
          format: 'knockout',
          teamNames: Array.from({ length: count }, (_, index) => `队${index}`),
          groupA: [],
          thirdPlace: false,
        }),
      );
      expect(tournament.matches).toHaveLength(count - 1);
      for (const match of tournament.matches) {
        expect(resolveMatch(tournament, match).home).not.toBeNull();
        expect(resolveMatch(tournament, match).away).not.toBeNull();
        tournament = setScore(tournament, match.id, { home: 50, away: 40 });
      }
      expect(Object.keys(tournament.scores)).toHaveLength(count - 1);
    }
  });

  it('拒绝重复队名、无效日历日期与跨午夜时段', () => {
    expect(
      validateConfig(
        config({ teamNames: ['ABC', 'ａｂｃ', '甲', '乙'], groupA: ['ABC', '甲'] }),
      ).join(),
    ).toMatch(/重复/);
    expect(validateConfig(config({ startDate: '2026-02-30' })).join()).toMatch(/有效开始日期/);
    expect(validateConfig(config({ startTime: '23:30', matchMinutes: 90 })).join()).toMatch(/午夜/);
  });

  it('胜二负一并准确累计得失分，拒绝平局和非整数', () => {
    const initial = generateTournament(
      config({ format: 'round-robin', teamNames: ['甲', '乙'], groupA: [] }),
    );
    const tournament = setScore(initial, 'M1', { home: 70, away: 61 });
    expect(
      getStandings(tournament).rows.map((row) => ({
        points: row.points,
        diff: row.diff,
        for: row.pointsFor,
        against: row.pointsAgainst,
      })),
    ).toEqual([
      { points: 2, diff: 9, for: 70, against: 61 },
      { points: 1, diff: -9, for: 61, against: 70 },
    ]);
    expect(getStandings(tournament).complete).toBe(true);
    for (const score of [
      { home: 20, away: 20 },
      { home: 0.5, away: 2 },
      { home: 1000, away: 1 },
    ]) {
      expect(() => setScore(initial, 'M1', score)).toThrow(/整数/);
    }
    expect(initial.scores).toEqual({});
  });

  it('上游胜者改变清除决赛与季军赛，普通改分保留后续成绩', () => {
    let tournament = generateTournament(
      config({ format: 'knockout', teamNames: ['甲', '乙', '丙', '丁'], groupA: [] }),
    );
    for (const match of tournament.matches)
      tournament = setScore(tournament, match.id, { home: 60, away: 50 });
    const semis = tournament.matches.filter((match) => match.stage === '半决赛');
    const corrected = setScore(tournament, semis[0].id, { home: 61, away: 50 });
    expect(Object.keys(corrected.scores)).toHaveLength(4);
    const reversed = setScore(tournament, semis[0].id, { home: 50, away: 60 });
    expect(Object.keys(reversed.scores).sort()).toEqual(semis.map((match) => match.id).sort());
    expect(Object.keys(tournament.scores)).toHaveLength(4);
  });

  it('并列排名只能在完整赛后确认，改分清除旧确认', () => {
    let tournament = generateTournament(
      config({ format: 'round-robin', teamNames: ['甲', '乙', '丙'], groupA: [] }),
    );
    expect(() => setRanking(tournament, 'all', ['T1', 'T2', 'T3'])).toThrow(/全部比赛/);
    for (const match of tournament.matches) {
      const home = resolveMatch(tournament, match).home!.id;
      const away = resolveMatch(tournament, match).away!.id;
      const wins = new Set(['T1/T2', 'T2/T3', 'T3/T1']);
      tournament = setScore(
        tournament,
        match.id,
        wins.has(`${home}/${away}`) ? { home: 60, away: 50 } : { home: 50, away: 60 },
      );
    }
    expect(getStandings(tournament).tied).toBe(true);
    tournament = setRanking(tournament, 'all', ['T3', 'T1', 'T2']);
    expect(getStandings(tournament).rows.map((row) => row.team.id)).toEqual(['T3', 'T1', 'T2']);
    expect(setScore(tournament, 'M1', { home: 80, away: 40 }).rankingOverrides).toEqual({});
  });

  it('CSV 引号转义并将公式型名称与地点作为文本导出', () => {
    const tournament = generateTournament(
      config({
        name: '=HYPERLINK("example")',
        venue: '+测试,球场',
        format: 'round-robin',
        teamNames: ['@队伍', '甲"乙'],
        groupA: [],
      }),
    );
    const csv = scheduleCsv(tournament);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"\'=HYPERLINK(""example"")"');
    expect(csv).toContain('"\'+测试,球场"');
    expect(csv).toContain('"\'@队伍"');
    expect(csv).toContain('"甲""乙"');
  });

  it('完整备份恢复比分且编辑中的草稿独立保留', () => {
    const initial = generateTournament(config());
    const tournament = setScore(initial, 'M1', { home: 70, away: 60 });
    const draft = defaultDraft('2026-12-02');
    draft.config.name = '尚未生成的新赛事';
    const restored = parseWorkspace(serializeWorkspace(draft, tournament));
    expect(restored.draft).toEqual(draft);
    expect(restored.tournament).toEqual(tournament);
    expect(restored.tournament!.config.name).toBe('小城市篮球测试杯');
    const tampered = JSON.parse(serializeWorkspace(draft, tournament));
    tampered.generated.scores.M999 = { home: 1, away: 0 };
    expect(() => parseWorkspace(JSON.stringify(tampered))).toThrow(/未知场次/);
  });

  it('中文分隔符解析名单，中国日期正确跨日', () => {
    expect(parseTeamNames('甲，乙;丙；丁\n 戊 , ')).toEqual(['甲', '乙', '丙', '丁', '戊']);
    expect(chinaToday(new Date('2026-12-01T15:59:59Z'))).toBe('2026-12-01');
    expect(chinaToday(new Date('2026-12-01T16:00:00Z'))).toBe('2026-12-02');
  });

  it('赛程提示词分页包含每场一次，保留比分与待定来源', () => {
    let tournament = generateTournament(
      config({
        teamNames: ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'],
        groupA: ['甲', '乙', '丙', '丁', '戊'],
      }),
    );
    tournament = setScore(tournament, 'M1', { home: 88, away: 70 });
    const prompt = buildSchedulePosterPrompt(tournament);
    expect(prompt).toContain('【第2/2张：准确赛程】');
    expect(prompt).toContain('88 : 70');
    expect(prompt).toContain('A组第1名（待定）');
    for (const match of tournament.matches)
      expect(prompt.split('\n').filter((line) => line.startsWith(`${match.id}｜`))).toHaveLength(1);
  });

  it('组内拖动只调整该组顺序，跨组拖动交换成员而保留人数', () => {
    const names = ['甲', '戊', '乙', '己', '丙', '庚', '丁', '辛'];
    const a = ['甲', '乙', '丙', '丁'];
    expect(moveGroupTeam(names, a, '甲', '丁')).toEqual({
      names: ['乙', '戊', '丙', '己', '丁', '庚', '甲', '辛'],
      groupA: ['乙', '丙', '丁', '甲'],
    });
    const exchanged = moveGroupTeam(names, a, '甲', '己');
    expect(exchanged.names).toEqual(['己', '戊', '乙', '甲', '丙', '庚', '丁', '辛']);
    expect(exchanged.groupA).toEqual(['己', '乙', '丙', '丁']);
    expect(names[0]).toBe('甲');
    expect(a[0]).toBe('甲');
  });

  it('分组上下移动尊重本组边界并拒绝过期或重复名单', () => {
    const names = ['甲', '戊', '乙', '己'];
    const a = ['甲', '乙'];
    expect(shiftGroupTeam(names, a, '甲', -1)).toEqual({ names, groupA: a });
    expect(shiftGroupTeam(names, a, '甲', 1).groupA).toEqual(['乙', '甲']);
    expect(() => moveGroupTeam(names, a, '未知', '甲')).toThrow(/未找到/);
    expect(() => moveGroupTeam(['甲', '甲'], ['甲'], '甲', '甲')).toThrow(/重复/);
    expect(() => moveGroupTeam(names, ['过期'], '甲', '乙')).toThrow(/不一致/);
  });
});
