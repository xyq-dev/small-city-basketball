import { generateTournament, getStandings, setRanking, setScore } from './tournament';
import type { Tournament, TournamentConfig } from './tournament';
import { restoreSchedule, standardizeSecondMatchTimes } from './tournament-schedule';

export const tournamentStorageKey = 'yuwang:tournament:v1';
export const exampleTeams = [
  '青锋队',
  '金山队',
  '镇江队',
  '亲群队',
  '金塘队',
  '清风队',
  '高州牙科',
  '荔乡暖居',
];
export type TournamentDraft = { config: TournamentConfig; teamText: string };

export function chinaToday(now = new Date()) {
  return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
export function parseTeamNames(value: string) {
  return value
    .split(/[\n,，;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
export function defaultDraft(date: string): TournamentDraft {
  return {
    teamText: exampleTeams.join('\n'),
    config: {
      name: '青锋杯篮球赛',
      format: 'groups',
      teamNames: [...exampleTeams],
      groupA: exampleTeams.filter((_, i) => i % 2 === 0),
      startDate: date,
      startTime: '19:30',
      slotsPerDay: 2,
      matchMinutes: 30,
      gapMinutes: 15,
      venue: '石鼓篮球场',
      thirdPlace: true,
    },
  };
}
export function serializeWorkspace(draft: TournamentDraft, tournament: Tournament | null) {
  return JSON.stringify({
    version: 2,
    timingDefaults: 3,
    draft,
    generated: tournament
      ? {
          config: tournament.config,
          scores: tournament.scores,
          rankingOverrides: tournament.rankingOverrides,
          schedule: tournament.matches.map(({ id, date, time }) => ({ id, date, time })),
        }
      : null,
  });
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function checkedDraft(value: unknown): TournamentDraft {
  if (
    !object(value) ||
    typeof value.teamText !== 'string' ||
    value.teamText.length > 4000 ||
    !object(value.config)
  )
    throw new Error('赛事设置格式不正确');
  const c = value.config;
  for (const key of ['name', 'format', 'startDate', 'startTime', 'venue']) {
    if (typeof c[key] !== 'string' || (c[key] as string).length > 200)
      throw new Error('赛事设置格式不正确');
  }
  if (!['groups', 'round-robin', 'knockout'].includes(c.format as string))
    throw new Error('无法识别的赛制');
  for (const key of ['teamNames', 'groupA']) {
    if (
      !Array.isArray(c[key]) ||
      c[key].length > 200 ||
      !c[key].every((v: unknown) => typeof v === 'string' && v.length <= 200)
    )
      throw new Error('球队设置格式不正确');
  }
  for (const key of ['slotsPerDay', 'matchMinutes', 'gapMinutes']) {
    if (typeof c[key] !== 'number' || !Number.isFinite(c[key]))
      throw new Error('比赛时段格式不正确');
  }
  if (typeof c.thirdPlace !== 'boolean') throw new Error('赛事设置格式不正确');
  return value as unknown as TournamentDraft;
}

function updateLegacyTimes(
  draft: TournamentDraft,
  tournament: Tournament | null,
  enabled: boolean,
) {
  const unchanged = { draft, tournament, timingUpdated: false };
  if (!enabled) return unchanged;
  const isLegacy = (config: TournamentConfig) =>
    config.startTime === '19:30' &&
    config.slotsPerDay === 2 &&
    config.matchMinutes === 90 &&
    config.gapMinutes === 15;
  if (!tournament && !isLegacy(draft.config)) return unchanged;
  try {
    const updatedTournament = tournament ? standardizeSecondMatchTimes(tournament) : null;
    const sameTiming =
      tournament &&
      ['startTime', 'slotsPerDay', 'matchMinutes', 'gapMinutes'].every(
        (key) =>
          draft.config[key as keyof TournamentConfig] ===
          tournament.config[key as keyof TournamentConfig],
      );
    let updatedDraft = draft;
    if (
      sameTiming &&
      updatedTournament &&
      (draft.config.matchMinutes !== updatedTournament.config.matchMinutes ||
        draft.config.gapMinutes !== updatedTournament.config.gapMinutes)
    ) {
      updatedDraft = {
        ...draft,
        config: {
          ...draft.config,
          matchMinutes: updatedTournament.config.matchMinutes,
          gapMinutes: updatedTournament.config.gapMinutes,
        },
      };
    } else if (!tournament && isLegacy(draft.config))
      updatedDraft = { ...draft, config: { ...draft.config, matchMinutes: 30 } };
    return {
      draft: updatedDraft,
      tournament: updatedTournament,
      timingUpdated: updatedDraft !== draft || updatedTournament !== tournament,
    };
  } catch (e) {
    return { ...unchanged, timingError: (e as Error).message };
  }
}

export function parseWorkspace(
  raw: string,
  updateDefaultTimes = false,
): {
  draft: TournamentDraft;
  tournament: Tournament | null;
  timingUpdated: boolean;
  timingError?: string;
} {
  if (raw.length > 1000000) throw new Error('赛事备份过大');
  const data: unknown = JSON.parse(raw);
  if (!object(data) || ![1, 2].includes(data.version as number))
    throw new Error('不支持的赛事备份版本');
  const draft = checkedDraft(data.draft);
  const updateTimes = updateDefaultTimes && data.timingDefaults !== 3;
  if (data.generated === null) return updateLegacyTimes(draft, null, updateTimes);
  if (
    !object(data.generated) ||
    !object(data.generated.config) ||
    !object(data.generated.scores) ||
    !object(data.generated.rankingOverrides)
  )
    throw new Error('赛程记录格式不正确');
  const saved = data.generated;
  let tournament = generateTournament(saved.config as TournamentConfig);
  if (data.version === 2) tournament = restoreSchedule(tournament, saved.schedule);
  const scores = saved.scores as Record<string, unknown>;
  const ranks = saved.rankingOverrides as Record<string, unknown>;
  const allowedGroups =
    tournament.config.format === 'groups'
      ? ['A', 'B']
      : tournament.config.format === 'round-robin'
        ? ['all']
        : [];
  if (
    Object.keys(scores).some((id) => !tournament.matches.some((m) => m.id === id)) ||
    Object.keys(ranks).some((g) => !allowedGroups.includes(g))
  )
    throw new Error('备份包含未知场次或分组');
  const applied = new Set<string>();
  const applyRanks = () => {
    for (const group of allowedGroups) {
      if (
        !(group in ranks) ||
        applied.has(group) ||
        !getStandings(tournament, group === 'all' ? undefined : group).complete
      )
        continue;
      if (
        !Array.isArray(ranks[group]) ||
        !ranks[group].every((id: unknown) => typeof id === 'string')
      )
        throw new Error('排名确认记录无效');
      tournament = setRanking(tournament, group, ranks[group] as string[]);
      applied.add(group);
    }
  };
  for (const match of tournament.matches) {
    applyRanks();
    if (!(match.id in scores)) continue;
    const score = scores[match.id];
    if (!object(score) || typeof score.home !== 'number' || typeof score.away !== 'number')
      throw new Error('比分记录格式不正确');
    tournament = setScore(tournament, match.id, { home: score.home, away: score.away });
  }
  applyRanks();
  if (applied.size !== Object.keys(ranks).length) throw new Error('未完成小组赛，不能恢复晋级排名');
  return updateLegacyTimes(draft, tournament, updateTimes);
}
