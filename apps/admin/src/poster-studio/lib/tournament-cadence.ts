import { resolveMatch, type Match, type Tournament } from './tournament';
import { restoreSchedule } from './tournament-schedule';

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00.000Z`) / 86400000;
const hasScore = (tournament: Tournament, match: Match) =>
  Object.prototype.hasOwnProperty.call(tournament.scores, match.id);
const matchNumber = (match: Match) =>
  Number(match.id.match(/\d+$/)?.[0] ?? Number.MAX_SAFE_INTEGER);
const compareIds = (a: Match, b: Match) =>
  matchNumber(a) - matchNumber(b) || a.id.localeCompare(b.id);
const chronological = (a: Match, b: Match) =>
  a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || compareIds(a, b);

function addDays(date: string, days: number) {
  const value = dayNumber(date) + days;
  if (
    !Number.isFinite(value) ||
    value > dayNumber('2100-12-31') ||
    value < dayNumber('1900-01-01')
  ) {
    throw new Error('隔日排程超出可用日期范围（1900–2100 年），请提前赛事开始日期。');
  }
  return new Date(value * 86400000).toISOString().slice(0, 10);
}

function dailyTimes(tournament: Tournament) {
  const { startTime, slotsPerDay, matchMinutes, gapMinutes } = tournament.config;
  const start = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3));
  const times = Array.from({ length: slotsPerDay }, (_, index) => {
    const value = start + index * (matchMinutes + gapMinutes);
    return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  });
  // Keep the established second start without imposing estimated duration on it.
  if (times.length > 1 && times[0] < '20:15' && (times.length === 2 || times[2] > '20:15'))
    times[1] = '20:15';
  return times;
}

function arrange(
  tournament: Tournament,
  firstGroup?: 'A' | 'B',
  random?: () => number,
): Tournament {
  // Validate structure before calculating dates, including manually overridden times.
  restoreSchedule(tournament, tournament.matches);
  const participants = new Map(
    tournament.matches.map((match) => {
      const resolved = resolveMatch(tournament, match);
      return [
        match.id,
        [resolved.home?.id, resolved.away?.id].filter((id): id is string => !!id),
      ] as const;
    }),
  );
  const groups = new Map(tournament.teams.map((team) => [team.id, team.group]));
  const groupOf = (match: Match) =>
    match.stage === '小组赛' && match.home.type === 'team'
      ? groups.get(match.home.teamId)
      : undefined;
  const leadingGroup =
    firstGroup ?? [...tournament.matches].sort(chronological).map(groupOf).find(Boolean) ?? 'A';
  const groupOrder = (match: Match) =>
    groupOf(match) === leadingGroup ? 0 : groupOf(match) ? 1 : 2;
  let ordered = [...tournament.matches].sort(
    (a, b) => a.round - b.round || groupOrder(a) - groupOrder(b) || compareIds(a, b),
  );
  if (random) {
    const shuffle = (matches: Match[]) => {
      for (let index = matches.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        [matches[index], matches[other]] = [matches[other], matches[index]];
      }
      return matches;
    };
    ordered = [...new Set(ordered.map((match) => match.round))].flatMap((round) => {
      const matches = ordered.filter((match) => match.round === round);
      const a = shuffle(matches.filter((match) => groupOf(match) === 'A'));
      const b = shuffle(matches.filter((match) => groupOf(match) === 'B'));
      if (!a.length && !b.length) return matches;
      const first = random() < 0.5 ? a : b;
      const second = first === a ? b : a;
      const interleaved: Match[] = [];
      for (let index = 0; index < Math.max(first.length, second.length); index++) {
        if (first[index]) interleaved.push(first[index]);
        if (second[index]) interleaved.push(second[index]);
      }
      return [...interleaved, ...matches.filter((match) => !groupOf(match))];
    });
  }
  const rounds = [...new Set(ordered.map((match) => match.round))];
  const fixed = ordered.filter((match) => hasScore(tournament, match));
  const reserved = [...fixed];
  const result = new Map(fixed.map((match) => [match.id, match]));
  const onDays = new Map<string, Match[]>();
  for (const match of fixed) {
    const onDay = onDays.get(match.date) ?? [];
    for (const prior of fixed) {
      if (prior.id === match.id) continue;
      if (
        Math.abs(dayNumber(prior.date) - dayNumber(match.date)) < 2 &&
        participants.get(prior.id)!.some((team) => participants.get(match.id)!.includes(team))
      ) {
        throw new Error(
          '已完赛记录中同一球队存在连续比赛日期，无法改为隔日赛程；已完赛记录保持不变。',
        );
      }
    }
    onDay.push(match);
    onDays.set(match.date, onDay);
  }
  const times = dailyTimes(tournament);
  const lastDates = new Map<string, string>();
  let previousEnd = '';
  for (const round of rounds) {
    const matches = ordered.filter((match) => match.round === round);
    const isLeague = matches.every((match) => match.stage === '小组赛' || match.stage === '单循环');
    const roundStart = previousEnd
      ? addDays(previousEnd, isLeague ? 1 : 2)
      : tournament.config.startDate;
    const followingFixed = fixed
      .filter((match) => match.round > round)
      .map((match) => match.date)
      .sort()[0];
    for (const match of matches.filter((match) => hasScore(tournament, match))) {
      if (match.date < roundStart)
        throw new Error(
          '已完赛场次日期已固定，无法满足每队隔日比赛及前后轮次顺序；已完赛记录保持不变。',
        );
    }
    const unplayed = matches.filter((match) => !hasScore(tournament, match));
    let batches = unplayed.map((match) => [match]);
    if (random && tournament.config.slotsPerDay >= 2) {
      const a = unplayed.filter((match) => groupOf(match) === 'A');
      const b = unplayed.filter((match) => groupOf(match) === 'B');
      const firstGrouped = unplayed.find((match) => groupOf(match));
      const first = firstGrouped && groupOf(firstGrouped) === 'B' ? b : a;
      const second = first === a ? b : a;
      batches = [];
      // Pair opposite groups before selecting a day; both matches must have
      // enough rest on that date. Fixed records and uneven groups may leave singles.
      while (first.length && second.length) batches.push([first.shift()!, second.shift()!]);
      batches.push(
        ...[...first, ...second, ...unplayed.filter((match) => !groupOf(match))].map((match) => [
          match,
        ]),
      );
    }
    for (const batch of batches) {
      let date = roundStart;
      for (const team of batch.flatMap((match) => participants.get(match.id)!)) {
        const prior = lastDates.get(team);
        if (prior) date = [date, addDays(prior, 2)].sort().at(-1)!;
      }
      let placed = false;
      const maxScannedDays = tournament.matches.length * 4 + 64;
      for (let scanned = 0; !placed && scanned <= maxScannedDays; scanned++) {
        if (followingFixed && date >= followingFixed) {
          throw new Error(
            '后续已完赛场次日期已固定，之前没有足够日期安排隔日比赛；已完赛记录保持不变。',
          );
        }
        const onDay = onDays.get(date) ?? [];
        const availableDay =
          onDay.length + batch.length <= tournament.config.slotsPerDay &&
          onDay.every((prior) => prior.round === round) &&
          batch.every((match) =>
            reserved.every(
              (prior) =>
                Math.abs(dayNumber(prior.date) - dayNumber(date)) >= 2 ||
                !participants
                  .get(prior.id)!
                  .some((team) => participants.get(match.id)!.includes(team)),
            ),
          );
        if (availableDay) {
          const availableTimes = times.filter((slot) =>
            onDay.every((prior) => prior.time !== slot),
          );
          if (availableTimes.length >= batch.length) {
            batch.forEach((match, index) => {
              const time = availableTimes[index];
              const scheduled =
                match.date === date && match.time === time ? match : { ...match, date, time };
              result.set(match.id, scheduled);
              reserved.push(scheduled);
              onDay.push(scheduled);
              for (const team of participants.get(match.id)!) lastDates.set(team, date);
            });
            onDays.set(date, onDay);
            placed = true;
          }
        }
        if (!placed) date = addDays(date, 1);
      }
      if (!placed) throw new Error('可用日期不足，无法安排每队隔日比赛；原赛程保持不变。');
    }
    const arranged = matches.map((match) => result.get(match.id)!);
    previousEnd = arranged
      .map((match) => match.date)
      .sort()
      .at(-1)!;
    for (const match of arranged)
      for (const team of participants.get(match.id)!) {
        const prior = lastDates.get(team);
        if (!prior || match.date > prior) lastDates.set(team, match.date);
      }
  }
  const placements = tournament.matches.map((match) => result.get(match.id)!);
  if (
    placements.every(
      (match, index) =>
        match.date === tournament.matches[index].date &&
        match.time === tournament.matches[index].time,
    )
  )
    return tournament;
  return restoreSchedule(tournament, placements);
}

/** Rebuild unplayed dates so every team has at least one calendar day of rest. */
export function arrangeAlternateDays(tournament: Tournament, firstGroup?: 'A' | 'B'): Tournament {
  return arrange(tournament, firstGroup);
}

/** Prefer one group-A and one group-B fixture each evening, preserving team rest. */
export function arrangeCrossGroupMatches(
  tournament: Tournament,
  random: () => number = Math.random,
): Tournament {
  return arrange(tournament, undefined, random);
}
