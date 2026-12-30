import { organizerAI } from './organizer-ai.js';
import { clock, columns, day, readOrganizerFile } from './organizer-sheet.js';
import { calendarDate, invalid, objectInput } from './validation.js';
import { normalizedName } from './recruitment-domain.js';

type Calendar = { start_date: string; end_date: string };
type Game = { officialOrder: number; date: string; time: string; court: string };
type Row = Game & { home: string; away: string; group: string };
type Seed = {
  slotCode: string;
  homeGroupKey: string;
  homeGroupRank: number;
  awayGroupKey: string;
  awayGroupRank: number;
};
const keys = ['date', 'time', 'group', 'home', 'away', 'officialOrder', 'court'] as const;
type Field = (typeof keys)[number];
const compact = (value: string) => value.normalize('NFKC').replace(/\s/g, '').toLowerCase();
const aliases: Record<Field, string[]> = {
  ...columns,
  home: [...columns.home, '左(深色)', '左(深色球衣)', '主场球队', '主队(深色)'],
  away: [...columns.away, '右(浅色)', '右(浅色球衣)', '客场球队', '客队(浅色)'],
};
function columnsOf(headers: string[]) {
  const positions = new Map<Field, number>();
  for (const k of keys) {
    const hits = headers.flatMap((h, i) => (aliases[k].includes(compact(h)) ? [i] : []));
    if (hits.length === 1) positions.set(k, hits[0]!);
  }
  return positions;
}
async function locate(lines: string[][]) {
  const first = lines.findIndex((row) => row.filter(Boolean).length >= 4);
  if (first < 0) invalid('没有找到日期、时间和对阵表头');
  const header = lines[first]!.slice();
  let start = first + 1;
  const next = lines[start] ?? [];
  const sub = columnsOf(next);
  if (
    sub.has('home') &&
    sub.has('away') &&
    !sub.has('date') &&
    !sub.has('time') &&
    next.filter(Boolean).length === 2
  ) {
    next.forEach((v, i) => {
      if (v) header[i] = v;
    });
    start++;
  }
  for (const k of keys)
    if (header.filter((x) => aliases[k].includes(compact(x))).length > 1)
      invalid('表头重复：' + columns[k][0]);
  const pos = columnsOf(header);
  let method: 'AI' | 'RULES' = 'RULES';
  const required: Field[] = ['date', 'time', 'home', 'away', 'group'];
  if (required.some((k) => !pos.has(k))) {
    if (pos.size < 2) invalid('找不到明确的赛程表头，请使用模板');
    // Only short header labels are eligible. Never send the sheet, cell rows, identity or file name.
    const labels = header.map((h) =>
      /^[\p{Script=Han}a-zA-Z()（）\s_-]{1,24}$/u.test(h) ? h : '',
    );
    const missing = keys.filter((k) => !pos.has(k));
    const answer = await organizerAI(
      '按表头含义为 missing 中的字段选择从零开始的列序号。仅输出已确定的映射，如 {"home":2}。不要推测球队或改动开赛时间。',
      { headers: labels, missing },
    );
    for (const k of missing) {
      const i = answer?.[k];
      if (
        typeof i === 'number' &&
        Number.isInteger(i) &&
        labels[i] &&
        ![...pos.values()].includes(i)
      ) {
        pos.set(k, i);
        method = 'AI';
      }
    }
  }
  for (const key of required)
    if (!pos.has(key)) invalid('未识别「' + columns[key][0] + '」，请按模板补齐表头');
  return { start, pos, method };
}

// Resolve a missing year only when the event has exactly one possible date.
// A year printed in the source is retained separately for explicit review.
function resolveDay(value: string, event: Calendar) {
  const raw = day(value.replace(/\s*[（(][^()（）]*[）)]\s*$/u, '').trim());
  const md = /^(\d{1,2})月(\d{1,2})日$/.exec(raw);
  const original = md ? null : calendarDate(raw, 'date');
  if (original && original >= event.start_date && original <= event.end_date)
    return { date: original };
  const suffix = md ? md[1]!.padStart(2, '0') + '-' + md[2]!.padStart(2, '0') : raw.slice(5);
  const possible: string[] = [];
  for (let y = +event.start_date.slice(0, 4); y <= +event.end_date.slice(0, 4); y++) {
    const candidate = String(y).padStart(4, '0') + '-' + suffix;
    if (candidate >= event.start_date && candidate <= event.end_date) possible.push(candidate);
    if (possible.length > 1) break;
  }
  if (possible.length !== 1) invalid('无法在赛事日期内唯一确定 ' + value + '，请填写完整日期');
  return { date: calendarDate(possible[0], 'date'), from: original };
}
function seed(v: string) {
  const m = /^([A-H])(?:组)?(?:第)?([23])(?:名)?$/.exec(compact(v).toUpperCase());
  return m ? { key: m[1]!, rank: Number(m[2]) } : null;
}
export function teamList(input: unknown) {
  if (!Array.isArray(input) || input.length !== 48) invalid('请提供全部 48 场小组赛');
  const teams = new Map<string, { teamName: string; group: string }>(),
    orders = new Set<number>();
  for (const r of input) {
    if (
      !r ||
      typeof r.group !== 'string' ||
      !/^[A-H]$/.test(r.group) ||
      !Number.isInteger(r.officialOrder) ||
      r.officialOrder < 1 ||
      r.officialOrder > 48 ||
      orders.has(r.officialOrder)
    )
      invalid('小组场次须为不重复的 1–48，组别须为 A 至 H');
    orders.add(r.officialOrder);
    for (const name of [r.home, r.away]) {
      if (
        typeof name !== 'string' ||
        !name.trim() ||
        name !== name.trim() ||
        Array.from(name).length > 80 ||
        seed(name)
      )
        invalid('请核对第 ' + r.officialOrder + ' 场球队名称');
      const key = normalizedName(name),
        prior = teams.get(key);
      if (prior && (prior.teamName !== name || prior.group !== r.group))
        invalid(name + ' 的队名或分组不一致');
      teams.set(key, { teamName: name, group: r.group });
    }
  }
  const result = [...teams.values()];
  if (![...'ABCDEFGH'].every((k) => result.filter((t) => t.group === k).length === 4))
    invalid('请核对 A–H 组，每组应有 4 支不同球队');
  return result;
}
export async function parseStewardSheet(raw: unknown, event: Calendar, defaultCourt: string) {
  const body = objectInput(raw, ['filename', 'base64']);
  const { lines, sheetName, rowNumbers, firstColumnMerges } = readOrganizerFile(
    body.filename,
    body.base64,
  );
  const { pos, start, method } = await locate(lines);
  const rows: Row[] = [],
    slots: (Game & Seed)[] = [],
    corrections: { officialOrder: number; from: string; to: string }[] = [];
  const merged = new Map<number, string>();
  if (pos.get('date') === 0) {
    const values = new Map(rowNumbers.map((n, i) => [n, lines[i]?.[0] ?? '']));
    for (const [first, last] of firstColumnMerges) {
      if (last - first > 56 || !values.get(first)) continue;
      for (let i = first + 1; i <= last; i++) merged.set(i, values.get(first)!);
    }
  }
  for (let n = start; n < lines.length; n++) {
    const line = lines[n]!;
    if (
      line.filter(Boolean).length === 1 &&
      /^(?:注[：:]|说明[：:])|赛程表|单循环赛|附加淘汰赛/.test(line[0] ?? '')
    )
      continue;
    const headings = columnsOf(line);
    if (
      (headings.has('date') && headings.has('time')) ||
      (headings.has('home') && headings.has('away') && !line[pos.get('time')!])
    ) {
      for (const [k, i] of headings)
        if (pos.get(k) !== i) invalid('重复表头的列顺序不同，请统一格式');
      continue;
    }
    const get = (k: Field) => line[pos.get(k) ?? -1]?.trim() ?? '';
    const home = get('home'),
      away = get('away'),
      group = compact(get('group')).toUpperCase().replace(/组$/, '');
    const a = seed(home),
      b = seed(away);
    // This layout restarts the header before unnumbered play-ins. Only infer 49–56 after all groups.
    if (pos.has('officialOrder') && !get('officialOrder') && !(a && b && rows.length === 48))
      invalid('请核对表格第 ' + (rowNumbers[n] ?? n + 1) + ' 行的场序');
    const order = get('officialOrder').replace(/^第|场$/g, '');
    const officialOrder = order ? Number(order) : rows.length + slots.length + 1;
    if (order && !/^\d{1,2}$/.test(order)) invalid('场序应为 1–56 的整数');
    const time = clock(get('time'));
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))
      invalid('请核对第 ' + officialOrder + ' 场的开赛时间');
    const { date, from } = resolveDay(get('date') || merged.get(rowNumbers[n]!) || '', event);
    if (from) corrections.push({ officialOrder, from, to: date });
    const game = { officialOrder, date, time, court: get('court') || defaultCourt };
    if (a && b) {
      const slotCode = 'P0' + (officialOrder - 48);
      if (
        (group && group !== slotCode && group !== '附加赛') ||
        officialOrder < 49 ||
        officialOrder > 56 ||
        a.key === b.key ||
        a.rank === b.rank
      )
        invalid('第 ' + officialOrder + ' 场请核对附加赛名次与编号');
      slots.push({
        ...game,
        slotCode,
        homeGroupKey: a.key,
        homeGroupRank: a.rank,
        awayGroupKey: b.key,
        awayGroupRank: b.rank,
      });
    } else rows.push({ ...game, group, home, away });
  }
  const teams = teamList(rows);
  if (slots.length !== 8 || new Set(slots.map((s) => s.slotCode)).size !== 8)
    invalid('请完整填写第 49–56 场附加赛');
  const order = (a: Game, b: Game) => a.officialOrder - b.officialOrder;
  return {
    sheetName,
    method,
    rows: rows.sort(order),
    slots: slots.sort(order),
    corrections,
    teamCount: teams.length,
    groupCount: 8,
  };
}
