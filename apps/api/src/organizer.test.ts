import { afterEach, expect, it, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { parseSheet } from './organizer-sheet.js';
import { planImport } from './organizer-import.js';
import { generateGroupPairings } from './group-knockout-domain.js';
import { regulations } from './organizer-ai.js';
import { writeReport } from './match-report-service.js';
import type { RegistrationFreezeData } from '@small-city-basketball/contracts';
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const frozen: RegistrationFreezeData = {
  id: id(901),
  eventId: id(902),
  eventVersion: 5,
  rulesetId: id(903),
  rulesetVersion: 1,
  createdAt: '2026-10-21T12:00:00.000Z',
  entries: Array.from({ length: 32 }, (_, i) => ({
    teamName: '队' + i,
    entryId: id(i),
    teamId: id(i + 100),
    rosterRevisionId: id(i + 200),
    players: [{ name: '队员' + i, memberId: id(i + 300), jerseyNo: '5' }],
  })),
  excludedCounts: { REJECTED: 0, DRAFT: 0, WITHDRAWN: 0 },
};
const event = {
  id: id(902),
  version: 5,
  format: 'GROUP_KNOCKOUT',
  start_date: '2027-01-01',
  end_date: '2027-01-12',
};
const courts = Array.from({ length: 8 }, (_, i) => ({ name: '场地' + i, id: id(i + 500) }));
const games = courts.flatMap(({ name }, g) =>
  [
    [0, 3],
    [2, 1],
    [0, 2],
    [3, 1],
    [1, 0],
    [2, 3],
  ].map(([a, b], i) => ({
    date: '2027-01-0' + (1 + Math.floor(i / 2)),
    time: i % 2 ? '20:30' : '19:30',
    group: String.fromCharCode(65 + g),
    court: name,
    home: '队' + (4 * g + a!),
    away: '队' + (4 * g + b!),
  })),
);
const plan = (rows = games) =>
  planImport({ rows, durationMinutes: 60 }, frozen, event, courts, new Map());
it('32 frozen teams and 8 groups produce a replayable 48-game schedule retaining every home, away, venue and time', () => {
  const p = plan(),
    replay = generateGroupPairings(frozen, p.policy, p.view.hash, p.groupConfig);
  expect(p.view.conflicts).toEqual([]);
  expect(p.generated.fixtures).toHaveLength(48);
  expect(p.generated.pairingHash).toBe(replay.pairingHash);
  expect(replay.groups.map((g) => g.entryIds.length)).toEqual(Array(8).fill(4));
  for (const f of p.generated.fixtures) {
    const r = games[p.indexes.get(f.fixtureKey)!]!;
    expect(frozen.entries.find((t) => t.entryId === f.homeEntryId)!.teamName).toBe(r.home);
    expect(frozen.entries.find((t) => t.entryId === f.awayEntryId)!.teamName).toBe(r.away);
    expect(courts.find((t) => t.id === f.courtId)!.name).toBe(r.court);
    expect(Date.parse(f.startsAt!)).toBe(Date.parse(r.date + 'T' + r.time + ':00+08:00'));
  }
  expect(() => plan(games.slice(1))).toThrow();
  for (const change of [
    { date: '2027-02-31' },
    { away: games[0]!.home },
    { group: 'C' },
    { home: '其他赛事球队' },
    { court: '未授权场地' },
  ]) {
    expect(() => plan([{ ...games[0]!, ...change }, ...games.slice(1)])).toThrow();
  }
  expect(() => plan([...games, games[0]!])).toThrow();
});
function excel(formula = false, target = 'worksheets/sheet1.xml', mode = 'Internal') {
  const row = (cells: string[]) =>
    '<row>' +
    cells
      .map(
        (v, i) =>
          '<c r="' + String.fromCharCode(65 + i) + '1" t="inlineStr"><is><t>' + v + '</t></is></c>',
      )
      .join('') +
    '</row>';
  return {
    kind: 'schedule',
    filename: '赛程.xlsx',
    base64: Buffer.from(
      zipSync({
        'xl/workbook.xml': strToU8(
          '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="本届" sheetId="9" r:id="r9"/><sheet name="旧表" sheetId="1" r:id="r1"/></sheets></workbook>',
        ),
        'xl/_rels/workbook.xml.rels': strToU8(
          '<Relationships><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" TargetMode="' +
            mode +
            '" Target="' +
            target +
            '"/></Relationships>',
        ),
        'xl/worksheets/sheet2.xml': strToU8(
          '<worksheet><sheetData>' +
            row(['比赛日期', '时间', '场地', '主队', '客队', '小组']) +
            row(['46387', '0.75', '石鼓', '祥山', '黄坡', 'B组']) +
            '</sheetData></worksheet>',
        ),
        'xl/worksheets/sheet1.xml': strToU8(
          '<worksheet><sheetData>' +
            row(['比赛日期', '时间', '场地', '主队', '客队', '小组']) +
            row(['46387', '0.75', '石鼓', '黄坡', '祥山', 'A组']) +
            (formula ? '<row><c><f>1+1</f></c></row>' : '') +
            '</sheetData></worksheet>',
        ),
      }),
    ).toString('base64'),
  };
}
it('reads the first tab by relationship, including absolute parts, and never guesses a missing or external sheet', async () => {
  for (const name of ['worksheets/sheet2.xml', '/xl/worksheets/sheet2.xml']) {
    const result = await parseSheet(excel(true, name));
    expect(result.rows[0]).toMatchObject({ home: '祥山', away: '黄坡', group: 'B' });
  }
  for (const name of [
    'worksheets/sheet999.xml',
    '../worksheets/sheet1.xml',
    'https://example.invalid/sheet.xml',
  ])
    await expect(parseSheet(excel(false, name))).rejects.toThrow();
  await expect(parseSheet(excel(false, 'worksheets/sheet1.xml', 'External'))).rejects.toThrow();
});
it('parses Excel serial dates and time, GB headers, quoted CSV and rejects formula cells and oversized files', async () => {
  const x = await parseSheet(excel());
  expect(x.rows).toEqual([
    {
      date: new Date((46387 - 25569) * 86400000).toISOString().slice(0, 10),
      time: '18:00',
      group: 'A',
      home: '黄坡',
      away: '祥山',
      court: '石鼓',
    },
  ]);
  await expect(parseSheet(excel(true))).rejects.toThrow('公式');
  await expect(parseSheet({ ...excel(), base64: 'a'.repeat(700000) })).rejects.toThrow();
  const teams = await parseSheet({
    kind: 'teams',
    filename: '队伍.csv',
    base64: Buffer.from('球队,分组,人数\r\n"城南,一队",B组,12人').toString('base64'),
  });
  expect(teams.rows).toEqual([{ teamName: '城南,一队', group: 'B', playerCount: 12 }]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function mock(reply: unknown) {
  vi.stubEnv('SCB_ORGANIZER_AI_ENDPOINT', 'https://mock.invalid/chat/completions');
  vi.stubEnv('SCB_ORGANIZER_AI_MODEL', 'test');
  vi.stubEnv('SCB_ORGANIZER_AI_KEY', 'test-only');
  const calls = vi.fn(async (_url: string, _data: RequestInit) =>
    Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] }),
  );
  vi.stubGlobal('fetch', calls);
  return calls;
}
it('only the masked regulation text and unrecognized headers go to the configured adapter; hallucinated fields are discarded', async () => {
  const calls = mock({ name: '不存在的名称', teamName: 0 });
  expect(await regulations('赛事名：渔网杯\n32支球队，五人制，电话13800000000')).toMatchObject({
    name: '渔网杯',
    teamCount: 32,
    playersPerSide: 5,
  });
  expect(String(calls.mock.calls[0]![1].body)).not.toContain('13800000000');
  const file = {
    kind: 'teams',
    filename: 'x.csv',
    base64: Buffer.from('出战单位,组别\n黄坡,A').toString('base64'),
  };
  expect(await parseSheet(file)).toEqual({
    method: 'AI',
    rows: [{ teamName: '黄坡', group: 'A' }],
  });
  expect(String(calls.mock.calls[1]![1].body)).not.toContain('黄坡');
});
it('recap never trusts model score prose and remains editable without a provider', async () => {
  const f = {
    roundNo: 1,
    home: '黄坡',
    away: '祥山',
    homeScore: 78,
    awayScore: 72,
    startsAt: '',
    courtName: '场馆',
    eventName: '渔网杯',
    regulation: 4,
    periods: [
      [18, 20],
      [21, 16],
      [17, 20],
      [22, 16],
    ].map(([home, away], i) => ({ period: i + 1, home: home!, away: away! })),
  };
  const calls = mock({ titleIndex: 2, highlight: 4, body: '999 分虚假赛果' });
  const result = await writeReport(f);
  expect(result.method).toBe('AI');
  expect(result.body).toContain('56 平');
  expect(result.body).toContain('78 比 72');
  expect(result.body).not.toContain('999');
  expect(String(calls.mock.calls[0]![1].body)).not.toContain('黄坡');
  calls.mockRejectedValueOnce(new Error('offline'));
  expect((await writeReport(f)).method).toBe('RULES');
});
