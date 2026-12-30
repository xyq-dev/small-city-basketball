import type {
  RegistrationFreezeData,
  SchedulePolicy,
  GroupKnockoutConfig,
  GroupAdvancementMode,
  PlayinPairRule,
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
export type ImportedGame = Slot & {
  group: string;
  home: string;
  away: string;
  officialOrder?: number;
  durationMinutes?: number;
  plannedDurationMinutes?: number;
};
export type ShortGapWarning = {
  index: number;
  nextIndex: number;
  officialOrder: number | null;
  nextOfficialOrder: number | null;
  date: string;
  time: string;
  nextTime: string;
  court: string;
  gapMinutes: number;
  suggestedDurationMinutes: number;
  severity: 'NOTICE' | 'HIGH';
  requiresConfirmation: boolean;
  message: string;
};
type Conflict = { index: number; message: string; suggestion?: Slot };
type Court = { name: string; id: string };
type Booking = { start: number; end: number; resources: string[] };
const pairs = (a: string, b: string) => [a, b].sort().join('|');
const local = (ms: number) => new Date(ms + 28800000).toISOString();
const MIN_OFFICIAL_GAP_MINUTES = 30;
const HIGH_RISK_GAP_MINUTES = 60;

const parseRow = (raw: unknown): ImportedGame => {
  const r = objectInput(raw, [
    'date',
    'time',
    'court',
    'group',
    'home',
    'away',
    'officialOrder',
    'durationMinutes',
  ]);
  let officialOrder: number | undefined;
  if (r.officialOrder !== undefined && r.officialOrder !== null && r.officialOrder !== '') {
    const n = Number(r.officialOrder);
    if (!Number.isInteger(n) || n < 1 || n > 999) invalid('正式场序须为 1–999 的整数');
    officialOrder = n;
  }
  let durationMinutes: number | undefined;
  if (r.durationMinutes !== undefined && r.durationMinutes !== null && r.durationMinutes !== '') {
    const n = Number(r.durationMinutes);
    if (!Number.isInteger(n) || n < MIN_OFFICIAL_GAP_MINUTES || n > 1440)
      invalid('单场预计场地占用须为 30–1440 分钟');
    durationMinutes = n;
  }
  return {
    home: text(r.home, 'home', 1, 80),
    away: text(r.away, 'away', 1, 80),
    date: text(r.date, 'date', 10, 10),
    time: text(r.time, 'time', 5, 5),
    court: text(r.court, 'court', 1, 80),
    group: text(r.group ?? '', 'group', 0, 2)
      .toUpperCase()
      .replace(/组$/, ''),
    ...(officialOrder !== undefined ? { officialOrder } : {}),
    ...(durationMinutes !== undefined ? { durationMinutes } : {}),
  };
};

// Team-only input keeps roster approval completely outside the public announcement path.
export function prepareImport(
  raw: unknown,
  source: { entries: Array<{ entryId: string; teamName: string; teamId: string }> },
  event: { id: string; version: number; format: string; start_date: string; end_date: string },
  courts: Court[],
  declared: Map<string, string>,
  bookings: Booking[] = [],
  options: { advancementMode?: GroupAdvancementMode; playinPairs?: PlayinPairRule[] } = {},
) {
  const input = objectInput(raw, [
    'rows',
    'durationMinutes',
    'hash',
    'expectedEventVersion',
    'mode',
    'shortGapConfirmed',
    'shortGapReason',
    'advancementMode',
    'playinPairs',
  ]);
  if (!Array.isArray(input.rows) || input.rows.length < 1 || input.rows.length > 496)
    invalid('请导入完整赛程，最多 496 场');
  const importMode: 'STANDARD' | 'EXTERNAL_OFFICIAL' =
    input.mode === undefined || input.mode === 'STANDARD'
      ? 'STANDARD'
      : input.mode === 'EXTERNAL_OFFICIAL'
        ? 'EXTERNAL_OFFICIAL'
        : invalid('不支持的导入模式');
  const rows = input.rows.map(parseRow);
  if (
    !Number.isInteger(input.durationMinutes) ||
    Number(input.durationMinutes) < 1 ||
    Number(input.durationMinutes) > 1440
  )
    invalid('请核对每场时长');
  const defaultDurationMinutes = Number(input.durationMinutes);
  const defaultDurationMs = defaultDurationMinutes * 60000;
  const grouped = event.format === 'GROUP_KNOCKOUT';
  if (!grouped && event.format !== 'ROUND_ROBIN') invalid('当前支持单循环与分组淘汰的小组赛导入');
  const entries = new Map(source.entries.map((e) => [e.teamName, e]));
  if (entries.size !== source.entries.length) invalid('存在同名球队，请先核对参赛球队');

  const membership = new Map<string, string>();
  const games = new Map<
    string,
    {
      index: number;
      start: number;
      end: number;
      durationMinutes: number;
      courtId: string;
      officialOrder: number | null;
    }
  >();
  const homePairs: [string, string][] = [];
  const courtSet = new Set<string>();
  const seenOrders = new Set<number>();
  const from = Date.parse(event.start_date + 'T00:00:00+08:00'),
    until = Date.parse(event.end_date + 'T00:00:00+08:00') + 86400000;

  const parsedMeta = rows.map((row, index) => {
    const home = entries.get(row.home),
      away = entries.get(row.away);
    const court = courts.find((c) => c.name === row.court);
    if (!court || !home || !away || home === away)
      invalid('第 ' + (index + 1) + ' 场请核对本届参赛队名和启用场地');
    if (row.officialOrder !== undefined) {
      if (seenOrders.has(row.officialOrder)) invalid('正式场序 ' + row.officialOrder + ' 重复');
      seenOrders.add(row.officialOrder);
    }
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
    if (start < from) invalid('第 ' + (index + 1) + ' 场超出赛事日期');
    courtSet.add(court.id);
    homePairs.push([home.entryId, away.entryId]);
    // Placeholder entry; end/durationMinutes finalized after adjacent-slot analysis
    games.set(key, {
      index,
      start,
      end: start + defaultDurationMs,
      durationMinutes: row.durationMinutes ?? defaultDurationMinutes,
      courtId: court.id,
      officialOrder: row.officialOrder ?? null,
    });
    return { index, row, home, away, court, key, start };
  });

  // Analyze adjacent same-court gaps in EXTERNAL_OFFICIAL mode without shifting any start times.
  const shortGapWarnings: ShortGapWarning[] = [];
  const rowDurations = parsedMeta.map((m) =>
    importMode === 'EXTERNAL_OFFICIAL' && m.row.durationMinutes !== undefined
      ? m.row.durationMinutes
      : defaultDurationMinutes,
  );
  if (importMode === 'EXTERNAL_OFFICIAL') {
    const byCourt = new Map<string, typeof parsedMeta>();
    for (const m of parsedMeta) {
      const list = byCourt.get(m.court.id) ?? [];
      list.push(m);
      byCourt.set(m.court.id, list);
    }
    for (const list of byCourt.values()) {
      list.sort((a, b) => a.start - b.start || a.index - b.index);
      for (let i = 0; i < list.length - 1; i++) {
        const cur = list[i]!;
        const nxt = list[i + 1]!;
        const gapMinutes = Math.round((nxt.start - cur.start) / 60000);
        if (
          gapMinutes >= MIN_OFFICIAL_GAP_MINUTES &&
          gapMinutes < Math.max(defaultDurationMinutes, HIGH_RISK_GAP_MINUTES)
        ) {
          const suggested = Math.min(defaultDurationMinutes, gapMinutes);
          if (cur.row.durationMinutes === undefined) {
            rowDurations[cur.index] = suggested;
          }
          const effective = rowDurations[cur.index]!;
          const highRisk = gapMinutes < HIGH_RISK_GAP_MINUTES;
          shortGapWarnings.push({
            index: cur.index,
            nextIndex: nxt.index,
            officialOrder: cur.row.officialOrder ?? null,
            nextOfficialOrder: nxt.row.officialOrder ?? null,
            date: cur.row.date,
            time: cur.row.time,
            nextTime: nxt.row.time,
            court: cur.row.court,
            gapMinutes,
            suggestedDurationMinutes: suggested,
            severity: highRisk ? 'HIGH' : 'NOTICE',
            requiresConfirmation: highRisk,
            message: highRisk
              ? `${cur.row.date} ${cur.row.time} 与 ${nxt.row.time} 同场地间隔仅 ${gapMinutes} 分钟（短间隔风险）：预计场地占用按 ${effective} 分钟记录，不改变篮球计时规则；若前场超时，后场须待前场结束后顺延开赛，系统禁止同场地并行开赛`
              : `${cur.row.date} ${cur.row.time} 与 ${nxt.row.time} 同场地间隔 ${gapMinutes} 分钟，该场预计场地占用按 ${effective} 分钟记录，原定开赛时间保持不变`,
          });
        }
      }
    }
  }

  const slots: Booking[] = [];
  for (const m of parsedMeta) {
    const durMin = rowDurations[m.index]!;
    const end = m.start + durMin * 60000;
    if (end > until) invalid('第 ' + (m.index + 1) + ' 场超出赛事日期');
    const g = games.get(m.key)!;
    g.durationMinutes = durMin;
    g.end = end;
    if (importMode === 'EXTERNAL_OFFICIAL') {
      rows[m.index]!.plannedDurationMinutes = durMin;
    }
    slots.push({
      start: m.start,
      end,
      resources: ['court:' + m.court.id, 'team:' + m.home.teamId, 'team:' + m.away.teamId],
    });
  }

  let groupConfig: GroupKnockoutConfig | null = null;
  if (grouped) {
    const count = new Set(membership.values()).size;
    if (![2, 4, 8].includes(count) || membership.size !== entries.size)
      invalid('分组须完整覆盖参赛球队，支持 2、4 或 8 组');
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
    const advMode =
      (input.advancementMode as GroupAdvancementMode | undefined) ?? options.advancementMode;
    const customPairs = (input.playinPairs as PlayinPairRule[] | undefined) ?? options.playinPairs;
    groupConfig = {
      groupCount: count as 2 | 4 | 8,
      seededEntryIds: [],
      importedOrder,
      ...(advMode === 'GROUP_PLAYIN_TOP16' ? { advancementMode: 'GROUP_PLAYIN_TOP16' } : {}),
      ...(advMode === 'GROUP_PLAYIN_TOP16' && customPairs ? { playinPairs: customPairs } : {}),
    };
  }

  const basePolicyInput = {
    slotDurationMinutes: defaultDurationMinutes,
    minRestMinutes: 0,
    minLocalDayGap: 0,
    importedHomePairs: homePairs,
    ...(importMode === 'EXTERNAL_OFFICIAL' ? { scheduleMode: 'EXTERNAL_OFFICIAL' as const } : {}),
    courtWindows: [...courtSet].map((courtId) => ({
      courtId,
      startsAt: new Date(from).toISOString(),
      endsAt: new Date(until).toISOString(),
    })),
  };
  const basePolicy = parseSchedulePolicy(basePolicyInput);
  const conflicts: Conflict[] = [];
  const busy = [...slots, ...bookings];
  for (const [index, slot] of slots.entries()) {
    const slotDurationMs = slot.end - slot.start;
    const overlap = (start: number, all: boolean) =>
      busy.find(
        (b, j) =>
          j !== index &&
          (all || j < index || j >= slots.length) &&
          start < b.end &&
          b.start < start + slotDurationMs &&
          slot.resources.some((k) => b.resources.includes(k)),
      );
    const hit = overlap(slot.start, false);
    if (!hit) continue;
    const conflict: Conflict = {
      index,
      message: hit.resources.includes(slot.resources[0]!) ? '场地时间冲突' : '球队时间冲突',
    };
    if (importMode === 'STANDARD') {
      let t = hit.end;
      for (let i = 0; i < 96 && t + slotDurationMs <= until; i++) {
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
    }
    conflicts.push(conflict);
  }

  return {
    rows,
    games,
    conflicts,
    groupConfig,
    basePolicyInput,
    basePolicy,
    importMode,
    shortGapWarnings,
    defaultDurationMinutes,
  };
}

export function planImport(
  raw: unknown,
  freeze: RegistrationFreezeData,
  event: { id: string; version: number; format: string; start_date: string; end_date: string },
  courts: Court[],
  declared: Map<string, string>,
  bookings: Booking[] = [],
  options: { advancementMode?: GroupAdvancementMode; playinPairs?: PlayinPairRule[] } = {},
) {
  const {
    rows,
    games,
    conflicts,
    groupConfig,
    basePolicyInput,
    basePolicy,
    importMode,
    shortGapWarnings,
    defaultDurationMinutes,
  } = prepareImport(raw, freeze, event, courts, declared, bookings, options);
  const seedHash = requestFingerprint({
    rows,
    policy: basePolicy,
    groupConfig,
    eventId: event.id,
    version: event.version,
    freezeId: freeze.id,
  });
  let generated = groupConfig
    ? generateGroupPairings(freeze, basePolicy, seedHash, groupConfig)
    : generatePairings(freeze, basePolicy, seedHash);
  if (generated.fixtures.length !== rows.length) invalid('场次数和赛制不一致，请导入完整循环赛程');

  let policy = basePolicy;
  if (importMode === 'EXTERNAL_OFFICIAL') {
    const fixtureDurations: Record<string, number> = {};
    for (const f of generated.fixtures) {
      const game = games.get(pairs(f.homeEntryId, f.awayEntryId));
      if (!game) invalid('缺少应有对阵');
      if (game.durationMinutes !== defaultDurationMinutes) {
        fixtureDurations[f.fixtureKey] = game.durationMinutes;
      }
    }
    if (Object.keys(fixtureDurations).length > 0) {
      policy = parseSchedulePolicy({ ...basePolicyInput, fixtureDurations });
      generated = groupConfig
        ? generateGroupPairings(freeze, policy, seedHash, groupConfig)
        : generatePairings(freeze, policy, seedHash);
    }
  }

  const hash = requestFingerprint({
    rows,
    policy,
    groupConfig,
    eventId: event.id,
    version: event.version,
    freezeId: freeze.id,
  });

  const indexes = new Map<string, number>();
  for (const f of generated.fixtures) {
    const game = games.get(pairs(f.homeEntryId, f.awayEntryId));
    if (!game) invalid('缺少应有对阵');
    indexes.set(f.fixtureKey, game.index);
    f.courtId = game.courtId;
    f.startsAt = new Date(game.start).toISOString();
    f.endsAt = new Date(game.end).toISOString();
    if (game.officialOrder !== null) f.officialOrder = game.officialOrder;
  }

  const requiresShortGapConfirmation = shortGapWarnings.some((w) => w.requiresConfirmation);
  return {
    view: {
      rows,
      conflicts,
      ...(importMode === 'EXTERNAL_OFFICIAL'
        ? {
            mode: 'EXTERNAL_OFFICIAL' as const,
            shortGapWarnings,
            requiresShortGapConfirmation,
          }
        : {}),
      method: 'RULES',
      hash,
    },
    importMode,
    shortGapWarnings,
    requiresShortGapConfirmation,
    seed: seedHash,
    policy,
    groupConfig,
    generated,
    indexes,
  };
}
