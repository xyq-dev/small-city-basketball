import { randomBytes } from 'node:crypto';
import { circlePairings } from './scheduling-domain.js';
import { prepareImport } from './organizer-import.js';
import { requestFingerprint } from './recruitment-domain.js';
import { invalid } from './validation.js';

type Team = { entryId: string; teamId: string; teamName: string; group: string };
type NoticeSlot = {
  slotCode: string;
  officialOrder: number;
  homeGroupKey: string;
  homeGroupRank: number;
  awayGroupKey: string;
  awayGroupRank: number;
  startsAt: string;
  endsAt: string;
  courtName: string;
};
type NoticeRow = {
  home: string;
  away: string;
  date: string;
  time: string;
  court: string;
  group: string;
  officialOrder: number;
  durationMinutes: number;
  roundNo: number;
  positionNo: number;
};
export type ScheduleNotice = {
  publicEventId: string;
  createdAt: string;
  durationMinutes: number;
  city: string | null;
  hash: string;
  teams: Array<Team & { teamKey: string }>;
  rows: Array<NoticeRow & { publicMatchId: string }>;
  slots: NoticeSlot[];
};

export function canAnnounce(
  format: string,
  status: string,
  locked: boolean,
  frozen: boolean,
  teamCount: number,
) {
  return (
    format === 'GROUP_KNOCKOUT' &&
    ['REGISTRATION_OPEN', 'REGISTRATION_CLOSED'].includes(status) &&
    locked &&
    !frozen &&
    teamCount === 32
  );
}

// Use the same venue, calendar, orientation and gap checks as formal import. No
// freeze, roster, public match link, court reservation or scoring state is created.
export function planNotice(input: {
  event: Parameters<typeof prepareImport>[2];
  body: Record<string, unknown>;
  teams: Team[];
  courts: Parameters<typeof prepareImport>[3];
  bookings: Parameters<typeof prepareImport>[5];
  slots: Array<
    Omit<NoticeSlot, 'officialOrder'> & { officialOrder: number | null; courtId: string }
  >;
  city: string | null;
}) {
  const { event, body, teams, courts, bookings = [], city } = input;
  if (
    body.mode !== 'EXTERNAL_OFFICIAL' ||
    teams.length !== 32 ||
    new Set(teams.map((t) => t.teamId)).size !== 32 ||
    input.slots.length !== 8
  )
    invalid('先发赛程需要32支不同球队、48场小组赛和8场附加赛');
  const slots = input.slots.map((s, i) => {
    if (
      s.officialOrder !== 49 + i ||
      s.slotCode !== 'P0' + (i + 1) ||
      s.homeGroupRank === s.awayGroupRank
    )
      invalid('请按 P01 至 P08、场序 49 至 56 填写附加赛，按不同组第2名和第3名交叉对阵');
    if (
      bookings.some(
        (b) =>
          b.resources.includes('court:' + s.courtId) &&
          b.start < Date.parse(s.endsAt) &&
          b.end > Date.parse(s.startsAt),
      )
    )
      invalid('附加赛场地已有占用');
    return {
      slotCode: s.slotCode,
      officialOrder: s.officialOrder,
      homeGroupKey: s.homeGroupKey,
      homeGroupRank: s.homeGroupRank,
      awayGroupKey: s.awayGroupKey,
      awayGroupRank: s.awayGroupRank,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      courtName: s.courtName,
    };
  });
  const { rows, groupConfig, shortGapWarnings, conflicts } = prepareImport(
    { rows: body.rows, durationMinutes: body.durationMinutes, mode: body.mode },
    { entries: teams },
    event,
    courts,
    new Map(teams.filter((t) => t.group).map((t) => [t.entryId, t.group])),
    bookings,
    { advancementMode: 'GROUP_PLAYIN_TOP16' },
  );
  if (rows.length !== 48 || groupConfig?.groupCount !== 8)
    invalid('请录入A至H每组4队、6场单循环赛程');
  const membership = new Map<string, string>();
  for (const r of rows) for (const team of [r.home, r.away]) membership.set(team, r.group);
  const grouped = teams.map((t) => ({ ...t, group: membership.get(t.teamName) ?? '' }));
  const matches: NoticeRow[] = [];
  for (const [i, key] of [...'ABCDEFGH'].entries()) {
    const group = grouped
      .filter((t) => t.group === key)
      .map((t) => t.teamName)
      .sort();
    if (group.length !== 4) invalid('每组必须4支球队');
    for (const f of circlePairings(group).fixtures) {
      const r = rows.find(
        (row) =>
          (row.home === f.homeEntryId && row.away === f.awayEntryId) ||
          (row.home === f.awayEntryId && row.away === f.homeEntryId),
      );
      if (!r || !r.officialOrder || r.officialOrder > 48 || !r.plannedDurationMinutes)
        invalid('请完整填写不重复的1–48场次和全部组内对阵');
      matches.push({
        group: key,
        home: r.home,
        away: r.away,
        court: r.court,
        date: r.date,
        time: r.time,
        officialOrder: r.officialOrder,
        durationMinutes: r.plannedDurationMinutes,
        roundNo: f.roundNo,
        positionNo: i * 2 + f.positionNo,
      });
    }
  }
  matches.sort((a, b) => a.officialOrder - b.officialOrder);
  const endGroup = Math.max(
    ...matches.map(
      (m) => Date.parse(m.date + 'T' + m.time + ':00+08:00') + m.durationMinutes * 60000,
    ),
  );
  if (slots.some((s) => Date.parse(s.startsAt) < endGroup)) invalid('附加赛必须排在全部小组赛后');
  const hash = requestFingerprint({
    eventId: event.id,
    version: event.version,
    teams: grouped,
    matches,
    slots,
    city,
    durationMinutes: body.durationMinutes,
    courts,
  });
  const view = {
    rows,
    shortGapWarnings,
    requiresShortGapConfirmation: shortGapWarnings.some((w) => w.requiresConfirmation),
    conflicts,
    method: 'RULES',
    mode: body.mode,
    hash,
    slots,
    city,
  };
  return {
    view,
    materialize: (): ScheduleNotice => ({
      hash,
      city,
      durationMinutes: Number(body.durationMinutes),
      createdAt: new Date().toISOString(),
      publicEventId: randomBytes(32).toString('base64url'),
      slots,
      teams: grouped.map((t) => ({ ...t, teamKey: randomBytes(16).toString('base64url') })),
      rows: matches.map((m) => ({ ...m, publicMatchId: randomBytes(32).toString('base64url') })),
    }),
  };
}
