const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const api = require('../utils/api.js');

const root = path.resolve(__dirname, '..');
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const orgId = id(1),
  eventId = id(2),
  actor = id(3),
  revisionId = id(4),
  court = id(5);
const base = '/v1/orgs/' + orgId + '/events/' + eventId;
const revision = '/v1/orgs/' + orgId + '/schedule-revisions/' + revisionId;
const event = {
  id: eventId,
  orgId,
  name: '合成赛',
  format: 'ROUND_ROBIN',
  version: 7,
  status: 'REGISTRATION_CLOSED',
  permissions: { canManageEvent: true },
  startDate: '2026-12-31',
  endDate: '2027-01-02',
  venueName: '东馆',
};
const teams = ['黄坡队', '祥山队', '石鼓队', '沙田队'].map((teamName, i) => ({
  entryId: id(i + 10),
  teamName,
  group: 'A',
}));
const checks = ['info', 'teams', 'schedule', 'venue'].map((key) => ({ key, passed: true }));
const common = {
  event,
  organizer: { region: '石鼓镇' },
  teams,
  checks,
  courts: [{ id: court, name: '东馆' }],
  canImportSchedule: true,
  matchCount: 0,
};
const publishable = {
  ...common,
  canImportSchedule: false,
  revisionId,
  revisionVersion: 2,
  canPublish: true,
  matchCount: 1,
};
const opened = {
  ...common,
  canImportTeams: true,
  event: { ...event, status: 'REGISTRATION_OPEN' },
};
const tap = (dataset = {}, value) => ({ currentTarget: { dataset }, detail: { value } });
const org = { id: orgId, name: '主办方', role: 'ORG_OWNER' };

async function fixture(screen, plan = common, handler = () => {}, options = {}) {
  let viewer = actor,
    epoch = 1;
  const listeners = new Set();
  const calls = [];
  const wx = createWx({ modalAnswers: options.answers || [true] });
  wx.chooseMessageFile = ({ success }) =>
    success({ tempFiles: [{ path: 'temp.xlsx', name: '赛表.xlsx', size: options.size ?? 3 }] });
  wx.getFileSystemManager = () => ({ readFile: ({ success }) => success({ data: 'YWJj' }) });
  const client = {
    viewerId: () => viewer,
    hasSession: () => !!viewer,
    sessionRevision: () => epoch,
    onSessionChange(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    async request(url, method = 'GET', body) {
      calls.push({ url, method, body });
      assert.ok(api.pathAllowed(url, method), url);
      if (url === '/v1/auth/session')
        return { data: { user: { id: actor }, organizations: [org], teamContexts: [] } };
      if (url === base + '/organizer') return { data: typeof plan === 'function' ? plan() : plan };
      const data = await handler(url, body, method);
      if (data === undefined) throw new Error('Unexpected URL ' + url);
      return { data, meta: {} };
    },
  };
  const route = screen.includes('/') ? 'pages/' + screen : 'pages/organizer/' + screen;
  const h = loadPage({
    wx,
    root,
    route,
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  const page = h.page;
  page.onLoad({ orgId, eventId, ...options.query });
  await page.onShow();
  if (route === 'pages/org-event/index') await h.flush();
  return {
    ...h,
    wx,
    client,
    calls,
    posts: () => calls.filter((c) => c.method === 'POST'),
    switchUser() {
      viewer = id(83);
      epoch++;
      for (const listener of listeners) listener();
    },
  };
}

test('organizer regulations prefill only reviewed fields; no private text in URL or local draft', async () => {
  const h = await fixture('my-events/create', common, (url, body) => {
    assert.equal(url, '/v1/orgs/' + orgId + '/organizer/regulations');
    assert.equal(body.text, '合成规程');
    return {
      name: '杯赛',
      teamCount: 12,
      region: '石鼓镇',
      playersPerSide: 3,
      startDate: '2027-01-01',
      endDate: '2027-01-07',
      method: 'RULES',
      actorIndex: 0,
    };
  });
  const p = h.page;
  p.toggleRules();
  p.input(tap({ field: 'rulesText' }, '合成规程'));
  await p.recognize();
  assert.equal(p.data.method, '规则', p.data.message);
  assert.equal(p.data.actorIndex, 1);
  assert.equal(p.data.teamCount, 12);
  p.choice(tap({ field: 'teamCount', step: '1' }));
  p.choice(tap({ field: 'cover' }));
  p.submit();
  const url = h.wx.calls.find((c) => c.type === 'navigateTo').url;
  assert.equal(url.includes('杯赛'), false);
  const fields = h.requireLocal('utils/event-prefill.js').take(url.split('prefill=')[1], orgId);
  assert.equal(fields.settings.teamCount, 13);
  assert.equal(fields.settings.playersPerSide, 3);
  assert.equal(fields.settings.cover, 'live');
  assert.equal(fields.settings.endDate, '2027-01-07');
  assert.equal(JSON.stringify(fields).includes('合成规程'), false);
  p.submit(tap({ action: 'save' }));
  const drafts = h.requireLocal('pages/my-events/drafts.js').list(actor);
  assert.equal(drafts[0].settings.region, '石鼓镇');
  assert.equal(JSON.stringify(drafts).includes('合成规程'), false);
});

test('organizer workspace routes only to the selected event, and falls back for mismatched data', async () => {
  for (const decision of ['allow', 'staff', 'foreign']) {
    const raw = { ...event, permissions: { canManageEvent: decision !== 'staff' } };
    const h = await fixture(
      'org-event/index',
      decision === 'foreign' ? { ...common, event: { ...event, id: id(9) } } : common,
      (url) => {
        if (url === base) return raw;
        if (url === base + '/registration')
          return { event: raw, counts: { APPROVED: 4, SUBMITTED: 0 }, freeze: { version: 1 } };
        if (url === base + '/matches?limit=100') return [];
      },
    );
    const p = h.page;
    p.organizer(tap({ page: 'teams', orgId: id(9), eventId: id(9) }));
    const url = h.wx.calls.find((c) => c.type === 'navigateTo')?.url;
    if (decision === 'allow')
      assert.equal(url, '/pages/organizer/teams?orgId=' + orgId + '&eventId=' + eventId);
    else assert.equal(url, undefined);
    if (decision === 'staff')
      assert.equal(
        h.calls.some((c) => c.url.endsWith('/organizer')),
        false,
      );
  }
});

test('private organizer pages refuse foreign event or org, invalid IDs, and stale account data', async () => {
  for (const screen of ['teams', 'import', 'check']) {
    for (const changed of [{ id: id(91) }, { orgId: id(92) }]) {
      const h = await fixture(screen, { ...common, event: { ...event, ...changed } });
      assert.equal(h.page.data.plan, null);
      assert.equal(h.posts().length, 0);
      assert.match(h.page.data.error, /赛事不符/);
    }
    const broken = await fixture(screen, common, undefined, { query: { orgId: 'invalid' } });
    assert.equal(broken.calls.length, 0);
    const h = await fixture(screen, common);
    assert.equal(h.page.data.plan.event.id, eventId);
    h.switchUser();
    assert.equal(h.page.data.plan, null);
    assert.equal(h.page.data.rows?.length || 0, 0);
    h.page.go(tap({ page: 'event-setup' }));
    assert.equal(
      h.wx.calls.some((c) => c.type === 'navigateTo'),
      false,
    );
  }
});

function preview(body, issues = []) {
  return {
    preview: {
      id: id(7),
      previewHash: 'preview-' + body.rows.length,
      eventVersion: event.version,
      rows: body.rows,
      issues,
      canCommit: !issues.length,
    },
  };
}
test('teams file intake, duplicate reporting, editing, filtering, and single confirmed import', async () => {
  const h = await fixture('teams', opened, (url, body) => {
    if (url === base + '/organizer/parse') {
      assert.equal(body.kind, 'teams');
      assert.equal(body.base64, 'YWJj');
      return {
        method: 'RULES',
        rows: [
          { teamName: '黄坡队', group: 'A', playerCount: 12 },
          { teamName: '黄坡队', group: 'A' },
        ],
      };
    }
    if (url === base + '/team-import/previews') {
      const conflict = body.rows[1].teamName === '黄坡队';
      return preview(body, conflict ? [{ row: 2, message: '队名重复' }] : []);
    }
    if (url === base + '/team-import/commit') {
      assert.equal(body.previewId, id(7));
      assert.equal(body.previewHash, 'preview-2');
      assert.equal(body.expectedEventVersion, 7);
      return { entries: [] };
    }
  });
  const p = h.page;
  await p.choose();
  assert.equal(p.data.issueCount, 1, p.data.error);
  assert.equal(p.data.visible[1].issue, '队名重复');
  assert.equal(JSON.stringify(p.data).includes('YWJj'), false);
  p.commit();
  assert.equal(h.posts().length, 2);
  p.edit(tap({ index: 1 }));
  p.change(tap({ field: 'teamName' }, '祥山队'));
  p.change(tap({ field: 'group' }, 'B'));
  await p.save(tap());
  assert.equal(p.data.issueCount, 0, p.data.error);
  p.group(tap({}, '2'));
  assert.equal(p.data.visible[0].teamName, '祥山队');
  p.search(tap({}, '黄坡'));
  assert.equal(p.data.filtered, 0);
  await Promise.all([p.commit(), p.commit()]);
  assert.equal(p.data.done, true, p.data.error);
  assert.equal(h.posts().filter((c) => c.url.endsWith('/commit')).length, 1);
  assert.equal(h.wx.storage.size, 0);
});

test('reject files before reading when registration closed or over 512 KB; stale picker cannot upload', async () => {
  const closed = await fixture('teams');
  await closed.page.choose();
  assert.equal(closed.posts().length, 0);
  const h = await fixture('teams', opened, undefined, { size: 524289 });
  await h.page.choose();
  assert.match(h.page.data.error, /512 KB/);
  assert.equal(h.posts().length, 0);
  const other = await fixture('teams', opened);
  other.wx.chooseMessageFile = ({ success }) => {
    other.switchUser();
    success({ tempFiles: [{ name: 'a.csv', path: 'tmp', size: 3 }] });
  };
  await other.page.choose();
  assert.equal(other.posts().length, 0);
});

test('uncertain team commit retains only original command, and prevents second import', async () => {
  const h = await fixture('teams', opened, (url, body) => {
    if (url.endsWith('/previews')) return preview(body);
    if (url.endsWith('/commit')) throw new Error('网络中断');
  });
  const p = h.page;
  p.edit(tap({ index: -1 }));
  p.change(tap({ field: 'teamName' }, '黄坡队'));
  await p.save(tap());
  await p.commit();
  assert.equal(p.data.pending, true, p.data.error);
  assert.equal(h.wx.storage.size, 1);
  const original = Array.from(h.wx.storage.values())[0];
  assert.equal(original.kind, 'COMMIT');
  assert.equal(original.path, base + '/team-import/commit');
  assert.equal(JSON.stringify(original).includes('黄坡队'), false);
  await p.commit();
  assert.equal(h.posts().length, 2);
});

const games = [
  { home: '黄坡队', away: '祥山队' },
  { home: '石鼓队', away: '沙田队' },
].map((r) => ({ ...r, court: '东馆', group: 'A', date: '2026-12-31', time: '19:30' }));
function sheet(url, body) {
  if (url.endsWith('/parse')) return { method: 'AI', rows: games };
  if (url.endsWith('/preview')) {
    const conflict = body.rows[0].time === body.rows[1].time;
    return {
      hash: conflict ? 'conflict' : 'approved',
      rows: body.rows,
      conflicts: conflict
        ? [
            {
              index: 1,
              message: '场地冲突',
              suggestion: { date: '2026-12-31', time: '21:00', court: '东馆' },
            },
          ]
        : [],
    };
  }
}
test('schedule preview cannot commit conflicts and suggestion requires another server preview', async () => {
  const h = await fixture('import', common, (url, body) => {
    if (url.endsWith('/confirm')) {
      assert.equal(body.hash, 'approved');
      assert.equal(body.expectedEventVersion, 7);
      assert.equal(body.rows[1].time, '21:00');
      assert.equal('index' in body.rows[1], false);
      return { revisionId };
    }
    return sheet(url, body);
  });
  const p = h.page;
  await p.choose();
  assert.equal(p.data.conflicts.length, 1, p.data.error);
  assert.equal(p.data.conflicts[0].clashes.length, 2);
  assert.equal(p.data.teamCount, 4);
  await p.commit();
  assert.equal(h.posts().length, 2);
  await p.accept(tap({ index: 1 }));
  assert.equal(p.data.hash, 'approved');
  await Promise.all([p.commit(), p.commit()]);
  assert.equal(p.data.done, true, p.data.error);
  assert.deepEqual(
    h.posts().map((c) => c.url.split('/').pop()),
    ['parse', 'preview', 'preview', 'confirm'],
  );
});

test('manual schedule edits invalidate old hash; no overwrite after review failure or existing revision', async () => {
  const h = await fixture('import', common, (url, body) => {
    if (url.endsWith('/preview') && body.rows[1].time === '20:15') throw new Error('越界');
    return sheet(url, body);
  });
  const p = h.page;
  await p.choose();
  await p.accept(tap({ index: 1 }));
  p.edit(tap({ index: 1 }));
  p.change(tap({ field: 'time' }, '20:15'));
  await p.save();
  await p.commit();
  assert.equal(p.data.hash, '');
  assert.match(p.data.error, /越界/);
  assert.equal(
    h.posts().some((c) => c.url.endsWith('/confirm')),
    false,
  );
  for (const plan of [
    publishable,
    { ...common, courts: [] },
    { ...common, canImportSchedule: false },
  ]) {
    const locked = await fixture('import', plan);
    await locked.page.choose();
    assert.equal(locked.posts().length, 0);
    assert.notEqual(locked.page.data.blocker, '');
  }
});

test('audience preview only shows anonymous fixture fields from current revision', async () => {
  const h = await fixture('check', publishable, (url) => {
    if (url === revision)
      return {
        id: revisionId,
        eventId,
        version: 2,
        eventVersion: 7,
        isCurrent: true,
        participants: teams,
        fixtures: [
          {
            fixtureKey: 'key',
            homeEntryId: id(10),
            awayEntryId: id(11),
            courtId: court,
            startsAt: '2026-12-31T11:30:00Z',
            internal: 'secret',
          },
        ],
      };
  });
  await h.page.audience();
  assert.equal(h.page.data.fixtures[0].home, '黄坡队');
  assert.match(h.page.data.fixtures[0].time, /19:30/);
  assert.equal(JSON.stringify(h.page.data.fixtures).includes('secret'), false);
  await h.page.publish();
  assert.equal(h.posts().length, 0);
});

test('publication rechecks event/revision, disabled guest access excludes directory, cancellation and account switch abort', async () => {
  let plan = publishable;
  const stale = await fixture('check', () => plan);
  plan = { ...publishable, revisionVersion: 3 };
  await stale.page.publish();
  assert.equal(stale.posts().length, 0);
  assert.equal(stale.page.data.locked, true);
  const h = await fixture('check', publishable, () => ({}));
  h.page.toggle(tap({ key: 'view' }));
  h.page.toggle(tap({ key: 'list' }));
  assert.equal(h.page.data.list, false);
  await h.page.publish();
  assert.deepEqual(
    h.posts().map((c) => c.url),
    [revision + '/publish'],
  );
  const declined = await fixture('check', publishable, undefined, { answers: [false] });
  await declined.page.publish();
  assert.equal(declined.posts().length, 0);
  const reset = await fixture('check', publishable);
  reset.wx.showModal = ({ success }) => {
    reset.switchUser();
    success({ confirm: true });
  };
  await reset.page.publish();
  assert.equal(reset.posts().length, 0);
});

test('publication, public viewing and listing each consume fresh versions; partial failure locks against repeats', async () => {
  for (const fail of [false, true]) {
    let step = 0;
    const h = await fixture('check', publishable, (url, body) => {
      if (url === revision + '/publish') {
        assert.equal(body.expectedEventVersion, 7);
        assert.equal(body.expectedRevisionVersion, 2);
        step++;
        return {};
      }
      if (url === base + '/directory') {
        return {
          event: { id: eventId, version: 7 + step },
          publication: step >= 2 ? { status: 'ACTIVE', publicEventId: 'x'.repeat(43) } : null,
          listing: step >= 3 ? { id: id(90) } : null,
          capabilities: { canList: step === 2 },
        };
      }
      if (url === base + '/public-viewing-commands') {
        assert.equal(body.expectedEventVersion, 8);
        step++;
        return {};
      }
      if (url === base + '/directory-commands') {
        assert.equal(body.expectedEventVersion, 9);
        assert.equal(body.displayCity, '石鼓镇');
        if (fail) throw new Error('网络中断');
        step++;
        return {};
      }
    });
    await Promise.all([h.page.publish(), h.page.publish()]);
    assert.equal(h.page.data.done, !fail, h.page.data.error);
    assert.equal(h.page.data.locked, fail);
    if (fail) assert.match(h.page.data.notice, /赛程已发布.*列入公开目录/);
    await h.page.publish();
    assert.equal(h.posts().length, 3);
  }
});

test('organizer five-screen native templates render at 320 / 390 / 430', () => {
  for (const name of ['create', 'desk', 'teams', 'import', 'check']) {
    const fixture = require('../../../tests/mini-program/fixtures/organizer-' + name + '.json');
    for (const width of [320, 390, 430]) {
      const preview = buildPreview({
        root,
        route: fixture.route,
        data: fixture.data,
        width,
        height: 844,
      });
      for (const label of fixture.expectText) assert.ok(preview.phone.includes(label), label);
    }
  }
});

test('only an explicit current-event team import grant allows roster edits or file intake', async () => {
  for (const canImportTeams of [false, undefined]) {
    const h = await fixture('teams', { ...opened, canImportTeams });
    assert.equal(h.page.data.canImport, false);
    assert.equal(h.page.data.existing.length, 4);
    await h.page.choose();
    h.page.edit(tap({ index: -1 }));
    await h.page.recheck();
    assert.equal(h.page.data.editor, null);
    assert.equal(h.posts().length, 0);
  }
});
test('approved organization form sends chosen organizer metadata with the native event create POST', async () => {
  const h = await fixture('my-events/create', common, (url) => {
    if (url.endsWith('/event-templates'))
      return {
        presets: [],
        templates: [],
        capabilities: { canInstantiate: true, canManageTemplates: true },
      };
    if (url.endsWith('/events')) return { id: eventId };
    if (url === base) return { ...event, status: 'DRAFT' };
  });
  const create = h.page;
  create.input(tap({ field: 'name' }, '合成赛事'));
  create.input(tap({ field: 'region' }, '石鼓镇'));
  create.choice(tap({ field: 'playersPerSide', step: '3' }));
  create.choice(tap({ field: 'cover' }));
  create.choice(tap({ field: 'teamCount', step: '-1' }));
  create.choice(tap({ field: 'startDate' }, '2027-02-03'));
  create.submit();
  const bridge = h.requireLocal('utils/event-prefill.js');
  const prefill = h.wx.calls.find((c) => c.type === 'navigateTo').url.split('prefill=')[1];
  const form = loadPage({
    root,
    route: 'pages/event-setup/index',
    wx: h.wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { ...api, getClient: () => h.client },
      [path.join(root, 'utils/event-prefill.js')]: bridge,
    },
  });
  form.page.onLoad({ orgId, prefill });
  await form.flush();
  assert.equal(form.page.data.prefillBlocked, false, form.page.data.templateError);
  await form.page.create();
  const sent = h.posts()[0];
  assert.equal(sent.url, '/v1/orgs/' + orgId + '/events');
  assert.equal(sent.body.startDate, '2027-02-03');
  assert.equal(sent.body.format, 'GROUP_KNOCKOUT');
  assert.deepEqual(
    { ...sent.body.organizer },
    { region: '石鼓镇', teamCount: 31, playersPerSide: 3, cover: 'live' },
  );
  assert.equal(form.page.eventId, eventId);
});
