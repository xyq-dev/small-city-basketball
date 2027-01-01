import { china, isLive, isNext, type Game } from './model';

// The version and clock are independent of the score. A later correction can subtract points.
export function isOlder(previous: Game | undefined, value: Game) {
  if (!previous || previous.publicMatchId !== value.publicMatchId) return false;
  if (value.version != null && previous.version != null && value.version !== previous.version)
    return value.version < previous.version;
  const nextClock = value.clock?.clockVersion,
    oldClock = previous.clock?.clockVersion;
  if (nextClock != null && oldClock != null && nextClock !== oldClock) return nextClock < oldClock;
  return Date.parse(value.serverTime || '') < Date.parse(previous.serverTime || '');
}
export function pollMs(value?: Game) {
  if (!value) return 5000;
  if (isLive(value)) return 2000;
  if (value.status === 'PENDING_CONFIRMATION' || value.status === 'READY') return 5000;
  if (
    isNext(value) &&
    Math.abs(Date.parse(value.startsAt) - Date.parse(value.serverTime || '')) <= 3600000
  )
    return 5000;
  return 30000;
}
export function asOf(game: Game, receivedAt: number) {
  const time = Date.parse(game.serverTime || '');
  return china(Number.isFinite(time) ? time : receivedAt).slice(11, 19);
}
const points = (n: number) => Number.isSafeInteger(n) && n >= 0;
export function lastScores(m: Game) {
  const plays = m.solo?.plays;
  if (!isLive(m) || !m.score || m.solo?.mode !== 'SYNC' || !Array.isArray(plays)) return [];
  const output = [];
  let { home, away } = m.score;
  for (const p of plays.slice(0, 2)) {
    if (
      !p ||
      p.home !== home ||
      p.away !== away ||
      !points(p.period) ||
      !p.period ||
      !points(p.value) ||
      !p.value ||
      !['HOME', 'AWAY'].includes(p.side)
    )
      return [];
    if (p.side === 'HOME') home -= p.value;
    else away -= p.value;
    if (home < 0 || away < 0) return [];
    output.push({ ...p, team: p.side === 'HOME' ? m.home.teamName : m.away.teamName });
  }
  return output;
}
export function gameReport(m: Game) {
  if (m.adjudication) return;
  if (m.status === 'FINAL' && m.resultStatus === 'CONFIRMED' && m.report)
    return { title: m.report.title, body: m.report.body, manualScore: '' };
  const r = m.solo?.report;
  if (
    m.solo?.mode === 'MANUAL' &&
    !m.score &&
    !m.collected?.teamScore &&
    isNext(m) &&
    r &&
    points(r.homeScore) &&
    points(r.awayScore)
  ) {
    return { title: r.title, body: r.body, manualScore: r.homeScore + ' : ' + r.awayScore };
  }
}
