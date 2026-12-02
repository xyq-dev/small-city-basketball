export type TournamentFormat = 'groups' | 'round-robin' | 'knockout';
export type TournamentConfig = {
  name: string;
  format: TournamentFormat;
  teamNames: string[];
  groupA: string[];
  startDate: string;
  startTime: string;
  slotsPerDay: number;
  matchMinutes: number;
  gapMinutes: number;
  venue: string;
  thirdPlace: boolean;
};
export type Team = { id: string; name: string; group?: 'A' | 'B' };
export type TeamSource =
  | { type: 'team'; teamId: string }
  | { type: 'seed'; group: 'A' | 'B'; rank: 1 | 2 }
  | { type: 'winner' | 'loser'; matchId: string };
export type Match = {
  id: string;
  stage: string;
  round: number;
  date: string;
  time: string;
  home: TeamSource;
  away: TeamSource;
};
export type Score = { home: number; away: number };
export type Standing = {
  team: Team;
  played: number;
  won: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
  diff: number;
  points: number;
};
export type Tournament = {
  config: TournamentConfig;
  teams: Team[];
  matches: Match[];
  scores: Record<string, Score>;
  rankingOverrides: Record<string, string[]>;
};

const formats: TournamentFormat[] = ['groups', 'round-robin', 'knockout'];
const isIntegerBetween = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const nameKey = (name: string) => name.trim().normalize('NFKC').toLowerCase();

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function minutes(value: string) {
  const [hours, mins] = value.split(':').map(Number);
  return hours * 60 + mins;
}

function nextDate(value: string, days = 1) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function validateConfig(config: TournamentConfig): string[] {
  if (!config || typeof config !== 'object') return ['赛事配置无效。'];
  const errors: string[] = [];
  if (typeof config.name !== 'string' || !config.name.trim() || config.name.trim().length > 80)
    errors.push('请填写 1–80 字的赛事名称。');
  if (!formats.includes(config.format)) errors.push('请选择有效赛制。');
  const names = Array.isArray(config.teamNames) ? config.teamNames : [];
  if (names.length < 2 || names.length > 16) errors.push('参赛球队数量须为 2–16 支。');
  const validNames = names.every(
    (name) => typeof name === 'string' && !!name.trim() && name.trim().length <= 40,
  );
  if (!validNames) errors.push('每支球队名称须为 1–40 字，不能留空。');
  if (validNames && new Set(names.map(nameKey)).size !== names.length)
    errors.push('球队名称不能重复（忽略首尾空格、大小写及全半角差异）。');
  if (config.format === 'groups') {
    if (names.length < 4)
      errors.push('分组赛须有 4–16 支球队，每组至少 2 支，两组人数相差不超过 1 支。');
    const groupA = Array.isArray(config.groupA) ? config.groupA : [];
    const groupNamesValid = groupA.every(
      (name) =>
        typeof name === 'string' &&
        names.some((team) => typeof team === 'string' && team.trim() === name.trim()),
    );
    if (
      !groupNamesValid ||
      ![Math.floor(names.length / 2), Math.ceil(names.length / 2)].includes(groupA.length) ||
      new Set(groupA.map((name) => (typeof name === 'string' ? name.trim() : name))).size !==
        groupA.length
    ) {
      errors.push('两组人数须均衡，不能重复或包含未知球队，其余球队自动归 B 组。');
    }
  }
  if (!validDate(config.startDate))
    errors.push('请填写有效开始日期（1900–2100 年，格式为 YYYY-MM-DD）。');
  if (!validTime(config.startTime)) errors.push('请填写有效每日开赛时间（格式为 HH:mm）。');
  if (!isIntegerBetween(config.slotsPerDay, 1, 16)) errors.push('每日场次数须为 1–16 的整数。');
  if (!isIntegerBetween(config.matchMinutes, 1, 240))
    errors.push('每场时长须为 1–240 分钟的整数。');
  if (!isIntegerBetween(config.gapMinutes, 0, 180)) errors.push('场间休息须为 0–180 分钟的整数。');
  if (
    validTime(config.startTime) &&
    isIntegerBetween(config.slotsPerDay, 1, 16) &&
    isIntegerBetween(config.matchMinutes, 1, 240) &&
    isIntegerBetween(config.gapMinutes, 0, 180)
  ) {
    const end =
      minutes(config.startTime) +
      config.slotsPerDay * config.matchMinutes +
      (config.slotsPerDay - 1) * config.gapMinutes;
    if (end > 24 * 60)
      errors.push('每日比赛时段不能跨过午夜，请减少每日场次、缩短时长或提前开赛。');
  }
  if (typeof config.venue !== 'string' || config.venue.length > 120)
    errors.push('比赛地点须为 120 字以内的文字。');
  if (typeof config.thirdPlace !== 'boolean') errors.push('季军赛选项无效。');
  return errors;
}

type Pair = [TeamSource, TeamSource];
type DraftMatch = Omit<Match, 'date' | 'time'>;
const teamSource = (team: Team): TeamSource => ({ type: 'team', teamId: team.id });

/** Circle rotation produces each pair exactly once; an odd team's bye is omitted. */
function roundRobin(teams: Team[]): Pair[][] {
  const rotating: (Team | null)[] = [...teams];
  if (rotating.length % 2) rotating.push(null);
  const rounds: Pair[][] = [];
  for (let round = 0; round < rotating.length - 1; round++) {
    const pairs: Pair[] = [];
    for (let index = 0; index < rotating.length / 2; index++) {
      const left = rotating[index];
      const right = rotating[rotating.length - 1 - index];
      if (left && right)
        pairs.push(
          round % 2 ? [teamSource(right), teamSource(left)] : [teamSource(left), teamSource(right)],
        );
    }
    rounds.push(pairs);
    rotating.splice(1, 0, rotating.pop()!);
  }
  return rounds;
}

function bracketSeeds(size: number): number[] {
  let seeds = [1, 2];
  for (let current = 4; current <= size; current *= 2)
    seeds = seeds.flatMap((seed) => [seed, current + 1 - seed]);
  return seeds;
}

export function generateTournament(input: TournamentConfig): Tournament {
  const errors = validateConfig(input);
  if (errors.length) throw new Error(errors.join('\n'));
  const config: TournamentConfig = {
    ...input,
    name: input.name.trim(),
    venue: input.venue.trim(),
    teamNames: input.teamNames.map((name) => name.trim()),
    groupA: Array.isArray(input.groupA) ? input.groupA.map((name) => name.trim()) : [],
  };
  const teams: Team[] = config.teamNames.map((name, index) => ({
    id: `T${index + 1}`,
    name,
    ...(config.format === 'groups'
      ? { group: config.groupA.includes(name) ? ('A' as const) : ('B' as const) }
      : {}),
  }));
  const rounds: DraftMatch[][] = [];
  let matchNumber = 0;
  const createMatch = (
    stage: string,
    round: number,
    home: TeamSource,
    away: TeamSource,
  ): DraftMatch => ({ id: `M${++matchNumber}`, stage, round, home, away });
  if (config.format === 'round-robin') {
    for (const pairs of roundRobin(teams))
      rounds.push(
        pairs.map(([home, away]) => createMatch('单循环', rounds.length + 1, home, away)),
      );
  } else if (config.format === 'groups') {
    const a = roundRobin(teams.filter((team) => team.group === 'A'));
    const b = roundRobin(teams.filter((team) => team.group === 'B'));
    for (let index = 0; index < Math.max(a.length, b.length); index++)
      rounds.push(
        [...(a[index] ?? []), ...(b[index] ?? [])].map(([home, away]) =>
          createMatch('小组赛', index + 1, home, away),
        ),
      );
    const semiRound = rounds.length + 1;
    const semis = [
      createMatch(
        '半决赛',
        semiRound,
        { type: 'seed', group: 'A', rank: 1 },
        { type: 'seed', group: 'B', rank: 2 },
      ),
      createMatch(
        '半决赛',
        semiRound,
        { type: 'seed', group: 'B', rank: 1 },
        { type: 'seed', group: 'A', rank: 2 },
      ),
    ];
    rounds.push(semis);
    const finals: DraftMatch[] = [];
    if (config.thirdPlace)
      finals.push(
        createMatch(
          '季军赛',
          semiRound + 1,
          { type: 'loser', matchId: semis[0].id },
          { type: 'loser', matchId: semis[1].id },
        ),
      );
    finals.push(
      createMatch(
        '决赛',
        semiRound + 1,
        { type: 'winner', matchId: semis[0].id },
        { type: 'winner', matchId: semis[1].id },
      ),
    );
    rounds.push(finals);
  } else {
    const size = 2 ** Math.ceil(Math.log2(teams.length));
    let sources: (TeamSource | null)[] = bracketSeeds(size).map((seed) =>
      teams[seed - 1] ? teamSource(teams[seed - 1]) : null,
    );
    let semis: DraftMatch[] = [];
    let round = 0;
    while (sources.length > 1) {
      round++;
      const stage =
        sources.length === 2
          ? '决赛'
          : sources.length === 4
            ? '半决赛'
            : sources.length === 8
              ? '四分之一决赛'
              : '十六强赛';
      const matches: DraftMatch[] = [];
      const next: (TeamSource | null)[] = [];
      if (sources.length === 2 && config.thirdPlace && teams.length >= 4 && semis.length === 2) {
        matches.push(
          createMatch(
            '季军赛',
            round,
            { type: 'loser', matchId: semis[0].id },
            { type: 'loser', matchId: semis[1].id },
          ),
        );
      }
      for (let index = 0; index < sources.length; index += 2) {
        const home = sources[index],
          away = sources[index + 1];
        if (!home || !away) {
          next.push(home ?? away);
          continue;
        }
        const match = createMatch(stage, round, home, away);
        matches.push(match);
        next.push({ type: 'winner', matchId: match.id });
      }
      if (sources.length === 4) semis = matches;
      if (matches.length) rounds.push(matches);
      sources = next;
    }
  }
  let roundDate = config.startDate;
  const matches: Match[] = [];
  for (const round of rounds) {
    round.forEach((match, index) => {
      const start =
        minutes(config.startTime) +
        (index % config.slotsPerDay) * (config.matchMinutes + config.gapMinutes);
      matches.push({
        ...match,
        date: nextDate(roundDate, Math.floor(index / config.slotsPerDay)),
        time: `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`,
      });
    });
    roundDate = nextDate(matches[matches.length - 1].date);
  }
  return { config, teams, matches, scores: {}, rankingOverrides: {} };
}

const compareStatistics = (a: Standing, b: Standing) =>
  b.points - a.points || b.diff - a.diff || b.pointsFor - a.pointsFor;

function validRanking(rows: Standing[], ids: unknown): ids is string[] {
  if (!Array.isArray(ids) || ids.length !== rows.length || new Set(ids).size !== rows.length)
    return false;
  const byId = new Map(rows.map((row) => [row.team.id, row]));
  if (!ids.every((id) => typeof id === 'string' && byId.has(id))) return false;
  return ids.every(
    (id, index) => !index || compareStatistics(byId.get(ids[index - 1])!, byId.get(id)!) <= 0,
  );
}

function validScore(score: unknown): score is Score {
  if (!score || typeof score !== 'object') return false;
  const value = score as Score;
  return (
    isIntegerBetween(value.home, 0, 999) &&
    isIntegerBetween(value.away, 0, 999) &&
    value.home !== value.away
  );
}

export function getStandings(
  tournament: Tournament,
  group?: string,
): { rows: Standing[]; complete: boolean; tied: boolean } {
  const selectedTeams = tournament.teams.filter(
    (team) => !group || group === 'all' || team.group === group,
  );
  const rows: Standing[] = selectedTeams.map((team) => ({
    team,
    played: 0,
    won: 0,
    lost: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    diff: 0,
    points: 0,
  }));
  const byId = new Map(rows.map((row) => [row.team.id, row]));
  const relevantMatches = tournament.matches.filter((match) => {
    if (tournament.config.format === 'groups' && match.stage !== '小组赛') return false;
    if (tournament.config.format === 'round-robin' && match.stage !== '单循环') return false;
    // League matches always have direct team sources; elimination rankings are not used for seeding.
    if (tournament.config.format !== 'knockout')
      return (
        match.home.type === 'team' &&
        match.away.type === 'team' &&
        byId.has(match.home.teamId) &&
        byId.has(match.away.teamId)
      );
    return true;
  });
  let completed = 0;
  for (const match of relevantMatches) {
    const score = tournament.scores[match.id];
    if (!validScore(score)) continue;
    const homeId =
      match.home.type === 'team' ? match.home.teamId : resolveMatch(tournament, match).home?.id;
    const awayId =
      match.away.type === 'team' ? match.away.teamId : resolveMatch(tournament, match).away?.id;
    const home = homeId ? byId.get(homeId) : undefined,
      away = awayId ? byId.get(awayId) : undefined;
    if (!home || !away) continue;
    completed++;
    for (const [row, own, other] of [
      [home, score.home, score.away],
      [away, score.away, score.home],
    ] as const) {
      row.played++;
      row.won += Number(own > other);
      row.lost += Number(own < other);
      row.pointsFor += own;
      row.pointsAgainst += other;
      row.diff += own - other;
      row.points += own > other ? 2 : 1;
    }
  }
  rows.sort(compareStatistics);
  const complete = relevantMatches.length > 0 && completed === relevantMatches.length;
  const tied = rows.some(
    (row, index) => index > 0 && compareStatistics(rows[index - 1], row) === 0,
  );
  const override = tournament.rankingOverrides[group ?? 'all'];
  if (complete && validRanking(rows, override)) {
    const positions = new Map(override.map((id, index) => [id, index]));
    rows.sort((a, b) => positions.get(a.team.id)! - positions.get(b.team.id)!);
  }
  return { rows, complete, tied };
}

export function resolveMatch(
  tournament: Tournament,
  match: Match,
): { home: Team | null; away: Team | null; homeLabel: string; awayLabel: string; bye: boolean } {
  const resolve = (source: TeamSource, seen: Set<string>): { team: Team | null; label: string } => {
    if (source.type === 'team') {
      const team = tournament.teams.find((candidate) => candidate.id === source.teamId) ?? null;
      return { team, label: team?.name ?? '未知球队' };
    }
    if (source.type === 'seed') {
      const standings = getStandings(tournament, source.group);
      const allGroupsComplete = tournament.matches
        .filter((candidate) => candidate.stage === '小组赛')
        .every((candidate) => validScore(tournament.scores[candidate.id]));
      const ready =
        allGroupsComplete &&
        standings.complete &&
        (!standings.tied ||
          validRanking(standings.rows, tournament.rankingOverrides[source.group]));
      const team = ready ? (standings.rows[source.rank - 1]?.team ?? null) : null;
      return { team, label: team?.name ?? `${source.group}组第${source.rank}名（待定）` };
    }
    const label = `${source.matchId} ${source.type === 'winner' ? '胜者' : '负者'}（待定）`;
    const previous = tournament.matches.find((candidate) => candidate.id === source.matchId);
    const score = tournament.scores[source.matchId];
    if (!previous || seen.has(previous.id) || !validScore(score)) return { team: null, label };
    const visited = new Set(seen).add(previous.id);
    const home = resolve(previous.home, visited).team,
      away = resolve(previous.away, visited).team;
    if (!home || !away) return { team: null, label };
    const team = score.home > score.away === (source.type === 'winner') ? home : away;
    return { team, label: team.name };
  };
  const home = resolve(match.home, new Set([match.id])),
    away = resolve(match.away, new Set([match.id]));
  return {
    home: home.team,
    away: away.team,
    homeLabel: home.label,
    awayLabel: away.label,
    bye: false,
  };
}

/** Recompute participants, not just dependency IDs, so harmless score corrections keep valid results. */
function invalidateChangedParticipants(before: Tournament, next: Tournament): Tournament {
  let changed = true;
  while (changed) {
    changed = false;
    for (const match of next.matches) {
      if (!next.scores[match.id]) continue;
      const oldTeams = resolveMatch(before, match),
        newTeams = resolveMatch(next, match);
      if (
        oldTeams.home?.id !== newTeams.home?.id ||
        oldTeams.away?.id !== newTeams.away?.id ||
        !newTeams.home ||
        !newTeams.away
      ) {
        delete next.scores[match.id];
        changed = true;
      }
    }
  }
  return next;
}

export function setScore(tournament: Tournament, matchId: string, score: Score | null): Tournament {
  const match = tournament.matches.find((candidate) => candidate.id === matchId);
  if (!match) throw new Error('找不到这场比赛。');
  if (score !== null && !validScore(score))
    throw new Error('篮球比分须为 0–999 的整数，不能平局；加时赛结束后再记录最终比分。');
  if (score !== null) {
    const participants = resolveMatch(tournament, match);
    if (!participants.home || !participants.away)
      throw new Error('参赛队伍尚未确定，请先完成前序比赛或确认并列排名。');
  }
  const previous = tournament.scores[matchId];
  if (
    (!previous && score === null) ||
    (previous && score && previous.home === score.home && previous.away === score.away)
  )
    return tournament;
  const next: Tournament = {
    ...tournament,
    scores: { ...tournament.scores },
    rankingOverrides: { ...tournament.rankingOverrides },
  };
  if (score === null) delete next.scores[matchId];
  else next.scores[matchId] = { ...score };
  if (match.stage === '小组赛' && match.home.type === 'team') {
    const homeId = match.home.teamId;
    const group = tournament.teams.find((team) => team.id === homeId)?.group;
    if (group) delete next.rankingOverrides[group];
  } else if (match.stage === '单循环') delete next.rankingOverrides.all;
  return invalidateChangedParticipants(tournament, next);
}

export function setRanking(
  tournament: Tournament,
  group: string,
  orderedTeamIds: string[],
): Tournament {
  const allowed =
    tournament.config.format === 'groups'
      ? group === 'A' || group === 'B'
      : tournament.config.format === 'round-robin' && group === 'all';
  if (!allowed) throw new Error('该赛制或分组不支持确认积分排名。');
  const standings = getStandings(tournament, group);
  if (!standings.complete) throw new Error('请先完成该组全部比赛，再确认并列排名。');
  if (!validRanking(standings.rows, orderedTeamIds))
    throw new Error('排序须完整包含该组所有球队，且只能调整积分、净胜分及总得分均相同的球队。');
  const next: Tournament = {
    ...tournament,
    scores: { ...tournament.scores },
    rankingOverrides: { ...tournament.rankingOverrides, [group]: [...orderedTeamIds] },
  };
  return invalidateChangedParticipants(tournament, next);
}

export function scheduleText(tournament: Tournament): string {
  const formatLabel = {
    groups: '分组循环＋淘汰',
    'round-robin': '单循环积分赛',
    knockout: '单败淘汰赛',
  }[tournament.config.format];
  const lines = [
    tournament.config.name,
    `赛制：${formatLabel}｜${tournament.teams.length}支球队｜${tournament.matches.length}场比赛`,
    `比赛地点：${tournament.config.venue || '待定'}`,
  ];
  if (tournament.config.format === 'groups') {
    for (const group of ['A', 'B'])
      lines.push(
        `${group}组：${tournament.teams
          .filter((team) => team.group === group)
          .map((team) => team.name)
          .join('、')}`,
      );
    lines.push(
      '各组前两名交叉晋级：A1对B2、B1对A2，胜者进入决赛。' +
        (tournament.config.thirdPlace ? '半决赛负者参加季军赛。' : ''),
    );
  }
  if (tournament.config.format !== 'knockout')
    lines.push('积分规则：胜2分、负1分，依次比较积分、净胜分和总得分；仍并列由主办方确认名次。');
  lines.push('');
  for (const match of tournament.matches) {
    const resolved = resolveMatch(tournament, match),
      score = tournament.scores[match.id];
    lines.push(
      `${match.id}｜${match.stage} 第${match.round}轮｜${match.date} ${match.time}｜${resolved.homeLabel} ${validScore(score) ? `${score.home} : ${score.away}` : 'VS'} ${resolved.awayLabel}`,
    );
  }
  return lines.join('\n');
}

function csvCell(value: unknown) {
  let text = String(value ?? '');
  // Quote escaping alone does not prevent spreadsheet formulas.
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function scheduleCsv(tournament: Tournament): string {
  const rows: unknown[][] = [
    [
      '赛事',
      '场次',
      '阶段',
      '轮次',
      '日期',
      '时间',
      '主队',
      '客队',
      '主队得分',
      '客队得分',
      '比赛地点',
      '分组',
    ],
  ];
  for (const match of tournament.matches) {
    const resolved = resolveMatch(tournament, match),
      score = tournament.scores[match.id];
    rows.push([
      tournament.config.name,
      match.id,
      match.stage,
      match.round,
      match.date,
      match.time,
      resolved.homeLabel,
      resolved.awayLabel,
      validScore(score) ? score.home : '',
      validScore(score) ? score.away : '',
      tournament.config.venue,
      match.stage === '小组赛' ? (resolved.home?.group ?? '') : '',
    ]);
  }
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}
