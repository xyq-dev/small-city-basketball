import { unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';
import { invalid, objectInput, text } from './validation.js';
import { organizerAI } from './organizer-ai.js';

const decoder = new TextDecoder('utf-8', { fatal: true });
function csv(source: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    quote = false;
  for (let i = 0; i <= source.length; i++) {
    const c = source[i] ?? '\n';
    if (c === '"') {
      if (quote && source[i + 1] === '"') {
        field += '"';
        i++;
      } else quote = !quote;
    } else if (!quote && [',', '\n', '\r', '\t'].includes(c)) {
      row.push(field.trim());
      field = '';
      if (c === '\n' || c === '\r') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
      if (row.length > 32 || rows.length > 1921) invalid('表格过大');
    } else field += c;
  }
  if (quote) invalid('CSV 引号不完整');
  return rows;
}
// Resolve the first visible tab, independent of the ZIP entry order and sheet number.
function firstWorksheet(meta: Record<string, Uint8Array>) {
  const book = meta['xl/workbook.xml'];
  const links = meta['xl/_rels/workbook.xml.rels'];
  function visit(
    bytes: Uint8Array,
    onTag: (tag: string, attrs: Record<string, string>, parent?: string) => void,
  ) {
    const parser = new SaxesParser();
    const stack: string[] = [];
    parser.on('doctype', () => invalid('不支持文档类型声明'));
    parser.on('opentag', (node) => {
      if (stack.length >= 48) invalid('表格结构过深');
      const tag = node.name.split(':').pop()!;
      onTag(tag, node.attributes, stack.at(-1));
      stack.push(tag);
    });
    parser.on('closetag', () => {
      stack.pop();
    });
    parser.write(decoder.decode(bytes)).close();
  }
  if (!book || !links) invalid('Excel 缺少工作表目录或对应关系');
  let sheetName = '';
  let id: string | undefined;
  visit(book, (tag, attrs, parent) => {
    if (tag === 'workbookPr' && ['1', 'true'].includes(attrs.date1904 ?? ''))
      invalid('请先转换为 1900 日期格式');
    if (
      tag !== 'sheet' ||
      parent !== 'sheets' ||
      id ||
      ['hidden', 'veryHidden'].includes(attrs.state ?? '')
    )
      return;
    const ids = Object.keys(attrs).filter((key) => key.endsWith(':id'));
    if (ids.length !== 1 || !attrs[ids[0]!]) invalid('第一张工作表缺少编号');
    sheetName = attrs.name || '';
    id = attrs[ids[0]!];
  });
  if (!id) invalid('没有可见的工作表');
  const targets: string[] = [];
  visit(links, (tag, attrs, parent) => {
    if (tag !== 'Relationship' || parent !== 'Relationships' || attrs.Id !== id) return;
    if ((attrs.TargetMode ?? 'Internal') !== 'Internal' || !attrs.Type?.endsWith('/worksheet'))
      invalid('第一张表必须是本文件中的工作表');
    const target = (attrs.Target ?? '').replace(/^(?:\/xl\/|\.\/)/, '');
    if (!/^worksheets\/[A-Za-z0-9_-]+\.xml$/.test(target)) invalid('工作表路径无效');
    targets.push('xl/' + target);
  });
  if (targets.length !== 1) invalid('工作表对应关系缺失或重复');
  return { sheet: targets[0]!, sheetName };
}
function workbook(bytes: Buffer) {
  let expanded = 0;
  const seen = new Set<string>();
  function parts(keys: string[]) {
    return unzipSync(bytes, {
      filter(file) {
        if (!keys.includes(file.name)) return false;
        expanded += file.originalSize;
        if (expanded > 4 * 1024 * 1024 || seen.has(file.name)) invalid('Excel 内容过大或重复');
        seen.add(file.name);
        return true;
      },
    });
  }
  const { sheet, sheetName } = firstWorksheet(
    parts(['xl/workbook.xml', 'xl/_rels/workbook.xml.rels']),
  );
  const files = parts(['xl/sharedStrings.xml', sheet]);
  const firstColumnMerges: Array<[number, number]> = [];
  const rowNumbers: number[] = [];
  const rows: string[][] = [],
    strings: string[] = [];
  function read(key: string, shared = false) {
    const parser = new SaxesParser();
    let rowNumber = 0,
      row: string[] = [],
      cell = '',
      kind = '',
      column = 0,
      tag = '',
      depth = 0;
    parser.on('doctype', () => invalid('不支持文档类型声明'));
    parser.on('opentag', (node) => {
      if (++depth > 48) invalid('表格结构过深');
      tag = node.name.split(':').pop()!;
      if (tag === 'mergeCell') {
        const match = /^A([1-9]\d{0,6}):A([1-9]\d{0,6})$/.exec(node.attributes.ref ?? '');
        if (match) firstColumnMerges.push([Number(match[1]), Number(match[2])]);
      }
      if (tag === 'row') {
        rowNumber = Number(node.attributes.r);
        row = [];
        column = 0;
      }
      if (tag === 'f') invalid('请把公式粘贴为数值后导入');
      if (tag === 'si') cell = '';
      if (tag === 'c') {
        cell = '';
        kind = node.attributes.t || '';
        const ref = node.attributes.r?.match(/^([A-Z]+)\d+$/)?.[1];
        if (ref) column = [...ref].reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0) - 1;
        if (column < 0 || column >= 32) invalid('仅支持 32 列以内的表格');
      }
    });
    parser.on('text', (s) => {
      if (tag === 'v' || tag === 't') {
        cell += s;
        if (cell.length > 2048) invalid('单元格内容过长');
      }
    });
    parser.on('closetag', (node) => {
      const name = node.name.split(':').pop();
      depth--;
      tag = '';
      if (shared && name === 'si') {
        strings.push(cell.trim());
        if (strings.length > 20000) invalid('文本项过多');
      }
      if (name === 'c') {
        if (kind === 's' && !Object.hasOwn(strings, Number(cell))) invalid('单元格索引无效');
        row[column++] = kind === 's' ? strings[Number(cell)]! : cell.trim();
      }
      if (name === 'row' && row.some(Boolean)) {
        rows.push(Array.from(row, (x) => x || ''));
        rowNumbers.push(rowNumber);
        if (rows.length > 1921) invalid('一次最多 1920 行');
      }
    });
    parser.write(decoder.decode(files[key])).close();
  }
  if (files['xl/sharedStrings.xml']) read('xl/sharedStrings.xml', true);
  if (!files[sheet]) invalid('请将资料放在第一张工作表');
  read(sheet);
  return { lines: rows, sheetName, firstColumnMerges, rowNumbers };
}
export function day(s: string) {
  if (/^\d{5}(?:\.0+)?$/.test(s))
    return new Date((Number(s) - 25569) * 86400000).toISOString().slice(0, 10);
  return s.replace(
    /^(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})日?$/,
    (_, y, m, d) => y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0'),
  );
}
export function clock(s: string) {
  if (/^0(?:\.\d+)?$/.test(s)) {
    const m = Math.round(Number(s) * 1440);
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }
  return s.replace(/^(\d{1,2})[：:](\d\d)(?::00)?$/, (_, h, m) => h.padStart(2, '0') + ':' + m);
}
export const columns = {
  teamName: ['球队名称', '球队', '队名', '参赛单位', '参赛队', 'teamname'],
  group: ['组别', '小组', '分组', '组', 'group'],
  playerCount: ['球员人数', '人数', '队员数', 'playercount'],
  playerName: ['球员姓名', '姓名', '队员姓名', '球员', 'name', 'playername'],
  jerseyNo: ['球衣号码', '号码', '背号', '球衣号', 'jerseyno', 'jersey'],
  playerKind: ['球员类型', '类型', '身份类型', '内外援', 'playerkind', 'kind'],
  officialOrder: ['场序', '场次', '正式场序', '编号', '序号', 'officialorder', 'order'],
  durationMinutes: ['预计占用', '占用时长', '预计时长', '时长', 'durationminutes', 'duration'],
  home: ['主队', '主队名称', '队伍一', '球队一', '甲方', '深色球衣', 'home'],
  away: ['客队', '客队名称', '队伍二', '球队二', '乙方', '浅色球衣', 'away'],
  date: ['日期', '比赛日期', '比赛日', 'date'],
  time: ['时间', '比赛时间', '开赛时间', '开始时间', 'time'],
  court: ['场地', '场馆', '比赛地点', '比赛场地', '球场', 'court'],
};
const optionalColumns = new Set([
  'group',
  'playerCount',
  'playerKind',
  'officialOrder',
  'durationMinutes',
]);
function parsePlayerKind(raw: string): 'LOCAL' | 'FOREIGN' {
  const s = raw.trim().toUpperCase();
  if (!s || ['本土', '本地', '本村', '常规', 'LOCAL', 'REGULAR'].includes(s)) return 'LOCAL';
  if (['外援', '特邀', '非本土', 'FOREIGN', 'IMPORT'].includes(s)) return 'FOREIGN';
  invalid('球员类型请填写「本土」或「外援」');
}
export async function parseSheet(body: unknown) {
  const { kind, filename, base64 } = objectInput(body, ['kind', 'filename', 'base64']);
  if (kind !== 'teams' && kind !== 'schedule' && kind !== 'players') invalid('表格类型无效');
  const { lines } = readOrganizerFile(filename, base64);
  const headers = lines.shift()?.map((x) => x.toLowerCase().replace(/\s/g, ''));
  const maxRows = kind === 'teams' ? 32 : kind === 'players' ? 1920 : 500;
  if (!headers || !lines.length || lines.length > maxRows) invalid('请检查表头与数据行数');
  const keys: (keyof typeof columns)[] =
    kind === 'teams'
      ? ['teamName', 'group', 'playerCount']
      : kind === 'players'
        ? ['teamName', 'playerName', 'jerseyNo', 'playerKind']
        : ['officialOrder', 'home', 'away', 'group', 'date', 'time', 'court', 'durationMinutes'];
  const positions = new Map<string, number>();
  let assisted = false;
  for (const key of keys) {
    const matches = headers.flatMap((h, i) => (columns[key].includes(h) ? [i] : []));
    if (matches.length > 1) invalid('发现重复列，请核对 ' + columns[key][0]);
    if (matches.length) positions.set(key, matches[0]!);
  }
  const required = keys.filter((k) => !optionalColumns.has(k));
  if (required.some((k) => !positions.has(k))) {
    const map = await organizerAI(
      '将表头映射到字段，返回各字段的从0开始的列序号。忽略无对应表头的字段。',
      { keys, headers: headers.map((h) => h.slice(0, 24).replace(/\d{5,}/g, '*')) },
    );
    for (const k of keys) {
      const i = map?.[k];
      if (
        !positions.has(k) &&
        typeof i === 'number' &&
        Number.isInteger(i) &&
        headers[i] &&
        ![...positions.values()].includes(i)
      ) {
        positions.set(k, i);
        assisted = true;
      }
    }
  }
  for (const key of required)
    if (!positions.has(key)) invalid('缺少列「' + columns[key][0] + '」，请核对首行表头');
  const rows = lines.map((row, i) => {
    const get = (k: string) => row[positions.get(k) ?? -1]?.trim() ?? '';
    const group = get('group').replace(/组$/, '').toUpperCase();
    if (kind === 'teams') {
      const n = get('playerCount').replace(/人$/, '');
      if (n && !/^\d{1,2}$/.test(n)) invalid('第 ' + (i + 2) + ' 行人数无效');
      return { teamName: get('teamName'), group, ...(n ? { playerCount: Number(n) } : {}) };
    }
    if (kind === 'players') {
      const jerseyNo = get('jerseyNo').replace(/号$/, '');
      if (!/^(?:0|00|[1-9][0-9]?)$/.test(jerseyNo))
        invalid('第 ' + (i + 2) + ' 行球衣号码无效（须为 0、00 或 1–99）');
      return {
        teamName: get('teamName'),
        name: get('playerName'),
        jerseyNo,
        playerKind: parsePlayerKind(get('playerKind')),
      };
    }
    const rawOrder = get('officialOrder').replace(/^第|场$/g, '');
    if (rawOrder && !/^[1-9]\d{0,2}$/.test(rawOrder)) invalid('第 ' + (i + 2) + ' 行场序无效');
    const rawDuration = get('durationMinutes').replace(/分钟|分|min$/i, '');
    if (rawDuration && !/^[1-9]\d{1,3}$/.test(rawDuration))
      invalid('第 ' + (i + 2) + ' 行预计占用时长无效');
    return {
      ...(rawOrder ? { officialOrder: Number(rawOrder) } : {}),
      home: get('home'),
      away: get('away'),
      date: day(get('date')),
      time: clock(get('time')),
      group,
      court: get('court'),
      ...(rawDuration ? { durationMinutes: Number(rawDuration) } : {}),
    };
  });
  return { rows, method: assisted ? 'AI' : 'RULES' };
}

export function readOrganizerFile(filename: unknown, base64: unknown) {
  const name = text(filename, 'filename', 1, 160);
  if (
    !/\.(xlsx|csv)$/i.test(name) ||
    typeof base64 !== 'string' ||
    base64.length > 699052 ||
    !/^[a-zA-Z0-9+/]+={0,2}$/.test(base64)
  )
    invalid('仅支持 512 KB 以内的 xlsx 或 CSV');
  const file = Buffer.from(base64, 'base64');
  if (file.length > 524288) invalid('文件超过 512 KB');
  try {
    return /\.csv$/i.test(name)
      ? {
          lines: csv(decoder.decode(file)),
          sheetName: 'CSV',
          firstColumnMerges: [],
          rowNumbers: [],
        }
      : workbook(file);
  } catch (e) {
    if (e instanceof Error && e.name === 'ApiError') throw e;
    invalid('请检查 Excel 文件或使用 UTF-8 CSV');
  }
}
