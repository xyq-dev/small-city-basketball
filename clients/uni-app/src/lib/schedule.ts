import { dayOf, isLive, isNext, stage, type Game, type Playin } from './model';

export type Fixture =
  | { key: string; startsAt: string; game: Game; slot?: Playin }
  | { key: string; startsAt: string; slot: Playin; game?: undefined };

// A placement is not a match. It cannot carry a made-up score, team key or navigation ID.
export function calendar(games: Game[], slots: Playin[] = []): Fixture[] {
  const rows: Fixture[] = games.map((game) => ({
    key: game.publicMatchId,
    startsAt: game.startsAt,
    game,
  }));
  const byId = new Map(rows.map((r) => [r.key, r]));
  const byOrder = new Map(rows.map((r) => [r.game?.officialOrder, r]));
  for (const slot of slots) {
    // Publication can overlap two reads. Keep the public match authoritative
    // and retain its slot for stage, source and slot-code search.
    const published =
      (slot.publicMatchId && byId.get(slot.publicMatchId)) ||
      (slot.officialOrder && byOrder.get(slot.officialOrder));
    if (published) {
      published.slot = slot;
      continue;
    }
    rows.push({ key: 'slot:' + slot.slotCode, startsAt: slot.startsAt, slot });
  }
  const when = (item: Fixture) => Date.parse(item.startsAt) || Number.MAX_SAFE_INTEGER;
  const order = (item: Fixture) =>
    (item.game || item.slot).officialOrder ?? Number.MAX_SAFE_INTEGER;
  return rows.sort((a, b) => when(a) - when(b) || order(a) - order(b));
}
export const filters = ['全部', '进行中', '待开赛', '已完赛', '关注'] as const;
export type Filter = (typeof filters)[number];
export function selectFixtures(
  rows: Fixture[],
  date: string,
  filter: Filter,
  query: string,
  followed: Set<string>,
) {
  const keyword = query.trim().toLowerCase();
  return rows.filter(({ game, slot, startsAt }) => {
    if (date && dayOf({ startsAt }) !== date) return false;
    const item = game || slot;
    if (filter === '进行中' && !(game && isLive(game))) return false;
    if (filter === '待开赛' && (game ? !isNext(game) : slot.status === 'FINAL')) return false;
    if (
      filter === '已完赛' &&
      !(game
        ? ['FINAL', 'PENDING_CONFIRMATION', 'FINISHED'].includes(game.status) &&
          game.adjudication?.kind !== 'CANCELLED'
        : slot.status === 'FINAL')
    )
      return false;
    if (filter === '关注' && ![item.home, item.away].some((t) => t && followed.has(t.teamKey)))
      return false;
    return (
      !keyword ||
      [
        item.home?.teamName,
        item.away?.teamName,
        item.courtName,
        item.officialOrder && '第' + item.officialOrder + '场',
        game && stage(game),
        slot && '附加赛',
        slot?.slotCode,
        slot?.officialOrder && '第' + slot.officialOrder + '场',
        slot?.homeSourceLabel,
        slot?.awaySourceLabel,
      ].some((s) => typeof s === 'string' && s.toLowerCase().includes(keyword))
    );
  });
}
export function slotNote(slot: Playin) {
  if (slot.status === 'TIE_BREAK_REQUIRED') return '待抽签';
  if (slot.status === 'FINAL') return slot.winner ? slot.winner.teamName + ' 晋级' : '已结束';
  if (slot.status === 'WAITING_GROUPS') return '待小组赛结果';
  return '待公布';
}
