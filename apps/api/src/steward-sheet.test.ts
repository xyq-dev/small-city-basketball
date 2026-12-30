import { afterEach, expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { stewardCsv } from '../test/steward-fixture.js';
import { parseStewardSheet } from './steward-sheet.js';
import { organizerAI } from './organizer-ai.js';
vi.mock('./organizer-ai.js', () => ({ organizerAI: vi.fn() }));
const event = { start_date: '2026-12-31', end_date: '2027-02-08' };
const parse = (csv = stewardCsv()) =>
  parseStewardSheet(
    { filename: '合成.csv', base64: Buffer.from(csv).toString('base64') },
    event,
    '馆一',
  );
afterEach(() => vi.resetAllMocks());
it('parses a repeat header, preserves official time and puts year changes in review', async () => {
  const input = stewardCsv().split('\n');
  input.splice(31, 0, input[0]!);
  const out = await parse(input.join('\n'));
  expect(out).toMatchObject({ groupCount: 8, teamCount: 32, sheetName: 'CSV', method: 'RULES' });
  expect(out.rows).toHaveLength(48);
  expect(out.slots).toHaveLength(8);
  expect(out.corrections).toHaveLength(35);
  expect(out.rows[14]).toMatchObject({ date: '2027-01-10', time: '19:30', court: '馆一' });
  expect(out.rows[15]).toMatchObject({ date: '2027-01-10', time: '20:25' });
  expect(organizerAI).not.toHaveBeenCalled();
});
it('reads visible XLSX tab, merged dates, Excel time, two-tier uniforms and repeated headings', async () => {
  const rows = stewardCsv()
    .split('\n')
    .slice(1)
    .map((r) => r.split(','));
  const headers = [
    ['日期', '场次', '时间', '组别', '对阵'],
    ['', '', '', '', '左（深色）', '右（浅色）'],
  ];
  const sheet = [
    ...headers,
    ...rows.map(([n, d, t, g, a, b], i) => [
      i === 1 ? '' : d,
      n,
      i === 0 ? '0.7916666666666666' : t,
      g,
      a,
      b,
    ]),
    ...headers,
  ];
  const xml = sheet
    .map(
      (line, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        line
          .map((value, j) =>
            value
              ? '<c r="' +
                String.fromCharCode(65 + j) +
                (i + 1) +
                '" t="inlineStr"><is><t>' +
                value +
                '</t></is></c>'
              : '',
          )
          .join('') +
        '</row>',
    )
    .join('');
  const file = zipSync({
    'xl/workbook.xml': strToU8(
      '<workbook><sheets><sheet name="说明" state="hidden" r:id="h"/><sheet name="赛程" r:id="a"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Type="t/worksheet" Id="a" Target="worksheets/sheet2.xml"/></Relationships>',
    ),
    'xl/worksheets/sheet2.xml': strToU8(
      '<worksheet><sheetData>' +
        xml +
        '</sheetData><mergeCells><mergeCell ref="A3:A4"/></mergeCells></worksheet>',
    ),
  });
  const out = await parseStewardSheet(
    { filename: 'fixture.xlsx', base64: Buffer.from(file).toString('base64') },
    event,
    '',
  );
  expect(out.sheetName).toBe('赛程');
  expect(out.rows[0]!.time).toBe('19:00');
  expect(out.rows[1]!.date).toBe(out.rows[0]!.date);
  expect(out.rows[1]!.court).toBe('');
});
it('only asks for label mapping, never game rows, and rejects invented or duplicate indices', async () => {
  const input = stewardCsv().replace('主队', '东侧队伍').replace('客队', '西侧队伍');
  vi.mocked(organizerAI).mockResolvedValueOnce({ home: 4, away: 5, date: 0 });
  const out = await parse(input);
  expect(out.method).toBe('AI');
  expect(out.rows[0]).toMatchObject({ home: '合成A1队', away: '合成A2队', date: '2027-01-03' });
  expect(vi.mocked(organizerAI).mock.calls[0]![1]).toEqual({
    headers: ['场次', '日期', '时间', '组别', '东侧队伍', '西侧队伍'],
    missing: ['home', 'away', 'court'],
  });
  for (const answer of [null, { home: 4, away: 4 }, { home: 5, away: 20 }]) {
    vi.mocked(organizerAI).mockResolvedValueOnce(answer);
    await expect(parse(input)).rejects.toThrow('未识别');
  }
});
it('rejects missing headers before model access', async () => {
  await expect(parse(stewardCsv().split('\n').slice(1).join('\n'))).rejects.toThrow('表头');
  expect(organizerAI).not.toHaveBeenCalled();
});
it.each([
  ['重复列', stewardCsv().replace('组别', '主队')],
  ['空日期', stewardCsv().replace('2026-01-03', '')],
  ['不在赛季', stewardCsv().replace('2026-01-03', '2027-04-30')],
  ['钟点', stewardCsv().replace('19:00', '25:00')],
  ['组别混用', stewardCsv().replace('合成A1队', '合成B1队')],
  ['重复编号', stewardCsv().replace('15,2026', '14,2026')],
  ['附加赛残缺', stewardCsv().split('\n').slice(0, -1).join('\n')],
  ['同一组', stewardCsv().replace('A2,C3', 'A2,A3')],
])('拒绝%s', async (_, csv) => {
  await expect(parse(csv)).rejects.toThrow();
});

it('assigns only unnumbered play-ins after all 48 games and keeps the seed direction', async () => {
  const input = stewardCsv()
    .split('\n')
    .map((line, i) => (i > 48 ? line.replace(/^\d+,/, ',') : line))
    .join('\n');
  const parsed = await parse(input);
  expect(parsed.slots[0]).toMatchObject({
    officialOrder: 49,
    slotCode: 'P01',
    homeGroupKey: 'A',
    awayGroupKey: 'C',
  });
  expect(parsed.slots[7]?.officialOrder).toBe(56);
  await expect(parse(input.replace('15,2026', ',2026'))).rejects.toThrow('行的场序');
});
