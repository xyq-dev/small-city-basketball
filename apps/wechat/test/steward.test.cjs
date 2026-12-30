const test = require('node:test');
const assert = require('node:assert/strict');
const { inflateRawSync } = require('node:zlib');
const api = require('../utils/api');
const { fixture, id, root, route } = require('./helpers/steward.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');

const orgId = id(1),
  eventId = id(2);
const base = '/v1/orgs/' + orgId + '/events/' + eventId;
const path = base + '/organizer/steward/';
const plan = {
  event: {
    id: eventId,
    orgId,
    name: '合成测试赛',
    format: 'GROUP_KNOCKOUT',
    version: 6,
    status: 'REGISTRATION_OPEN',
    permissions: { canManageEvent: true },
    venueName: '合成馆',
    startDate: '2026-12-31',
    endDate: '2027-02-08',
  },
  teams: [],
  checks: [],
  courts: [{ name: '合成馆' }],
  organizer: { region: '合成市' },
  canImportTeams: true,
};
const groups = 'ABCDEFGH';
const sheet = {
  method: 'RULES',
  sheetName: '测试',
  teamCount: 32,
  groupCount: 8,
  corrections: [{ officialOrder: 15, from: '2026-01-10', to: '2027-01-10' }],
  rows: Array.from({ length: 48 }, (_, i) => {
    const group = groups[Math.floor(i / 6)],
      pair = ['12', '34', '13', '24', '14', '23'][i % 6];
    return {
      officialOrder: i + 1,
      date:
        i === 0
          ? '2026-12-31'
          : i === 14 || i === 15
            ? '2027-01-10'
            : '2027-01-' + String(Math.ceil(i / 2)).padStart(2, '0'),
      time: i === 15 ? '20:25' : i % 2 ? '21:15' : '19:30',
      court: '合成馆',
      group,
      home: group + '队' + pair[0],
      away: group + '队' + pair[1],
    };
  }),
  slots: Array.from({ length: 8 }, (_, i) => ({
    officialOrder: 49 + i,
    slotCode: 'P0' + (i + 1),
    date: '2027-02-0' + (i + 1),
    time: '18:00',
    court: '合成馆',
    homeGroupKey: groups[i],
    homeGroupRank: 2,
    awayGroupKey: groups[(i + 2) % 8],
    awayGroupRank: 3,
  })),
};
const proof = {
  hash: 'proof-6',
  newTeamCount: 32,
  reusedTeamCount: 0,
  conflicts: [],
  shortGapWarnings: [
    { officialOrder: 15, nextOfficialOrder: 16, gapMinutes: 55, requiresConfirmation: true },
  ],
};
const receipt = { publicEventId: 'v'.repeat(43), eventVersion: 7, matchCount: 48, slotCount: 8 };
const tap = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
function run(inputs = {}, options = {}) {
  const responses = { parse: sheet, preview: proof, publish: receipt, ...inputs };
  return fixture({
    ...options,
    handler: async (url, method, body) => {
      if (url === base + '/organizer') return { data: responses.plan || plan };
      assert.equal(method, 'POST');
      assert.ok(url.startsWith(path));
      const value = responses[url.slice(path.length)];
      return { data: typeof value === 'function' ? await value(body) : value };
    },
  });
}
const openPreview = async (p) => {
  await p.sChoose();
  p.sConfirmYear();
  p.sConfirmGap();
  p.sNext();
  assert.equal(p.data.step, 3, p.data.error);
};

test('steward endpoints are scoped POST-only actions without query or arbitrary suffixes', () => {
  for (const op of ['parse', 'preview', 'publish']) {
    assert.ok(api.pathAllowed(path + op, 'POST'));
    for (const verb of ['GET', 'PUT', 'DELETE'])
      assert.equal(api.pathAllowed(path + op, verb), false);
    for (const url of [
      path + op + '?x=1',
      path + op + '/f',
      path.replace(eventId, 'not-event') + op,
    ])
      assert.equal(api.pathAllowed(url, 'POST'), false);
  }
});

test('empty open roster has a scoped import shortcut, without changing regular import', async () => {
  for (const granted of [true, false]) {
    const h = await fixture({
      screen: 'pages/org-event/index',
      handler: async (url) => {
        if (url === '/v1/auth/session')
          return {
            data: {
              user: { id: id(3) },
              organizations: [{ id: orgId, name: '合成组织', role: 'ORG_OWNER' }],
              teamContexts: [],
            },
          };
        if (url === base) return { data: plan.event };
        if (url === base + '/organizer') return { data: { ...plan, canImportTeams: granted } };
        if (url === base + '/registration')
          return {
            data: { event: plan.event, counts: { APPROVED: 0, SUBMITTED: 0 }, freeze: null },
          };
        if (url === base + '/matches?limit=100') return { data: [] };
        throw new Error('unused');
      },
    });
    assert.equal(h.page.data.plan?.steward, granted);
    h.page.organizer(tap({ page: 'steward' }));
    const link = h.wx.calls.find((c) => c.type === 'navigateTo');
    if (granted)
      assert.equal(
        link.url,
        '/' + route + '?orgId=' + orgId + '&eventId=' + eventId + '&steward=1',
      );
    else assert.equal(link, undefined);
  }
});

// The standalone Windows WeChat suite runs without npm install. This only
// reads our bundled, comment-free DEFLATE fixture, never an uploaded workbook.
function readBundledSheets(bytes) {
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const entries = bytes.readUInt16LE(end + 10);
  let index = bytes.readUInt32LE(end + 16);
  const sheets = Object.create(null);
  for (let n = 0; n < entries; n++) {
    assert.equal(bytes.readUInt32LE(index), 0x02014b50);
    assert.equal(bytes.readUInt16LE(index + 10), 8);
    const local = bytes.readUInt32LE(index + 42);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    const next = index + 46 + bytes.readUInt16LE(index + 28);
    const name = bytes.toString('utf8', index + 46, next);
    const data = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const raw = bytes.subarray(data, data + bytes.readUInt32LE(index + 20));
    sheets[name] = inflateRawSync(raw, { maxOutputLength: 1024 * 1024 });
    assert.equal(sheets[name].length, bytes.readUInt32LE(index + 24));
    index = next + bytes.readUInt16LE(index + 30) + bytes.readUInt16LE(index + 32);
  }
  assert.equal(index, end);
  return sheets;
}

test('native template is a local Excel workbook, no organizer data is included', async () => {
  const { wx, page, calls } = await run();
  let write, opened;
  wx.env = { USER_DATA_PATH: 'tmp' };
  wx.getFileSystemManager = () => ({
    writeFile: (opts) => {
      write = opts;
      opts.success();
    },
  });
  wx.openDocument = (opts) => {
    opened = opts;
    opts.success();
  };
  await page.sTemplate();
  assert.equal(write.filePath, opened.filePath);
  assert.equal(opened.fileType, 'xlsx');
  assert.equal(opened.showMenu, true);
  const xlsx = readBundledSheets(Buffer.from(write.data, write.encoding));
  const content = xlsx['xl/worksheets/sheet1.xml'].toString('utf8');
  assert.equal((content.match(/<row /g) || []).length, 57);
  assert.match(content, /P08/);
  assert.ok(!Object.keys(xlsx).some((k) => k.includes('externalLinks')));
  assert.equal(calls.length, 1);
});

test('32 teams and 48 + 8 require date consent, risk acknowledgement and current-event confirmation exactly once', async () => {
  const { page: p, calls, wx } = await run({}, { answers: [false, true] });
  await Promise.all([p.sChoose(), p.sChoose()]);
  assert.equal(p.data.step, 2, p.data.error);
  assert.equal(p.data.method, '规则识别完成');
  assert.equal(p.data.matches[48].home, 'A组第2名');
  assert.equal(p.data.matches[55].label, 'P08');
  assert.equal(p.data.proof.gaps[0].minutes, 55);
  p.sNext();
  assert.equal(p.data.step, 2);
  p.sConfirmYear();
  p.sNext();
  assert.equal(p.data.step, 2);
  p.sConfirmGap();
  p.sNext();
  assert.equal(p.data.step, 3);
  assert.equal(p.data.dateRange, '2026.12.31 – 2027.02.08');
  await p.sPublish();
  assert.equal(calls.length, 3);
  await Promise.all([p.sPublish(), p.sPublish()]);
  assert.equal(p.data.done, true, p.data.error);
  assert.equal(p.data.sheet, null);
  await p.sPublish();
  await p.sChoose();
  assert.deepEqual(
    calls.map((c) => c.url),
    [base + '/organizer', path + 'parse', path + 'preview', path + 'publish'],
  );
  const input = calls.at(-1).body;
  assert.deepEqual(input.rows, sheet.rows);
  assert.deepEqual(input.slots, sheet.slots);
  assert.equal(input.confirmPublic, true);
  assert.equal(input.shortGapConfirmed, true);
  assert.match(input.shortGapReason, /后场顺延/);
  assert.equal(input.hash, proof.hash);
  assert.equal(input.expectedEventVersion, 6);
  assert.deepEqual(Object.keys(calls[1].body).sort(), ['base64', 'filename']);
  p.sOpenPublic();
  assert.ok(
    wx.calls.some(
      (c) => c.type === 'navigateTo' && c.url.endsWith('?event=' + receipt.publicEventId),
    ),
  );
});

test('court/time edits clear stale approval, city changes invalidate preview, conflicts block publish', async () => {
  let n = 0;
  const { page: p, calls } = await run({
    preview: () =>
      ++n === 1
        ? proof
        : n === 2
          ? { ...proof, hash: 'new', shortGapWarnings: [] }
          : { ...proof, conflicts: [{ message: '同场地冲突' }] },
  });
  await openPreview(p);
  p.sBack();
  p.sEdit(tap({ order: 16 }));
  p.sEditField(tap({ field: 'time' }, '21:45'));
  await p.sApply();
  assert.equal(calls.at(-1).body.rows[15].time, '21:45');
  assert.equal(p.data.gapAccepted, false);
  assert.equal(p.data.yearAccepted, false);
  assert.equal(p.data.proof.hash, 'new');
  p.sCity(tap({}, '合成地区'));
  p.sConfirmYear();
  p.sNext();
  assert.equal(p.data.proof, null);
  assert.equal(p.data.step, 2);
  await p.sCheck();
  assert.equal(calls.at(-1).body.city, '合成地区');
  p.sConfirmGap();
  p.sNext();
  await p.sPublish();
  assert.equal(p.data.step, 2);
  assert.ok(!calls.some((c) => c.url.endsWith('publish')));
});

test('permissions, cross-event reads and an existing notice never allow overwriting', async () => {
  for (const candidate of [
    { ...plan, canImportTeams: false },
    { ...plan, event: { ...plan.event, id: id(22) } },
    { ...plan, event: { ...plan.event, orgId: id(33) } },
    { ...plan, revisionId: id(9) },
    { ...plan, scheduleNotice: receipt },
  ]) {
    const { page, calls } = await run({ plan: candidate });
    await page.sChoose();
    await page.sPublish();
    await page.withdrawNotice();
    assert.equal(calls.length, 1);
    if (candidate.scheduleNotice) {
      assert.equal(page.data.done, true);
      assert.equal(page.data.publishedId, receipt.publicEventId);
    }
  }
  const { page } = await run({
    plan: { ...plan, teams: Array(32).fill({}), canImportTeams: false, canPublishNotice: true },
    sheet,
    preview: { ...proof, newTeamCount: 0, reusedTeamCount: 32 },
  });
  await openPreview(page);
  assert.equal(page.data.proof.reusedTeams, 32);
});

test('an invalid file, unrecognized sheet or changed account cannot carry stale rows to another preview', async () => {
  const oversize = await run({}, { bytes: Buffer.alloc(524289) });
  await oversize.page.sChoose();
  assert.match(oversize.page.data.error, /512/);
  assert.equal(oversize.calls.length, 1);
  let n = 0;
  const { page: p, calls } = await run({
    parse: () => (++n === 1 ? sheet : { ...sheet, slots: [] }),
  });
  await p.sChoose();
  p.sConfirmGap();
  await p.sChoose();
  assert.equal(p.data.proof, null);
  assert.equal(p.data.sheet, null);
  assert.equal(calls.length, 4);
  for (const action of ['switch', 'close', 'event']) {
    let finish;
    const h = await run({
      parse: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    const request = h.page.sChoose();
    await h.flush();
    if (action === 'switch') h.switchUser();
    else if (action === 'event') h.page.onLoad({ orgId, eventId: id(5), steward: '1' });
    else h.page.onUnload();
    finish(sheet);
    await request;
    assert.equal(h.page.data.sheet, null);
    assert.equal(h.calls.length, 2);
  }
});

test('missing rules link to setup; a dropped publication response requires a fresh read', async () => {
  const revoked = await run({
    preview: () => {
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    },
  });
  await revoked.page.sChoose();
  assert.equal(revoked.page.data.sheet, null);
  assert.match(revoked.page.data.error, /无权/);
  const missing = await run({
    preview: () => {
      throw Object.assign(new Error('请锁定积分规则'), { code: 'NOTICE_NOT_OPEN' });
    },
  });
  await missing.page.sChoose();
  assert.equal(missing.page.data.suggestSetup, true);
  missing.page.sNext();
  assert.equal(missing.page.data.step, 2);
  const h = await run({
    publish: () => {
      throw new Error('请求超时');
    },
  });
  await openPreview(h.page);
  await h.page.sPublish();
  await h.page.sPublish();
  assert.equal(h.page.data.locked, true);
  assert.equal(h.calls.filter((c) => c.url === path + 'publish').length, 1);
});

test('native markup renders choose, corrected review, adjustments, all slots and success at 320 / 390 / 430', async () => {
  const h = await run({ parse: { ...sheet, method: 'AI' } });
  const p = h.page;
  const states = [];
  const capture = (text) => states.push([structuredClone(p.data), text]);
  capture('从微信聊天选择文件');
  await p.sChoose();
  capture('AI 辅助识别完成');
  p.sEdit(tap({ order: 15 }));
  capture('应用并复查');
  p.sDismiss();
  p.sConfirmYear();
  p.sConfirmGap();
  p.sNext();
  capture('一键确认发布 56 场');
  p.sAll();
  capture('第 56 场');
  await p.sPublish();
  capture('查看公开赛程');
  for (const [data, text] of states) {
    for (const width of [320, 390, 430]) {
      const { phone } = buildPreview({ root, route, data, width, height: 844 });
      assert.ok(phone.includes(text), text);
    }
  }
});
