import type {
  RegistrationFreezeData,
  SchedulePolicy,
  GroupKnockoutConfig,
} from '@small-city-basketball/contracts';
import { objectInput, invalid, text } from './validation.js';
import {
  parseSchedulePolicy,
  parseScheduleTimestamp,
  generatePairings,
} from './scheduling-domain.js';
import { generateGroupPairings } from './group-knockout-domain.js';
import { requestFingerprint } from './recruitment-domain.js';
type Slot = { date: string; time: string; court: string };
export type ImportedGame = Slot & { group: string; home: string; away: string };
type Conflict = { index: number; message: string; suggestion?: Slot };
type Court = { name: string; id: string };
type Booking = { start: number; end: number; resources: string[] };
const pairs = (a: string, b: string) => [a, b].sort().join('|');
const local = (ms: number) => new Date(ms + 28800000).toISOString();
const parseRow = (raw: unknown): ImportedGame => {
  const r = objectInput(raw, ['date', 'time', 'court', 'group', 'home', 'away']);
  return {
    home: text(r.home, 'home', 1, 80),
    away: text(r.away, 'away', 1, 80),
    date: text(r.date, 'date', 10, 10),
    time: text(r.time, 'time', 5, 5),
    court: text(r.court, 'court', 1, 80),
    group: text(r.group ?? '', 'group', 0, 2)
      .toUpperCase()
      .replace(/组$/, ''),
  };
};
export function planImport(
  raw: unknown,
  freeze: RegistrationFreezeData,
  event: { id: string; version: number; format: string; start_date: string; end_date: string },
  courts: Court[],
  declared: Map<string, string>,
  bookings: Booking[] = [],
) {
  const input = objectInput(raw, ['rows', 'durationMinutes', 'hash', 'expectedEventVersion']);
  if (!Array.isArray(input.rows) || input.rows.length < 1 || input.rows.length > 496)
    invalid('请导入完整赛程，最多 496 场');
  const rows = input.rows.map(parseRow);
  if (
    !Number.isInteger(input.durationMinutes) ||
    Number(input.durationMinutes) < 1 ||
    Number(input.durationMinutes) > 1440
  )
    invalid('请核对每场时长');
  const duration = Number(input.durationMinutes) * 60000;
  const grouped = event.format === 'GROUP_KNOCKOUT';
  if (!grouped && event.format !== 'ROUND_ROBIN') invalid('当前支持单循环与分组淘汰的小组赛导入');
  const entries = new Map(freeze.entries.map((e) => [e.teamName, e]));
  if (entries.size !== freeze.entries.length) invalid('存在同名球队，请先核对冻结名单');
  const membership = new Map<string, string>();
  const games = new Map<string, { index: number; start: number; courtId: string }>();
  const homePairs: [string, string][] = [];
  const slots: Booking[] = [];
  const courtSet = new Set<string>();
  const from = Date.parse(event.start_date + 'T00:00:00+08:00'),
    until = Date.parse(event.end_date + 'T00:00:00+08:00') + 86400000;
  rows.forEach((row, index) => {
    const home = entries.get(row.home),
      away = entries.get(row.away);
    const court = courts.find((c) => c.name === row.court);
    if (!court || !home || !away || home === away)
      invalid('第 ' + (index + 1) + ' 场请核对本届冻结队名和启用场地');
    if (grouped) {
      row.group ||= declared.get(home.entryId) ?? declared.get(away.entryId) ?? '';
      if (!/^[A-H]$/.test(row.group)) invalid('分组赛请注明 A 至 H 组');
      for (const team of [home, away]) {
        const current = membership.get(team.entryId) ?? declared.get(team.entryId);
        if (current && current !== row.group) invalid(team.teamName + ' 的分组不一致');
        membership.set(team.entryId, row.group);
      }
    }
    const key = pairs(home.entryId, away.entryId);
    if (games.has(key)) invalid(row.home + '与' + row.away + '重复对阵');
    const start = Date.parse(parseScheduleTimestamp(row.date + 'T' + row.time + ':00+08:00'));
    if (start < from || start + duration > until) invalid('第 ' + (index + 1) + ' 场超出赛事日期');
    games.set(key, { index, start, courtId: court.id });
    courtSet.add(court.id);
    homePairs.push([home.entryId, away.entryId]);
    slots.push({
      start,
      end: start + duration,
      resources: ['court:' + court.id, 'team:' + home.teamId, 'team:' + away.teamId],
    });
  });
  let groupConfig: GroupKnockoutConfig | null = null;
  if (grouped) {
    const count = new Set(membership.values()).size;
    if (![2, 4, 8].includes(count) || membership.size !== entries.size)
      invalid('分组须完整覆盖冻结球队，支持 2、4 或 8 组');
    // Use the same snake order that the publication constraint and final bracket replay use.
    const bins = Array.from({ length: count }, (_, i) =>
      [...membership]
        .filter(([, key]) => key === String.fromCharCode(65 + i))
        .map(([id]) => id)
        .sort(),
    );
    const importedOrder = Array.from({ length: entries.size }, (_, i) => {
      const band = Math.floor(i / count),
        col = i % count;
      const id = bins[band % 2 ? count - 1 - col : col]?.[band];
      if (!id) invalid('请按 A 组起连续、均衡分组');
      return id;
    });
    groupConfig = { groupCount: count as 2 | 4 | 8, seededEntryIds: [], importedOrder };
  }
  const policy: SchedulePolicy = parseSchedulePolicy({
    slotDurationMinutes: input.durationMinutes,
    minRestMinutes: 0,
    minLocalDayGap: 0,
    importedHomePairs: homePairs,
    courtWindows: [...courtSet].map((courtId) => ({
      courtId,
      startsAt: new Date(from).toISOString(),
      endsAt: new Date(until).toISOString(),
    })),
  });
  const hash = requestFingerprint({
    rows,
    policy,
    groupConfig,
    eventId: event.id,
    version: event.version,
    freezeId: freeze.id,
  });
  const generated = groupConfig
    ? generateGroupPairings(freeze, policy, hash, groupConfig)
    : generatePairings(freeze, policy, hash);
  if (generated.fixtures.length !== rows.length) invalid('场次数和赛制不一致，请导入完整循环赛程');
  const indexes = new Map<string, number>();
  for (const f of generated.fixtures) {
    const game = games.get(pairs(f.homeEntryId, f.awayEntryId));
    if (!game) invalid('缺少应有对阵');
    indexes.set(f.fixtureKey, game.index);
    f.courtId = game.courtId;
    f.startsAt = new Date(game.start).toISOString();
    f.endsAt = new Date(game.start + duration).toISOString();
  }
  const conflicts: Conflict[] = [];
  const busy = [...slots, ...bookings];
  for (const [index, slot] of slots.entries()) {
    const overlap = (start: number, all: boolean) =>
      busy.find(
        (b, j) =>
          j !== index &&
          (all || j < index || j >= slots.length) &&
          start < b.end &&
          b.start < start + duration &&
          slot.resources.some((k) => b.resources.includes(k)),
      );
    const hit = overlap(slot.start, false);
    if (!hit) continue;
    const conflict: Conflict = {
      index,
      message: hit.resources.includes(slot.resources[0]!) ? '场地时间冲突' : '球队时间冲突',
    };
    let t = hit.end;
    for (let i = 0; i < 96 && t + duration <= until; i++) {
      const next = overlap(t, true);
      if (next) {
        t = next.end;
        continue;
      }
      if (local(t).slice(0, 10) === rows[index]!.date) {
        conflict.suggestion = {
          date: local(t).slice(0, 10),
          time: local(t).slice(11, 16),
          court: rows[index]!.court,
        };
      }
      break;
    }
    conflicts.push(conflict);
  }
  return {
    view: { rows, conflicts, method: 'RULES', hash },
    policy,
    groupConfig,
    generated,
    indexes,
  };
}
