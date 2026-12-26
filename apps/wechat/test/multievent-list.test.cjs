const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');
const api = require('../utils/api.js');

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const actor = id(1),
  another = id(2);
const owner = { id: id(3), name: '北区主办方', role: 'ORG_OWNER' };
const staff = { id: id(4), name: '南区主办方', role: 'SCORER' };
const admin = { id: id(5), name: '另一主办方', role: 'ORG_ADMIN' };
const team = { orgId: id(6), teamId: id(7), organizationName: '协作机构', teamName: '参赛队' };
const session = { user: { id: actor }, organizations: [owner, staff], teamContexts: [] };
const tap = (dataset) => ({ currentTarget: { dataset } });
const pick = (value) => ({ detail: { value } });
const input = (field, value) => ({ ...tap({ field }), ...pick(value) });

function fixture(type, opts = {}) {
  let viewer = opts.guest ? null : actor,
    revision = 1;
  const listeners = new Set(),
    calls = [];
  const client = {
    hasSession: () => !!viewer,
    viewerId: () => viewer,
    sessionRevision: () => revision,
    onSessionChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async request(url, method = 'GET') {
      calls.push({ url, method });
      assert.equal(method, 'GET');
      assert.ok(api.pathAllowed(url), url);
      if (url === '/v1/auth/session') return { data: opts.session || session };
      if (!opts.get) throw Error('Unexpected read ' + url);
      return opts.get(url);
    },
  };
  const h = loadPage({
    root,
    route: 'pages/my-events/' + type,
    wx: createWx(opts),
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  h.page.onLoad?.(opts.query || {});
  return {
    ...h,
    calls,
    change(next) {
      viewer = next;
      revision++;
      for (const fn of listeners) fn();
    },
    urls: () => h.wx.calls.filter((x) => x.type === 'navigateTo').map((x) => x.url),
    drafts: h.requireLocal('pages/my-events/drafts.js'),
  };
}
function event(n, status = 'SCHEDULED') {
  return {
    id: id(n),
    name: '新一届',
    status,
    version: 1,
    startDate: '2027-01-01',
    endDate: '2027-01-10',
    venueName: '体育馆',
    format: 'ROUND_ROBIN',
    updatedAt: '2026-11-20T10:00:00Z',
  };
}
const rows = (data, nextCursor = null) => ({ data, meta: { nextCursor } });
const listUrl = (org) => '/v1/orgs/' + org.id + '/events?limit=50';
const templateUrl = (org) => '/v1/orgs/' + org.id + '/event-templates';

test('only the authorized organization/event pair opens; tabs use event roles and refresh when returning', async () => {
  let revoked = false;
  const h = fixture('index', {
    get(url) {
      if (url === listUrl(owner))
        return rows([{ ...event(10), teamCount: 0, staffRole: 'REVIEWER' }, event(11, 'ARCHIVED')]);
      if (url === listUrl(staff))
        return rows(
          revoked
            ? []
            : [
                {
                  ...event(12),
                  staffRole: 'EVENT_MANAGER',
                  teamCount: 24,
                  permissions: { canManageEvent: true },
                  updatedAt: '2026-11-21T10:00:00Z',
                },
                {
                  ...event(13, 'RUNNING'),
                  staffRole: 'SCORER',
                  permissions: { canManageEvent: false },
                },
              ],
        );
      throw Error('unexpected request');
    },
  });
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.warning, '');
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [id(12), id(10)],
  );
  assert.deepEqual(
    p.data.rows.map((r) => r.summary),
    ['24 支球队', '0 支球队'],
  );
  assert.deepEqual(
    p.data.rows.map((r) => r.roleLabel),
    ['赛事负责人', '机构负责人'],
  );
  assert.match(p.data.rows[0].meta, /南区主办方/);
  assert.match(p.data.rows[1].meta, /北区主办方/);
  p.enter(tap({ key: owner.id + ':' + id(12) }));
  assert.deepEqual(h.urls(), []);
  p.enter(tap({ key: p.data.rows[0].key, orgId: owner.id }));
  assert.deepEqual(h.urls(), ['/pages/org-event/index?orgId=' + staff.id + '&eventId=' + id(12)]);
  p.onHide();
  revoked = true;
  await p.onShow();
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [id(10)],
  );
  revoked = false;
  await p.changeTab(tap({ tab: 'joined' }));
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [id(13)],
  );
  assert.equal(p.data.rows[0].action, '查看赛事');
  await p.changeTab(tap({ tab: 'archive' }));
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [id(11)],
  );
  p.reuse();
  assert.equal(h.urls().at(-1), '/pages/my-events/create?mode=template');
  h.change(another);
  assert.equal(p.data.ready, false);
  assert.equal(p.data.rows.length, 0);
  assert.equal(p._rows.length, 0);
});

test('registered teams open their own entry only; unregistered, withdrawn and mismatched records do not grant access', async () => {
  const s = { ...session, organizations: [], teamContexts: [team] };
  const registration = (n, status, teamId = team.teamId) => ({
    event: event(n),
    rules: null,
    capabilities: { canCreateEntry: false },
    entry: status
      ? { id: id(100 + n), eventId: id(n), teamId, teamName: team.teamName, status, version: 2 }
      : null,
  });
  let invalid = false;
  const h = fixture('index', {
    session: s,
    get(url) {
      const prefix =
        '/v1/orgs/' + team.orgId + '/teams/' + team.teamId + '/registration-events?limit=100';
      if (invalid) return rows([registration(55, 'APPROVED', id(66))]);
      if (url === prefix)
        return rows([registration(40, null), registration(41, 'WITHDRAWN')], 'more');
      if (url === prefix + '&cursor=more') return rows([registration(42, 'APPROVED')]);
      throw Error(url);
    },
  });
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.total, 0);
  assert.equal(p.data.canCreate, false);
  p.reuse();
  assert.deepEqual(h.urls(), []);
  await p.changeTab(tap({ tab: 'joined' }));
  assert.equal(p.data.warning, '');
  assert.deepEqual(
    p.data.rows.map((r) => r.id),
    [id(42)],
  );
  p.enter(tap({ key: p.data.rows[0].key }));
  assert.deepEqual(h.urls(), ['/pages/entry/index?orgId=' + team.orgId + '&entryId=' + id(142)]);
  invalid = true;
  await p.refresh();
  assert.equal(p.data.total, 0);
  assert.match(p.data.warning, /球队报名读取失败/);
});

test('pagination, local ordering and partial failures do not widen access', async () => {
  const h = fixture('index', {
    get(url) {
      if (url === listUrl(staff)) throw { status: 403 };
      if (url === listUrl(owner))
        return rows(
          Array.from({ length: 12 }, (_, n) => ({ ...event(80 + n), name: 'Z' + n })),
          'after',
        );
      if (url === listUrl(owner) + '&cursor=after')
        return rows([{ ...event(99), name: 'A', startDate: '2025-01-01' }]);
      throw Error(url);
    },
  });
  const p = h.page;
  await p.onShow();
  assert.equal(p.data.total, 13);
  assert.equal(p.data.rows.length, 12);
  assert.match(p.data.warning, /机构读取失败/);
  p.more();
  assert.equal(p.data.rows.length, 13);
  p.sortBy(pick('1'));
  assert.equal(p.data.rows[0].name, 'A');
  p.sortBy(pick('2'));
  assert.equal(p.data.rows[0].name, 'A');
  const before = h.calls.length;
  await p.changeTab(tap({ tab: 'invalid' }));
  assert.equal(h.calls.length, before);
});

test('no draft reads while signed out or awaiting a password change; late results are discarded', async () => {
  for (const options of [
    { guest: true },
    { session: { ...session, passwordChangeRequired: true } },
  ]) {
    const h = fixture('index', options);
    await h.page.onShow();
    assert.equal(h.page.data.loginRequired, true);
    assert.equal(h.wx.calls.length, 0);
  }
  let resolve;
  const h = fixture('index', {
    get() {
      return new Promise((r) => {
        resolve = r;
      });
    },
  });
  const pending = h.page.onShow();
  await h.flush();
  h.change(another);
  resolve(rows([event(88)]));
  await pending;
  assert.equal(h.page.data.rows.length, 0);
  assert.equal(h.calls.length, 2);
  assert.equal(h.wx.calls.length, 0);
});

test('personal drafts stay local, refresh on return, require delete confirmation, and are not shared through the URL', async () => {
  const storage = new Map();
  const h = fixture('create', { storage });
  const p = h.page;
  await p.onShow();
  assert.deepEqual(
    p.data.actorOptions.map((a) => a.id),
    ['', owner.id],
  );
  await p.chooseMode(tap({ mode: 'ai' }));
  assert.equal(p.data.mode, 'manual');
  p.input(input('name', ' 个人草稿名 '));
  p.input(input('venueName', '石鼓镇'));
  p.submit();
  p.submit();
  assert.equal(h.drafts.list(actor).length, 1);
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.urls(), []);
  const draft = h.drafts.list(actor)[0];
  const list = fixture('index', { storage, get: () => rows([]) });
  await list.page.onShow();
  assert.equal(list.page.data.rows[0].name, '个人草稿名');
  list.page.enter(tap({ key: draft.id }));
  assert.deepEqual(list.urls(), ['/pages/my-events/create?draftId=' + draft.id]);
  const edit = fixture('create', {
    storage,
    query: { draftId: draft.id },
    modalAnswers: [false, true],
  });
  await edit.page.onShow();
  assert.equal(edit.page.data.venueName, '石鼓镇');
  await edit.page.remove();
  assert.equal(edit.drafts.list(actor).length, 1);
  const removal = edit.page.remove();
  edit.change(another);
  await removal;
  assert.equal(edit.page.data.name, '');
  assert.equal(h.drafts.list(actor).length, 1);
  const other = fixture('create', {
    storage,
    session: { ...session, user: { id: another } },
    query: { draftId: draft.id },
  });
  other.change(another);
  await other.page.onShow();
  assert.equal(other.page.data.ready, false);
  assert.equal(other.page.data.name, '');
  const deleting = fixture('create', {
    storage,
    query: { draftId: draft.id },
    modalAnswers: [true],
  });
  await deleting.page.onShow();
  await deleting.page.remove();
  assert.equal(h.drafts.list(actor).length, 0);
});

test('draft edit conflicts fail closed; organization handoff is one-time and leaves local draft intact', async () => {
  const storage = new Map();
  const a = fixture('create', { storage });
  const draft = a.drafts.save(actor, { name: '本地资料', venueName: '体育馆' });
  const query = { draftId: draft.id };
  const h = fixture('create', { storage, query });
  await h.page.onShow();
  h.page.input(input('name', '新名字'));
  a.drafts.save(actor, { ...draft, name: '更高版本' });
  h.page.submit();
  assert.match(h.page.data.message, /草稿已变更/);
  h.page.onHide();
  await h.page.onShow();
  assert.equal(h.page.data.name, '更高版本');
  h.page.changeActor(pick('1'));
  h.page.submit();
  const url = h.urls()[0];
  assert.match(url, /^\/pages\/event-setup\/index\?orgId=/);
  assert.equal(url.includes('name='), false);
  const handoff = h.requireLocal('utils/event-prefill.js');
  const token = url.split('prefill=')[1];
  assert.throws(() => handoff.take(token, staff.id));
  const fields = handoff.take(token, owner.id);
  assert.equal(fields.name, '更高版本');
  assert.equal(fields.venueName, '体育馆');
  assert.throws(() => handoff.take(token, owner.id));
  assert.equal(a.drafts.list(actor).length, 1);
  assert.equal(
    h.calls.every((c) => c.url === '/v1/auth/session'),
    true,
  );
});

function catalog(n, version = 1, allowed = true) {
  return {
    data: {
      presets: [],
      templates: [
        {
          id: id(n),
          versionId: id(n + version),
          version,
          name: '机构规则' + n,
          status: 'ACTIVE',
          configuration: {
            format: 'ROUND_ROBIN',
            expectedTeams: 8,
            registration: {},
            scoring: {},
            scheduling: {},
          },
        },
      ],
      capabilities: { canInstantiate: allowed },
    },
  };
}
test('template list is scoped to selected organizer; late response cannot replace the template handoff', async () => {
  const s = { ...session, organizations: [owner, staff, admin] };
  let resolve;
  const h = fixture('create', {
    session: s,
    get(url) {
      if (url === templateUrl(owner))
        return new Promise((r) => {
          resolve = r;
        });
      if (url === templateUrl(admin)) return catalog(330);
      throw Error(url);
    },
  });
  const p = h.page;
  await p.onShow();
  const first = p.chooseMode(tap({ mode: 'template' }));
  await p.changeActor(pick('2'));
  resolve(catalog(220));
  await first;
  assert.deepEqual(
    p.data.templateChoices.map((t) => t.key),
    [id(330)],
  );
  p.input(input('name', '本届'));
  p.submit();
  const token = h.urls()[0].split('prefill=')[1];
  const fields = h.requireLocal('utils/event-prefill.js').take(token, admin.id);
  assert.equal(fields.templateId, id(330));
  assert.equal(fields.templateVersionId, id(331));
});
test('a changed version requires explicit reselection; a denied catalog or an unauthorized organization never opens setup', async () => {
  let version = 1,
    allowed = true;
  const h = fixture('create', {
    query: { mode: 'template' },
    get: () => catalog(540, version, allowed),
  });
  const p = h.page;
  await p.onShow();
  p.input(input('name', '测试'));
  p.onHide();
  version++;
  await p.onShow();
  assert.match(p.data.templateHint, /重新选择/);
  p.submit();
  assert.deepEqual(h.urls(), []);
  p.changeTemplate(pick('1'));
  assert.equal(p.data.templateChoices[p.data.templateIndex].versionId, id(542));
  allowed = false;
  await p.refresh();
  p.submit();
  assert.deepEqual(h.urls(), []);
  const foreign = fixture('create', { query: { orgId: staff.id, mode: 'template' } });
  await foreign.page.onShow();
  assert.equal(foreign.page.data.ready, false);
  assert.equal(foreign.calls.length, 1);
});
test('native ready views render at 320, 390 and 430; AI import is disabled and has no handler', async () => {
  for (const type of ['index', 'create']) {
    const h = fixture(type, { get: () => rows([event(11)]) });
    await h.page.onShow();
    for (const width of [320, 390, 430]) {
      const rendered = buildPreview({
        root,
        route: h.page.route,
        data: h.page.data,
        width,
        height: 844,
      });
      if (type === 'index') assert.match(rendered.phone, /进入管理/);
      else {
        const button = rendered.phone.match(/<button[^>]*aria-label="从微信赛程表创建[^>]*>/)?.[0];
        assert.ok(button && button.includes('disabled'));
        assert.doesNotMatch(button, /bindtap/);
        assert.match(rendered.phone, /保存个人草稿/);
      }
    }
  }
});
