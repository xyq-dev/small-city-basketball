import { resolveMatch, validateConfig, type Match, type Tournament } from './tournament';

type Placement = { id: string; date: string; time: string };

const compareMatches = (a: Placement, b: Placement) =>
  a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id);
const hasScore = (tournament: Tournament, id: string) =>
  Object.prototype.hasOwnProperty.call(tournament.scores, id);

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 2100) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function minutes(time: string) {
  const [hours, mins] = time.split(':').map(Number);
  return hours * 60 + mins;
}

const absoluteMinutes = (placement: Placement) =>
  Date.parse(`${placement.date}T${placement.time}:00.000Z`) / 60000;

function nextDay(date: string) {
  if (!validDate(date) || date === '2100-12-31')
    throw new Error('排程超出可用日期范围（1900–2100 年），无法继续顺延。');
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

function checkPlacement(tournament: Tournament, placement: Placement) {
  if (!validDate(placement.date))
    throw new Error('请填写有效比赛日期（1900–2100 年，格式为 YYYY-MM-DD）。');
  if (placement.date < tournament.config.startDate)
    throw new Error('比赛日期不能早于赛事开始日期。');
  if (!validTime(placement.time)) throw new Error('请填写有效比赛时间（格式为 HH:mm）。');
}

function roundNumbers(matches: Match[]) {
  return [...new Set(matches.map((match) => match.round))].sort((a, b) => a - b);
}

function knownTeams(tournament: Tournament, match: Match) {
  const resolved = resolveMatch(tournament, match);
  return [resolved.home?.id, resolved.away?.id].filter((id): id is string => !!id);
}

/** Validate saved structure; manually chosen start times override estimated duration and gaps. */
function checkSchedule(tournament: Tournament) {
  const errors = validateConfig(tournament.config);
  if (errors.length) throw new Error(errors.join('\n'));
  if (
    !Array.isArray(tournament.matches) ||
    !tournament.matches.length ||
    tournament.matches.length > 256
  )
    throw new Error('比赛场次数无效，无法安排赛程。');
  const ids = new Set<string>();
  const days = new Map<string, Match[]>();
  for (const match of tournament.matches) {
    if (!match || typeof match.id !== 'string' || !match.id || ids.has(match.id))
      throw new Error('赛程包含重复或无效场次。');
    ids.add(match.id);
    if (!Number.isInteger(match.round) || match.round < 1 || match.round > 64)
      throw new Error('比赛轮次无效。');
    checkPlacement(tournament, match);
    const onDay = days.get(match.date) ?? [];
    onDay.push(match);
    days.set(match.date, onDay);
  }
  for (const matches of days.values()) {
    if (matches.length > tournament.config.slotsPerDay)
      throw new Error('同一天的比赛超过每日场次上限。');
    if (new Set(matches.map((match) => match.round)).size > 1)
      throw new Error('不同轮次不能安排在同一天，下一轮须在上一轮全部结束的次日或之后开始。');
    const sorted = [...matches].sort(compareMatches);
    const teams = new Set<string>();
    sorted.forEach((match) => {
      for (const team of knownTeams(tournament, match)) {
        if (teams.has(team)) throw new Error('同一支球队一天最多只能比赛一场。');
        teams.add(team);
      }
    });
  }
  let previousEnd = '';
  for (const round of roundNumbers(tournament.matches)) {
    const matches = tournament.matches.filter((match) => match.round === round);
    const dates = matches.map((match) => match.date).sort();
    if (previousEnd && dates[0] <= previousEnd)
      throw new Error('下一轮须在上一轮全部结束的次日或之后开始。');
    previousEnd = dates[dates.length - 1];
  }
}

function place(match: Match, date: string, time: string): Match {
  return match.date === date && match.time === time ? match : { ...match, date, time };
}

export function rescheduleMatch(
  tournament: Tournament,
  matchId: string,
  date: string,
  time: string,
): Tournament {
  checkSchedule(tournament);
  const target = tournament.matches.find((match) => match.id === matchId);
  if (!target) throw new Error('找不到这场比赛。');
  checkPlacement(tournament, { id: matchId, date, time });
  if (target.date === date && target.time === time) return tournament;
  if (hasScore(tournament, target.id))
    throw new Error('已录入比分的比赛不能移动，请先清除该场比分。');
  // Editing only a start time must not move any fixture to another date.
  if (target.date === date) {
    return {
      ...tournament,
      matches: tournament.matches
        .map((match) => (match.id === matchId ? place(match, date, time) : match))
        .sort(compareMatches),
    };
  }
  if (minutes(time) + tournament.config.matchMinutes > 1440)
    throw new Error('比赛不能跨过午夜，请提前开赛。');

  const rounds = roundNumbers(tournament.matches);
  const prior = tournament.matches.filter((match) => match.round < target.round);
  const previousEnd = prior
    .map((match) => match.date)
    .sort()
    .at(-1);
  let earliest = previousEnd ? nextDay(previousEnd) : tournament.config.startDate;
  if (date < earliest) throw new Error('目标日期过早：本轮须在上一轮全部结束的次日或之后开始。');

  const result = new Map(prior.map((match) => [match.id, match]));
  const fixed = tournament.matches.filter(
    (match) => match.round >= target.round && hasScore(tournament, match.id),
  );
  const movedTarget = place(target, date, time);
  const fixedById = new Map([...fixed, movedTarget].map((match) => [match.id, match]));
  const reserved = [...prior, ...fixedById.values()];
  const spacing = tournament.config.matchMinutes + tournament.config.gapMinutes;
  const start = minutes(tournament.config.startTime);
  const slots = Array.from({ length: tournament.config.slotsPerDay }, (_, index) => {
    const slot = start + index * spacing;
    return `${String(Math.floor(slot / 60)).padStart(2, '0')}:${String(slot % 60).padStart(2, '0')}`;
  });
  const teamsById = new Map(
    tournament.matches.map((match) => [match.id, knownTeams(tournament, match)]),
  );
  const canPlace = (candidate: Match, onDay: Match[]) => {
    if (onDay.length >= tournament.config.slotsPerDay) return false;
    if (
      reserved.some(
        (match) =>
          match.id !== candidate.id &&
          Math.abs(absoluteMinutes(match) - absoluteMinutes(candidate)) < spacing,
      )
    )
      return false;
    const participants = teamsById.get(candidate.id)!;
    return onDay.every(
      (match) =>
        Math.abs(minutes(match.time) - minutes(candidate.time)) >= spacing &&
        !teamsById.get(match.id)!.some((team) => participants.includes(team)),
    );
  };

  for (const round of rounds.filter((value) => value >= target.round)) {
    const matches = tournament.matches
      .filter((match) => match.round === round)
      .sort(compareMatches);
    // A completed later round creates a hard boundary; it must never be silently shifted.
    const followingFixed = fixed
      .filter((match) => match.round > round)
      .map((match) => match.date)
      .sort()[0];
    const onDays = new Map<string, Match[]>();
    const scheduled: Match[] = [];
    for (const match of matches) {
      const pinned = fixedById.get(match.id);
      if (!pinned) continue;
      if (pinned.date < earliest || (followingFixed && pinned.date >= followingFixed))
        throw new Error('无法移动：目标与已完赛场次的前后轮次日期约束冲突。');
      const onDay = onDays.get(pinned.date) ?? [];
      if (!canPlace(pinned, onDay))
        throw new Error('目标时间与不可移动的比赛冲突，或超过每日场次上限。');
      onDay.push(pinned);
      onDays.set(pinned.date, onDay);
      scheduled.push(pinned);
    }

    let candidateDate = earliest;
    let scannedDays = 0;
    // With at most 256 matches, more than this many blocked days cannot be caused by valid fixtures.
    const maxScannedDays = tournament.matches.length * 4 + 64;
    for (const match of matches.filter((candidate) => !fixedById.has(candidate.id))) {
      let placed = false;
      while (!placed) {
        if (followingFixed && candidateDate >= followingFixed)
          throw new Error('已完赛的后续轮次时间已固定，之前没有足够时段完成本轮比赛。');
        if (!validDate(candidateDate) || scannedDays > maxScannedDays)
          throw new Error('可用排程日期不足，无法安全顺延，请调整赛事时段。');
        const onDay = onDays.get(candidateDate) ?? [];
        for (const slot of slots) {
          const candidate = place(match, candidateDate, slot);
          if (!canPlace(candidate, onDay)) continue;
          onDay.push(candidate);
          onDays.set(candidateDate, onDay);
          scheduled.push(candidate);
          reserved.push(candidate);
          placed = true;
          break;
        }
        if (!placed) {
          candidateDate = nextDay(candidateDate);
          scannedDays++;
        }
      }
    }
    for (const match of scheduled) result.set(match.id, match);
    const latest = scheduled
      .map((match) => match.date)
      .sort()
      .at(-1)!;
    if (round !== rounds[rounds.length - 1]) earliest = nextDay(latest);
  }
  const next: Tournament = { ...tournament, matches: [...result.values()].sort(compareMatches) };
  checkSchedule(next);
  return next;
}

/** Restore only placements against an existing, trusted tournament structure. */
export function restoreSchedule(tournament: Tournament, raw: unknown): Tournament {
  if (!Array.isArray(raw) || raw.length !== tournament.matches.length)
    throw new Error('赛程备份须完整包含全部比赛，不能缺少或增加场次。');
  const knownIds = new Set(tournament.matches.map((match) => match.id));
  const placements = new Map<string, Placement>();
  for (const item of raw) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.id !== 'string' ||
      !knownIds.has(item.id) ||
      placements.has(item.id)
    )
      throw new Error('赛程备份包含未知、重复或无效场次。');
    const placement = { id: item.id, date: item.date, time: item.time };
    checkPlacement(tournament, placement);
    placements.set(item.id, placement);
  }
  const next: Tournament = {
    ...tournament,
    matches: tournament.matches
      .map((match) => {
        const placement = placements.get(match.id)!;
        return place(match, placement.date, placement.time);
      })
      .sort(compareMatches),
  };
  checkSchedule(next);
  return next;
}

/** Randomize league start slots while preserving dates, opponents and completed fixtures. */
export function randomizeMatchTimes(
  tournament: Tournament,
  random: () => number = Math.random,
): Tournament {
  checkSchedule(tournament);
  const days = new Map<string, Match[]>();
  for (const match of [...tournament.matches].sort(compareMatches)) {
    if (match.stage !== '小组赛' && match.stage !== '单循环') continue;
    const matches = days.get(match.date) ?? [];
    matches.push(match);
    days.set(match.date, matches);
  }
  const movableDays = [...days.values()]
    .map((matches) => matches.filter((match) => !hasScore(tournament, match.id)))
    .filter(
      (matches) => matches.length > 1 && new Set(matches.map((match) => match.time)).size > 1,
    );
  if (!movableDays.length) return tournament;
  const teamsByMatch = new Map(
    tournament.matches.map((match) => [match.id, knownTeams(tournament, match)]),
  );
  const history = (times: Map<string, string>) => {
    const result = new Map<string, number[]>();
    for (const matches of days.values()) {
      const ordered = [...matches].sort(
        (a, b) =>
          (times.get(a.id) ?? a.time).localeCompare(times.get(b.id) ?? b.time) ||
          a.id.localeCompare(b.id),
      );
      ordered.forEach((match, slot) => {
        for (const team of teamsByMatch.get(match.id)!) {
          const slots = result.get(team) ?? [];
          slots.push(slot);
          result.set(team, slots);
        }
      });
    }
    return result;
  };
  const originallyFixed = new Set(
    [...history(new Map())]
      .filter(([, slots]) => slots.length > 1 && new Set(slots).size === 1)
      .map(([team]) => team),
  );
  const score = (times: Map<string, string>) => {
    let fixed = 0,
      imbalance = 0,
      unrepaired = 0,
      repeats = 0;
    for (const [team, slots] of history(times)) {
      const counts = new Map<number, number>();
      slots.forEach((slot, index) => {
        counts.set(slot, (counts.get(slot) ?? 0) + 1);
        if (index && slot === slots[index - 1]) repeats++;
      });
      if (slots.length > 1 && counts.size === 1) {
        fixed++;
        if (originallyFixed.has(team)) unrepaired++;
      }
      for (const count of counts.values()) imbalance += count * count;
    }
    // Some fixed daily pairings cannot give every team both slots. Prioritize
    // overall balance, then break the teams' existing all-first/all-second runs.
    return [fixed, imbalance, unrepaired, repeats];
  };
  const noWorse = (candidate: number[], best: number[]) => {
    for (let i = 0; i < candidate.length; i++)
      if (candidate[i] !== best[i]) return candidate[i] < best[i];
    return true;
  };
  let best = new Map<string, string>(),
    bestScore = score(best);
  for (let attempt = 0; attempt < 128; attempt++) {
    const times = new Map<string, string>();
    for (const matches of movableDays) {
      const shuffled = matches.map((match) => match.time);
      for (let index = shuffled.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
      }
      matches.forEach((match, index) => times.set(match.id, shuffled[index]));
    }
    const candidateScore = score(times);
    if (noWorse(candidateScore, bestScore)) {
      best = times;
      bestScore = candidateScore;
    }
  }
  if (tournament.matches.every((match) => !best.has(match.id) || best.get(match.id) === match.time))
    return tournament;
  return restoreSchedule(
    tournament,
    tournament.matches.map((match) => ({
      id: match.id,
      date: match.date,
      time: best.get(match.id) ?? match.time,
    })),
  );
}

/** Change the second fixture of each day without reassigning dates or opponents. */
export function standardizeSecondMatchTimes(tournament: Tournament): Tournament {
  checkSchedule(tournament);
  const countByDate = new Map<string, number>();
  const firstTimeByDate = new Map<string, string>();
  const updatedDates = new Set<string>();
  const placements = [...tournament.matches].sort(compareMatches).map((match) => {
    const position = (countByDate.get(match.date) ?? 0) + 1;
    countByDate.set(match.date, position);
    if (position === 1) firstTimeByDate.set(match.date, match.time);
    if (position === 2 && !hasScore(tournament, match.id)) {
      if (firstTimeByDate.get(match.date)! >= '20:15')
        throw new Error(`${match.date} 首场不能晚于或等于20:15，请先调整首场时间。`);
      updatedDates.add(match.date);
    }
    if (position >= 3 && updatedDates.has(match.date) && match.time <= '20:15')
      throw new Error(`${match.date} 后续场次须晚于20:15，请先调整第三场及之后的时间。`);
    return {
      id: match.id,
      date: match.date,
      time: position === 2 && !hasScore(tournament, match.id) ? '20:15' : match.time,
    };
  });
  if (
    placements.every(
      (placement) =>
        placement.time === tournament.matches.find((match) => match.id === placement.id)!.time,
    )
  )
    return tournament;
  return restoreSchedule(tournament, placements);
}
