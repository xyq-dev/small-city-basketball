export interface Tournament {
  publicEventId: string;
  name: string;
  startDate: string;
  endDate: string;
  venueName: string | null;
  status: string;
  displayCity?: string;
  format?: 'ROUND_ROBIN' | 'DOUBLE_ROUND_ROBIN' | 'SINGLE_ELIMINATION' | 'GROUP_KNOCKOUT';
}
export interface Team {
  teamKey: string;
  teamName: string;
}
export interface Standing extends Team {
  rank: number | null;
  tied: boolean;
  wins: number;
  losses: number;
  draws: number;
  leaguePoints: number;
}
export interface Group {
  label: string;
  groupKey: string;
  rows: Standing[];
  tieBreakRequired?: boolean;
}
export interface Round {
  roundNo: number;
  label: string;
  slots: Array<{
    positionNo: number;
    home: Team | null;
    away: Team | null;
    bye: Team | null;
    winner: Team | null;
    publicMatchId: string | null;
    status: string;
  }>;
}
export interface Playin {
  slotCode: string;
  officialOrder?: number | null;
  homeSourceLabel: string;
  awaySourceLabel: string;
  startsAt: string;
  courtName: string;
  publicMatchId: string | null;
  home: Team | null;
  away: Team | null;
  winner: Team | null;
  status: 'WAITING_GROUPS' | 'TIE_BREAK_REQUIRED' | 'READY' | 'PUBLISHED' | 'FINAL';
}
export interface Table {
  publicEventId: string;
  groups?: Group[];
  rows?: Standing[];
  rounds?: Round[];
  bracket?: { publicEventId: string; rounds: Round[] } | null;
  playinSlots?: Playin[];
  roundOf16?: { ready: boolean; qualifiedTeams: { team: Team; sourceLabel: string }[] };
}
// A bye or an unpublished pairing can be the only public reference to a team.
export function participants(table: Table | undefined, games: Game[]): Team[] {
  const teams = new Map<string, Team>();
  function add(team?: Team | null) {
    if (team) teams.set(team.teamKey, team);
  }
  table?.rows?.forEach(add);
  for (const group of table?.groups ?? []) group.rows.forEach(add);
  for (const game of games) {
    add(game.home);
    add(game.away);
  }
  for (const round of table?.rounds ?? table?.bracket?.rounds ?? []) {
    for (const slot of round.slots) {
      add(slot.bye);
      add(slot.home);
      add(slot.away);
    }
  }
  for (const slot of table?.playinSlots ?? []) {
    add(slot.home);
    add(slot.away);
  }
  for (const q of table?.roundOf16?.qualifiedTeams ?? []) add(q.team);
  return [...teams.values()];
}
type Pair<T> = { home: T; away: T };
type Stat = { fouls: number; timeouts: number };
export interface Game extends Pair<Team> {
  publicMatchId: string;
  publicEventId?: string;
  officialOrder?: number | null;
  version?: number;
  collected?: { teamScore: boolean; teamFouls: boolean; teamTimeouts: boolean };
  report?: { title: string; body: string };
  solo?: {
    mode: string;
    plays?: Array<{ period: number; side: 'HOME' | 'AWAY'; value: number } & Pair<number>>;
    report?: { title: string; body: string; homeScore: number; awayScore: number } | null;
  };
  eventName?: string;
  courtName: string | null;
  status: string;
  resultStatus: string;
  groupKey?: string;
  roundNo: number;
  startsAt: string;
  endsAt: string;
  adjudication?: { kind: 'CANCELLED' | 'FORFEIT'; winner?: Team };
  score: Pair<number> | null;
  clock?: {
    period: number;
    remainingMs: number;
    running: boolean;
    anchorServerTime?: string;
    clockVersion?: number;
  } | null;
  serverTime?: string;
  regulationPeriods?: number;
  rules?: { regulationPeriods: number } | null;
  periods?: Array<{ period: number } & Pair<{ score: number }>> | null;
  totals?: Pair<Stat> | null;
  hasPublicVideo?: boolean;
  channelProfile?: { name: string; finderUserName: string };
  liveChannels?: Array<{ platform: string; publicAccountName: string; verifiedAt: string }>;
}
export interface Region {
  id: string;
  name: string;
  level: string;
  parentId: string | null;
}
export interface Area {
  regionId: string;
  catalogVersion: string;
  label: string;
  town: string;
  level: string;
}
export interface Media {
  publicMediaId: string;
  kind: string;
  title: string;
  contentPath?: string;
  externalUrl?: string;
  markers?: { publicMarkerId: string; label: string; startMs: number }[];
}
export class Unavailable extends Error {
  constructor() {
    super('公开链接已失效或内容已撤回');
  }
}
export function publicId(x: unknown): string {
  if (typeof x !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(x)) throw new Unavailable();
  return x;
}
export function scoped<T extends { publicEventId?: string; publicMatchId?: string }>(
  row: T,
  id: string,
  match?: string,
): T {
  if (!row || row.publicEventId !== id || (match && row.publicMatchId !== match))
    throw new Unavailable();
  return row;
}
export function validateTeam(t: Team) {
  if (
    !t ||
    typeof t.teamName !== 'string' ||
    !t.teamName.trim() ||
    !/^[a-zA-Z0-9_-]{22}$/.test(t.teamKey)
  )
    throw new Error('球队资料无效');
}
const points = (v: number) => Number.isSafeInteger(v) && v >= 0;
export function game(raw: Game, id: string): Game {
  publicId(raw.publicMatchId);
  if (raw.publicEventId != null && raw.publicEventId !== id) throw new Unavailable();
  validateTeam(raw.home);
  validateTeam(raw.away);
  if (raw.adjudication || raw.status === 'CANCELLED') {
    if (raw.adjudication && !['CANCELLED', 'FORFEIT'].includes(raw.adjudication.kind))
      throw new Error('裁定资料无效');
    return {
      ...raw,
      score: null,
      clock: null,
      totals: null,
      periods: null,
      liveChannels: [],
      channelProfile: undefined,
      hasPublicVideo: false,
      report: undefined,
      solo: undefined,
    };
  }
  if (raw.score && (!points(raw.score.home) || !points(raw.score.away)))
    throw new Error('比分无效');
  return raw;
}
export const isLive = (m: Game) => !m.adjudication && ['LIVE', 'IN_PROGRESS'].includes(m.status);
export const isNext = (m: Game) => !m.adjudication && ['READY', 'SCHEDULED'].includes(m.status);
export function stage(m: Game) {
  const label = m.groupKey ? m.groupKey + '组' : m.roundNo ? '第' + m.roundNo + '轮' : '';
  return m.officialOrder
    ? ['第' + m.officialOrder + '场', label].filter(Boolean).join(' · ')
    : label;
}
export function eventStatus(t: Tournament) {
  if (t.status === 'CANCELLED') return '已取消';
  if (t.status === 'RUNNING') return '进行中';
  if (t.status === 'SCHEDULED') return '即将开始';
  return ['COMPLETED', 'ARCHIVED'].includes(t.status) ? '已结束' : '已发布';
}
export function status(m: Game) {
  if (m.adjudication) return m.adjudication.kind === 'CANCELLED' ? '已取消' : '弃权裁定';
  if (isLive(m)) return '进行中';
  if (isNext(m)) return '待开赛';
  if (m.status === 'PAUSED') return '暂停';
  if (m.status === 'PENDING_CONFIRMATION') return '待确认';
  if (m.status === 'POSTPONED') return '已延期';
  if (m.status === 'CANCELLED') return '已取消';
  return m.status === 'FINAL' ? '已结束' : m.status === 'FINISHED' ? '待确认' : '待公布';
}
export function result(m: Game) {
  if (m.adjudication)
    return m.adjudication.kind === 'CANCELLED'
      ? '本场取消，不产生胜负'
      : '裁定胜方 · ' + (m.adjudication.winner?.teamName || '以公示为准');
  if (m.status === 'CANCELLED') return '本场取消，不产生胜负';
  if (m.resultStatus === 'REQUIRES_RECONFIRMATION') return '更正后待重新确认';
  return m.resultStatus === 'CONFIRMED' ? '正式赛果已确认' : '赛果尚未确认';
}
export function mask(m: Game) {
  return m.score ? m.score.home + ' : ' + m.score.away : 'VS';
}
export function badge(t: Team) {
  let hash = 0;
  for (const c of t.teamKey) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return '/static/badges/' + (hash % 6) + '.svg';
}
export function china(ms: number) {
  return Number.isFinite(ms) ? new Date(ms + 28800000).toISOString() : '';
}
export const dayOf = (m: Pick<Game, 'startsAt'>) => china(Date.parse(m.startsAt)).slice(0, 10);
export const timeOf = (m: Pick<Game, 'startsAt'>) =>
  china(Date.parse(m.startsAt)).slice(11, 16) || '待定';
export const short = (s: string) => (s ? s.slice(5, 10).replace('-', '/') : '待定');
export function days(rows: Pick<Game, 'startsAt'>[], now = Date.now()) {
  const today = china(now).slice(0, 10);
  return Array.from(new Set(rows.map(dayOf).filter(Boolean)))
    .sort()
    .map((key) => {
      const t = Date.parse(key + 'T00:00:00Z');
      const diff = (t - Date.parse(today + 'T00:00:00Z')) / 86400000;
      return {
        key,
        label: Number(key.slice(5, 7)) + '/' + Number(key.slice(8)),
        weekday:
          ['昨天', '今天', '明天'][diff + 1] || '周' + '日一二三四五六'[new Date(t).getUTCDay()],
      };
    });
}
export function focus(rows: Game[], now = Date.now()) {
  const valid = rows.filter(
    (m) => !m.adjudication && !['CANCELLED', 'POSTPONED'].includes(m.status),
  );
  // A delayed tip-off does not become a live game until the scorer starts it.
  const waiting = valid.find(
    (m) => isNext(m) && Date.parse(m.startsAt) <= now && now < Date.parse(m.endsAt),
  );
  const future = valid.filter((m) => isNext(m) && Date.parse(m.startsAt) >= now);
  const first = valid.find(isLive) || waiting || future[0] || valid[valid.length - 1] || rows[0];
  return { first, next: future.find((m) => m.publicMatchId !== first?.publicMatchId) };
}
export function clock(m: Game, receivedAt: number, now: number) {
  const c = m.clock;
  if (
    !c ||
    !isLive(m) ||
    !Number.isSafeInteger(c.period) ||
    c.period < 1 ||
    !Number.isSafeInteger(c.remainingMs) ||
    c.remainingMs < 0 ||
    typeof c.running !== 'boolean'
  )
    return '';
  const delta = c.running
    ? Math.max(
        0,
        Date.parse(m.serverTime || '') +
          Math.max(now - receivedAt, 0) -
          Date.parse(c.anchorServerTime || ''),
      )
    : 0;
  if (!Number.isFinite(delta)) return '';
  const s = Math.ceil(Math.max(0, c.remainingMs - delta) / 1000);
  const regulation = m.rules?.regulationPeriods ?? m.regulationPeriods;
  const title =
    regulation && c.period > regulation ? '加时' + (c.period - regulation) : '第' + c.period + '节';
  return (
    title +
    '  ' +
    String(Math.floor(s / 60)).padStart(2, '0') +
    ':' +
    String(s % 60).padStart(2, '0')
  );
}
// Do not infer quarters from older totals or an incomplete correction.
export function columns(m: Game) {
  const p = m.periods,
    n = m.rules?.regulationPeriods,
    score = m.score;
  if (
    !score ||
    !p?.length ||
    !n ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 8 ||
    p.length !== (m.clock?.period ?? p.length)
  )
    return [];
  if (p.some((v, i) => v?.period !== i + 1 || !points(v.home?.score) || !points(v.away?.score)))
    return [];
  if (
    (['home', 'away'] as const).some(
      (side) => p.reduce((total, v) => total + v[side].score, 0) !== score[side],
    )
  )
    return [];
  return Array.from({ length: Math.max(n, p.length) }, (_, i) => ({
    title: i < n ? '一二三四五六七八'[i] + '节' : '加时' + (i - n + 1),
    home: p[i]?.home.score ?? '—',
    away: p[i]?.away.score ?? '—',
  }));
}
