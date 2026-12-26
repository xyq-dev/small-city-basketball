const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const root = path.resolve(__dirname, '..');
const api = require('../utils/api.js');
const [actor, org, a, b, another] = [1, 2, 3, 4, 5].map(
  (i) => '00000000-0000-4000-8000-00000000000' + i,
);
const tick = () => new Promise((resolve) => setImmediate(resolve));
function device(route = 'event-setup', storage = new Map()) {
  const requests = [];
  const listeners = new Set();
  const state = { viewer: actor, rev: 1, org, versionId: b };
  const client = {
    viewerId: () => state.viewer,
    hasSession: () => true,
    sessionRevision: () => state.rev,
    onSessionChange(f) {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    async request(url, method = 'GET', body) {
      requests.push({ url, method, body });
      if (url === '/v1/auth/session')
        return {
          data: {
            user: { id: state.viewer },
            organizations: [{ id: state.org, name: '机构', role: 'ORG_ADMIN' }],
            teamContexts: [],
          },
        };
      if (url.endsWith('/event-templates')) {
        if (state.error) throw { status: 503, message: '无法加载模板' };
        return {
          data: {
            presets: [],
            templates: [
              {
                id: a,
                versionId: state.versionId,
                version: 2,
                name: '上届',
                status: 'ACTIVE',
                configuration: {
                  format: 'ROUND_ROBIN',
                  expectedTeams: 8,
                  registration: { minPlayers: 5, maxPlayers: 15 },
                  scoring: {},
                  scheduling: {
                    dailyStart: '09:00',
                    dailyEnd: '20:00',
                    slotDurationMinutes: 40,
                    minRestMinutes: 30,
                  },
                },
              },
            ],
            capabilities: { canManageTemplates: true, canInstantiate: true },
          },
        };
      }
      if (url.includes('staff-configuration?'))
        return {
          data: {
            orgId: org,
            eventId: url.split('=')[1],
            members: [{ id: actor }],
            staff: [],
            capabilities: { canManageStaff: true },
          },
        };
      if (url.includes('/events/')) return { data: { id: url.split('/').pop(), name: '本届' } };
      if (method === 'POST') return { data: {} };
      throw new Error('Unexpected route ' + url);
    },
  };
  const wx = createWx({ storage, modalAnswers: [true] });
  const h = loadPage({
    root,
    route: 'pages/' + route + '/index',
    wx,
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  function change(viewer) {
    state.viewer = viewer;
    state.rev++;
    for (const notify of [...listeners]) notify();
  }
  return { ...h, state, change, client, requests };
}
test('MULTIEVENT01 device drafts belong to a single current viewer and reject stale edits and deletion', () => {
  const h = device(),
    drafts = h.requireLocal('pages/my-events/drafts.js');
  const first = drafts.save(actor, { name: '渔网杯', venueName: 'A' });
  const next = drafts.save(actor, { ...first, name: '修订' });
  assert.equal(next.version, 2);
  assert.throws(() => drafts.save(actor, first));
  assert.throws(() => drafts.remove(actor, first.id, first.version));
  h.change(another);
  assert.throws(() => drafts.list(actor));
  assert.equal(drafts.get(another, first.id), null);
  assert.throws(() => drafts.save(another, next));
  h.change(actor);
  assert.equal(drafts.get(actor, next.id).name, '修订');
  drafts.remove(actor, next.id, next.version);
  assert.equal(drafts.list(actor).length, 0);
  assert.equal(h.requests.length, 0);
});
const handoff = (h) => {
  const bridge = h.requireLocal('utils/event-prefill.js');
  bridge.open({
    orgId: org,
    name: '个人草稿',
    venueName: '小镇',
    templateId: a,
    templateVersionId: b,
  });
  const url = h.wx.calls.find((c) => c.type === 'navigateTo').url;
  assert.doesNotMatch(decodeURIComponent(url), /个人草稿|小镇/);
  return { bridge, token: url.split('prefill=')[1] };
};
test('MULTIEVENT01 single-use prefills match actor, organization and template version', async () => {
  const h = device(),
    { bridge, token } = handoff(h);
  assert.throws(() => bridge.take(token, another));
  h.page.onLoad({ orgId: org, prefill: token });
  assert.throws(() => bridge.take(token, org));
  assert.equal(h.page.data.prefillBlocked, true);
  await tick();
  assert.equal(h.page.data.prefillBlocked, false);
  assert.equal(h.page.data.draft.name, '个人草稿');
  assert.equal(h.page.data.draft.venueName, '小镇');
  assert.equal(h.page._selectedTemplate.versionId, b);
  h.change(another);
  assert.equal(h.page.data.draft, null);
  assert.equal(h.page.data.creating, false);
  const second = device(),
    pending = handoff(second);
  second.change(another);
  assert.throws(() => pending.bridge.take(pending.token, org));
});
test('MULTIEVENT01 missing template, changed role or read failure cannot fall back to ordinary creation', async () => {
  for (const patch of [{ versionId: another }, { org: another }, { error: true }]) {
    const h = device(),
      { token } = handoff(h);
    Object.assign(h.state, patch);
    h.page.onLoad({ orgId: org, prefill: token });
    await tick();
    assert.ok(h.page.data.templateError);
    assert.equal(h.page.data.prefillBlocked, true);
    await h.page.create();
    assert.ok(h.requests.every((r) => r.method === 'GET'));
    assert.ok(!h.wx.calls.some((c) => c.type === 'showModal'));
  }
});
test('MULTIEVENT01 B cannot resume an unresolved template operation for A', async () => {
  const h = device();
  h.page.orgId = org;
  h.page.eventId = b;
  const templates = h.requireLocal('utils/event-templates.js');
  templates.save(actor, org, {
    type: 'CREATE_FROM_EVENT',
    eventId: a,
    expectedEventVersion: 2,
    name: '来自 A',
    expectedTeams: 8,
    scheduling: {},
    clientRequestId: another,
  });
  await h.page.resumeTemplate();
  assert.match(h.page.data.error, /其他赛事/);
  assert.equal(h.requests.length, 0);
  assert.equal(templates.read(actor, org).eventId, a);
});
test('MULTIEVENT01 revoked organization discards even previously read pages', async () => {
  const h = device();
  let n = 0;
  const result = await h.requireLocal('utils/events.js').load(
    {
      request: async () => {
        if (++n > 1) throw { status: 404 };
        return {
          data: [{ id: a, name: '撤权前', status: 'RUNNING' }],
          meta: { nextCursor: 'more' },
        };
      },
    },
    { organizations: [{ id: org, name: '机构', role: 'ORG_OWNER' }] },
    2,
  );
  assert.equal(result.total, 0);
  assert.equal(result.failures.length, 1);
});
test('MULTIEVENT01 staff panel locks both identifiers and never replays a pending command for another event', async () => {
  const storage = new Map(),
    key = 'scb-staff-command-v1:' + actor + ':' + org;
  const cmd = { actor, org, command: { eventId: a, type: 'STAFF', clientRequestId: another } };
  storage.set(key + ':' + a, cmd);
  const h = device('staff-configuration', storage);
  h.page.onLoad({ scope: 'event', orgId: org, eventId: b });
  await h.page.load();
  assert.equal(h.page.data.eventLabel, '本届');
  assert.equal(h.page.data.pending, false);
  assert.equal(h.page.data.members.length, 0);
  h.page.type({ currentTarget: { dataset: { type: 'MEMBER' } } });
  h.page.input({ currentTarget: { dataset: { field: 'eventId' } }, detail: { value: a } });
  assert.equal(h.page.data.eventId, b);
  assert.equal(h.page.data.type, 'STAFF');
  storage.set(key + ':' + b, cmd);
  await h.page.load();
  await h.page.retry();
  assert.match(h.page.data.error, /当前赛事不符/);
  assert.equal(h.page.data.workspace, null);
  assert.ok(h.requests.every((r) => r.method === 'GET'));
  const invalid = device('staff-configuration');
  invalid.page.onLoad({ scope: 'event', orgId: another, eventId: b });
  await invalid.page.load();
  assert.equal(invalid.requests.length, 1);
  assert.equal(invalid.page.data.workspace, null);
});
test('MULTIEVENT01 obsolete staff response cannot repopulate after a failed reload', async () => {
  const h = device('staff-configuration');
  let release;
  const normal = h.client.request;
  h.client.request = (url) =>
    url.includes('staff-configuration?')
      ? new Promise((resolve) => {
          release = resolve;
        })
      : normal(url);
  h.page.onLoad({ scope: 'event', orgId: org, eventId: a });
  const first = h.page.load();
  await tick();
  h.client.request = async () => {
    throw { status: 503, message: '不可用' };
  };
  await h.page.load();
  release({ data: { orgId: org, eventId: a, staff: [{ id: a }], members: [] } });
  await first;
  assert.equal(h.page.data.workspace, null);
  assert.equal(h.page.data.staff.length, 0);
});
test('MULTIEVENT01 changing a typed event clears the previous staff target and disables submission until reloaded', async () => {
  const h = device('staff-configuration');
  h.page.onLoad({ orgId: org, eventId: a });
  await h.page.load();
  h.page.type({ currentTarget: { dataset: { type: 'STAFF' } } });
  h.page.input({ currentTarget: { dataset: { field: 'userId' } }, detail: { value: another } });
  h.page.input({ currentTarget: { dataset: { field: 'eventId' } }, detail: { value: b } });
  assert.equal(h.page.data.workspace, null);
  assert.equal(h.page.data.userId, '');
  await h.page.save();
  assert.ok(h.requests.every((r) => r.method === 'GET'));
});
test('MULTIEVENT01 a foreign organization in a list cannot inherit the selected organization', () => {
  const h = device();
  const view = h.requireLocal('utils/events.js').eventView;
  for (const key of ['orgId', 'organizationId'])
    assert.throws(
      () =>
        view(
          { id: org, role: 'ORG_OWNER' },
          { id: a, [key]: another, name: '错配', status: 'DRAFT' },
        ),
      { code: 'INVALID_RESPONSE' },
    );
});

test('MULTIEVENT01 workbench can grant, change and disable staff only in the verified event', async () => {
  for (const [version, disabled] of [
    [null, false],
    ['42.001', false],
    ['42.002', true],
  ]) {
    const h = device('staff-configuration');
    const request = h.client.request;
    h.client.request = async (...args) => {
      const result = await request(...args);
      if (args[0].includes('staff-configuration?') && version)
        result.data.staff.push({ id: another, version, role: 'SCORER' });
      return result;
    };
    h.page.onLoad({ scope: 'event', orgId: org, eventId: b });
    await h.page.load();
    assert.equal(h.page.data.workspace.members, undefined);
    h.page.input({ currentTarget: { dataset: { field: 'userId' } }, detail: { value: another } });
    h.page.role({ detail: { value: disabled ? 2 : 1 } });
    h.page.status({ detail: { value: disabled } });
    await h.page.save();
    const posts = h.requests.filter((r) => r.method === 'POST');
    assert.equal(posts.length, 1, h.page.data.error);
    assert.equal(posts[0].url, '/v1/orgs/' + org + '/staff-configuration/commands');
    assert.deepEqual(structuredClone(posts[0].body), {
      type: 'STAFF',
      clientRequestId: api.uuid(posts[0].body.clientRequestId),
      eventId: b,
      userId: another,
      role: disabled ? 'SCORER' : 'REVIEWER',
      status: disabled ? 'DISABLED' : 'ACTIVE',
      expectedVersion: version,
    });
    assert.equal(h.page.data.pending, false);
  }
});

async function uncertainCreation(name) {
  const storage = new Map();
  const h = device('event-setup', storage),
    { token } = handoff(h);
  h.wx.showModal = ({ success }) => success({ confirm: true });
  const calls = [];
  const request = h.client.request;
  h.client.request = async (url, method = 'GET', body) => {
    if (!url.includes('event-template-commands')) return request(url, method, body);
    calls.push({ url, method, body });
    if (method === 'GET') throw { status: 404 };
    if (calls.length === 2) throw { status: 503 };
    return {
      data: {
        clientRequestId: body.clientRequestId,
        operation: 'INSTANTIATE',
        template: { id: a, versionId: b, version: 2 },
        event: { id: another, status: 'DRAFT' },
      },
    };
  };
  h.page.load = async () => {};
  h.page.onLoad({ orgId: org, prefill: token });
  await tick();
  h.page.setData({ 'draft.name': name });
  await h.page.create();
  assert.equal(h.page.data.templatePending, true, h.page.data.error);
  return { h, storage, calls };
}

test('MULTIEVENT01 renamed template draft recovers the exact submitted request after timeout', async () => {
  const { h, calls } = await uncertainCreation('修改过的名称');
  h.page.setData({ 'draft.name': '又编辑了一次' });
  await h.page.loadTemplates();
  await h.page.resumeTemplate();
  assert.equal(h.page.eventId, another, h.page.data.error);
  assert.deepEqual(
    calls.map((c) => c.method),
    ['GET', 'POST', 'GET', 'POST'],
  );
  assert.equal(calls[1].body.event.name, '修改过的名称');
  assert.ok(calls[2].url.endsWith(calls[1].body.clientRequestId));
  assert.deepEqual(calls[3].body, calls[1].body);
  assert.equal(h.page.data.templatePending, false);
});

test('MULTIEVENT01 another handoff with identical name and template cannot adopt the pending request', async () => {
  const { storage } = await uncertainCreation('个人草稿');
  const h = device('event-setup', storage),
    { token } = handoff(h);
  h.page.onLoad({ orgId: org, prefill: token });
  await tick();
  await h.page.resumeTemplate();
  assert.equal(h.requests.filter((r) => r.url.includes('event-template-commands')).length, 0);
  assert.equal(h.page.data.templatePending, true);
  const pending = h.requireLocal('utils/event-templates.js');
  const original = pending.read(actor, org);
  assert.ok(original);
  assert.equal(
    h.wx.calls.filter((c) => c.type === 'navigateTo').at(-1).url,
    '/pages/event-setup/index?orgId=' + org,
  );
  // The original page resolved its own command. Returning unlocks this
  // draft without changing its inputs or sending the previous command.
  assert.ok(pending.clear(actor, org, original));
  await h.page.onShow();
  assert.equal(h.page.data.templatePending, false);
  assert.equal(h.page.data.draft.name, '个人草稿');
  assert.ok(h.requests.every((r) => r.method === 'GET'));
});
