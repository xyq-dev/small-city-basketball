const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');

const root = path.resolve(__dirname, '..');
const route = 'pages/org-event/index';
const scoring = 'pages/scoring-tasks/index';
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const orgId = id(2);
const eventId = id(3);
const matchId = id(4);
const other = id(9);
const base = '/v1/orgs/' + orgId + '/events/' + eventId;
const query = '?orgId=' + orgId + '&eventId=' + eventId;
const publicId = 'a'.repeat(43);
const tap = (dataset) => ({ currentTarget: { dataset } });
const reply = (data, nextCursor = null) => ({ data, meta: { nextCursor } });
const publication = { status: 'ACTIVE', publicEventId: publicId };
const match = {
  id: matchId,
  eventId,
  startsAt: '2026-11-06T01:00:00Z',
  roundNo: 1,
  status: 'READY',
};
const task = { ...match, matchId, eventName: '合成联赛', homeTeamName: '甲', awayTeamName: '乙' };

function device({
  page = route,
  role = 'ORG_ADMIN',
  event = {},
  freeze = { version: 1 },
  routes = {},
} = {}) {
  const h = loadPage({ root, route: page });
  const paths = [];
  const raw = {
    orgId,
    id: eventId,
    name: '合成镇街联赛',
    status: 'REGISTRATION_CLOSED',
    teamCount: 12,
    venueName: '合成体育馆',
    format: 'ROUND_ROBIN',
    version: 1,
    permissions: { canManageEvent: true },
    ...event,
  };
  const session = {
    user: { id: id(1) },
    organizations: [
      { id: orgId, name: '合成机构', role },
      { id: other, name: '另一机构', role: 'ORG_OWNER' },
    ],
    teamContexts: [],
  };
  const answers = {
    '/v1/auth/session': () => reply(session),
    [base]: () => reply(raw),
    [base + '/registration']: () =>
      reply({ event: raw, counts: { APPROVED: 12, SUBMITTED: 0 }, freeze }),
    [base + '/matches?limit=100']: () => reply([match]),
    [base + '/standings']: () => reply({ event: raw, publication }),
    [base + '/player-statistics']: () => reply({ event: raw, summary: null }),
    [base + '/lifecycle']: () => reply({ event: raw, completion: null, capabilities: {} }),
    ...routes,
  };
  const client = {
    hasSession: () => true,
    async request(url, method = 'GET') {
      paths.push([method, url]);
      if (!Object.hasOwn(answers, url)) throw { status: 403 };
      return answers[url]();
    },
  };
  h.requireLocal('utils/api.js').getClient = () => client;
  return {
    ...h,
    paths,
    answers,
    session,
    async enter(options = { orgId, eventId }) {
      h.page.onLoad(options);
      h.page.onShow();
      await h.flush();
    },
    urls: () => h.wx.calls.filter((c) => c.type === 'navigateTo').map((c) => c.url),
    html: (width = 390) =>
      buildPreview({ root, route: page, data: h.page.data, width, height: 844 })
        .phone.split('<body>')[1]
        .replace(/<[^>]*>/g, ' '),
  };
}

test('preparation and match day render scoped data in three widths and retain all original work areas', async () => {
  for (const status of ['REGISTRATION_CLOSED', 'RUNNING']) {
    const d = device({ event: { status } });
    await d.enter();
    const live = status === 'RUNNING';
    const desk = d.page.data.desk;
    assert.equal(desk.steps.find((step) => step.current).label, live ? '比赛' : '排赛');
    for (const width of [320, 390, 430]) {
      const html = d.html(width);
      for (const text of [
        '赛事工作台',
        '合成镇街联赛',
        '切换赛事',
        '球队报名',
        '赛程管理',
        '现场记分',
        '积分排名',
        '赛事直播',
        '比赛媒体',
        '成员权限',
        '赛事设置',
        '公开观赛',
        '配置成员',
        live ? '进入比赛日' : '进入排赛',
      ])
        assert.ok(html.includes(text), text);
      assert.doesNotMatch(html, /AI|邀请成员|\{\{/);
      if (live) assert.match(html, /12 支球队已通过报名/);
    }
    d.page.primaryAction();
    if (live) {
      assert.equal(d.page.data.tab, 'schedule');
      d.page.back();
      assert.equal(d.page.data.tab, 'manage');
    } else assert.equal(d.urls().at(-1), '/pages/schedule/index' + query);
    d.page.toggleManagementTools();
    assert.match(d.html(), /机构交易管理（全机构）/);
    assert.match(d.html(), /仅预填本届来源/);
    assert.match(d.html(), /办赛进度/);
    d.page.openFeature(tap({ page: 'trade-manage' }));
    assert.equal(d.urls().at(-1), '/pages/trade-manage/index' + query);
    assert.ok(
      d.paths.every(
        ([method, url]) => method === 'GET' && (url === '/v1/auth/session' || url.startsWith(base)),
      ),
    );
  }
});

test('draft, not frozen, published, completed and cancelled use actual transitions', async () => {
  for (const [status, expected] of [
    ['DRAFT', 'setup'],
    ['REGISTRATION_OPEN', 'review'],
    ['REGISTRATION_CLOSED', 'review'],
    ['SCHEDULED', 'schedule'],
    ['COMPLETED', 'ranking'],
    ['ARCHIVED', 'ranking'],
    ['CANCELLED', 'schedule'],
  ]) {
    const d = device({ event: { status }, freeze: null });
    await d.enter();
    assert.equal(d.page.data.desk.task.action, expected);
    if (status === 'CANCELLED') assert.equal(d.page.data.desk.steps.length, 0);
    if (status === 'REGISTRATION_CLOSED') assert.equal(d.page.data.desk.steps[1].current, true);
  }
});

test('public links require active publication and all tools use current scope, ignoring forged IDs', async () => {
  const d = device({
    event: { format: 'SINGLE_ELIMINATION' },
    routes: { [base + '/knockout']: () => reply({ eventId, bracket: null }) },
  });
  await d.enter();
  d.page.openPublic();
  d.page.openFeature(tap({ page: 'staff-configuration', eventId: other }));
  d.page.openReview();
  d.page.openSetup();
  d.page.openTasks();
  d.page.tab(tap({ tab: 'schedule', guide: 'media' }));
  assert.match(d.html(), /按单场授权查看比赛媒体/);
  d.page.tab(tap({ tab: 'schedule', guide: 'live' }));
  assert.match(d.html(), /按单场授权进入直播工作台/);
  d.page.openMatch(tap({ id: other }));
  d.page.openMatch(tap({ id: matchId }));
  assert.deepEqual(d.urls(), [
    '/pages/event/index?event=' + publicId,
    '/pages/staff-configuration/index' + query + '&scope=event',
    '/pages/entry-review/index' + query,
    '/pages/event-setup/index' + query,
    '/pages/scoring-tasks/index' + query,
    '/pages/org-match/index?orgId=' + orgId + '&matchId=' + matchId,
  ]);
  d.answers[base + '/standings'] = () =>
    reply({ publication: { ...publication, status: 'REVOKED' } });
  await d.page.load();
  d.page.backToDesk();
  d.page.openPublic();
  assert.equal(d.urls().length, 6);
  assert.doesNotMatch(d.html(), /公开观赛/);
});

test('staff authority is per event: staff read access alone never grants administration or review', async () => {
  for (const staffRole of ['EVENT_MANAGER', 'REVIEWER', 'SCORER', null]) {
    const manager = staffRole === 'EVENT_MANAGER';
    const reviewer = manager || staffRole === 'REVIEWER';
    const d = device({
      role: 'EVENT_MANAGER',
      event: { staffRole, permissions: { canManageEvent: manager } },
    });
    await d.enter({ orgId, eventId, role: 'ORG_OWNER', canManageEvent: 'true' });
    assert.equal(d.page.data.desk.manager, manager);
    assert.equal(d.page.data.desk.reviewer, reviewer);
    assert.doesNotMatch(d.html(), /成员权限|配置成员/);
    d.page.toggleManagementTools();
    assert.doesNotMatch(d.html(), /机构交易管理|赛事工作人员/);
    d.page.openFeature(tap({ page: 'staff-configuration' }));
    d.page.openFeature(tap({ page: 'trade-manage' }));
    d.page.openFeature(tap({ page: 'youth-review' }));
    d.page.openSetup();
    d.page.openReview();
    d.page.openSchedule();
    assert.equal(d.urls().length, manager ? 4 : reviewer ? 2 : 0);
  }
});

test('mismatched event and organization data are never rendered or actionable', async () => {
  for (const event of [{ id: other }, { orgId: other }, { organizationId: other }]) {
    const d = device({ event });
    await d.enter();
    assert.equal(d.page.data.event, null);
    assert.equal(d.page.data.desk, null);
    assert.equal(d.paths.length, 2);
    d.page.openSetup();
    assert.deepEqual(d.urls(), []);
  }
  const d = device({
    routes: {
      [base + '/registration']: () => reply({ event: { id: other }, counts: { APPROVED: 99 } }),
      [base + '/standings']: () => reply({ eventId: other, publication }),
      [base + '/matches?limit=100']: () => reply([{ ...match, eventId: other }]),
      [base + '/player-statistics']: () => reply({ orgId: other, summary: null }),
    },
  });
  await d.enter();
  assert.equal(d.page.data.manage.review, false);
  assert.equal(d.page.data.matches.length, 0);
  assert.equal(d.page.data.stats, null);
  assert.equal(d.page.data.publicEventId, '');
  d.page.openMatch(tap({ id: matchId }));
  d.page.openPublic();
  assert.deepEqual(d.urls(), []);
});

test('switch, hidden page, failed refresh and late completion clear previous event data', async () => {
  const d = device();
  await d.enter();
  d.page.switchEvents();
  assert.equal(d.wx.calls.at(-1).url, '/pages/my-events/index');
  assert.equal(d.page.data.event, null);
  d.page.onShow();
  await d.flush();
  assert.ok(d.page.data.desk);
  let finish;
  d.answers[base + '/matches?limit=100'] = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  d.page.onShow();
  assert.equal(d.page.data.desk, null);
  assert.equal(d.page.data.publicEventId, '');
  await d.flush();
  d.page.onHide();
  finish(reply([match], 'second'));
  await d.flush();
  assert.equal(d.page.data.matches.length, 0);
  assert.ok(!d.paths.some(([, url]) => url.includes('cursor=')));
  d.answers[base] = () => {
    throw { status: 403 };
  };
  d.page.onShow();
  await d.flush();
  assert.equal(d.page.data.unavailable, true);
  assert.equal(d.page.data.event, null);
  d.page.openFeature(tap({ page: 'staff-configuration' }));
  assert.deepEqual(d.urls(), []);
});

test('scoring deep links fail closed on incomplete or malformed scope', async () => {
  for (const malformed of [
    { orgId },
    { eventId },
    { orgId, eventId: 'bad' },
    { orgId: '', eventId: '' },
  ]) {
    const d = device({ page: scoring });
    await d.enter(malformed);
    assert.match(d.page.data.error, /入口无效/);
    assert.deepEqual(d.paths, []);
  }
});

const scoringUrl = '/v1/orgs/' + orgId + '/scoring-matches?eventId=' + eventId + '&limit=100';
test('scoring tasks request only this event, preserve scope at login and validate tapped match', async () => {
  const d = device({ page: scoring, routes: { [scoringUrl]: () => reply([task]) } });
  await d.enter();
  assert.deepEqual(d.paths, [
    ['GET', '/v1/auth/session'],
    ['GET', scoringUrl],
  ]);
  assert.match(d.html(), /本届比赛/);
  d.page.open(tap({ org: orgId, match: other }));
  d.page.open(tap({ org: other, match: matchId }));
  d.page.openFirstTask();
  assert.deepEqual(d.urls(), ['/pages/org-match/index?orgId=' + orgId + '&matchId=' + matchId]);
  d.page.login();
  assert.equal(
    new URL(d.urls().at(-1), 'https://example.test').searchParams.get('returnTo'),
    '/pages/scoring-tasks/index' + query,
  );
});

test('scoring tasks clear even first-page results if later pages are foreign or forbidden', async () => {
  for (const read of [
    () => reply([{ ...task, eventId: other }]),
    () => {
      throw { status: 403 };
    },
  ]) {
    const d = device({
      page: scoring,
      routes: { [scoringUrl]: () => reply([task], 'next'), [scoringUrl + '&cursor=next']: read },
    });
    await d.enter();
    assert.equal(d.page.data.sections.length, 0);
    assert.equal(d.page.data.orgErrors.length, 1);
    d.page.openCurrent();
    assert.deepEqual(d.urls(), []);
  }
});

test('a scoped read selects the requested organization before applying list caps and ignores hidden results', async () => {
  let finish;
  const d = device({
    page: scoring,
    routes: {
      [scoringUrl]: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    },
  });
  for (let n = 20; n < 32; n++)
    d.session.organizations.unshift({ id: id(n), name: '其他机构', role: 'ORG_ADMIN' });
  await d.enter();
  assert.equal(d.paths.at(-1)[1], scoringUrl);
  d.page.onHide();
  finish(reply([task], 'next'));
  await d.flush();
  assert.equal(d.page.data.sections.length, 0);
  assert.equal(d.paths.length, 2);
});

test('an identity with no matching organization cannot read event data or use the scoped task list', async () => {
  for (const page of [route, scoring]) {
    const d = device({ page });
    d.session.organizations.shift();
    await d.enter();
    assert.deepEqual(d.paths, [['GET', '/v1/auth/session']]);
    assert.match(d.page.data.error, /无权查看/);
  }
});
