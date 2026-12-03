const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPage } = require('./helpers/native-page.cjs');
const root = path.resolve(__dirname, '..');

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const eventResult = (id) => ({
  items: [{ event: { name: id, status: 'RUNNING' }, entry: { id, status: 'APPROVED' } }],
});

function device() {
  const h = loadPage({ root, route: 'pages/teams/index' });
  const ui = h.requireLocal('utils/ui.js');
  const api = h.requireLocal('utils/api.js');
  const registration = h.requireLocal('utils/registration.js');
  const listeners = new Set();
  let revision = 0;
  const session = {
    user: { id: 'viewer' },
    organizations: [
      { id: 'org-a', name: '甲机构' },
      { id: 'org-b', name: '乙机构' },
    ],
    teamContexts: [
      { orgId: 'org-a', teamId: 'team-a' },
      { orgId: 'org-b', teamId: 'team-b' },
    ],
  };
  api.getClient = () => ({
    sessionRevision: () => revision,
    onSessionChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  // Only transport is isolated. ui.begin/guard/held/close and the session-change
  // subscription are the real implementations used by the page.
  ui.session = async () => session;
  const events = [],
    pages = [],
    eventReads = [];
  const teamFor = (org) => ({
    id: org === 'org-a' ? 'team-a' : 'team-b',
    orgId: org,
    name: '当前球队',
  });
  registration.createRepository = (org) => ({
    teams: (cursor) => {
      if (!cursor)
        return Promise.resolve({ items: [teamFor(org)], nextCursor: 'next', canCreateTeam: false });
      const pending = deferred();
      pages.push(pending);
      return pending.promise;
    },
    events: (teamId) => {
      const pending = { ...deferred(), org, teamId };
      events.push(pending);
      return pending.promise;
    },
  });
  const loadEvents = h.page.loadTeamEvents.bind(h.page);
  h.page.loadTeamEvents = (...args) => {
    const pending = loadEvents(...args);
    eventReads.push(pending);
    return pending;
  };
  h.page.onLoad();
  return {
    ...h,
    ui,
    events,
    pages,
    eventReads,
    changeIdentity() {
      revision++;
      session.user = { id: 'different-viewer' };
      for (const listener of [...listeners]) listener();
    },
    finishPage() {
      pages[0].resolve({
        items: [{ id: 'team-page-2', orgId: 'org-a', name: '第二页球队' }],
        nextCursor: null,
      });
    },
  };
}
async function started(predicate) {
  for (let n = 0; n < 20 && !predicate(); n++) await Promise.resolve();
  assert.ok(predicate(), 'the deferred request must have started');
}
function finishEvent(request, outcome, id = 'current-entry') {
  if (outcome === 'success') request.resolve(eventResult(id));
  else request.reject(new Error('当前报名读取失败'));
}

for (const paging of ['pending', 'success', 'failure']) {
  for (const outcome of ['success', 'failure']) {
    test(`registration ${outcome} settles independently while team pagination is ${paging}`, async () => {
      const h = device();
      await h.page.load();
      assert.equal(h.events.length, 1);
      assert.equal(h.page.data.teamEventsLoading, true);
      const more = h.page.more();
      await started(() => h.pages.length === 1);
      if (paging === 'success') {
        h.finishPage();
        await more;
      }
      if (paging === 'failure') {
        h.pages[0].reject(new Error('球队分页读取失败'));
        await more;
      }
      finishEvent(h.events[0], outcome);
      await h.eventReads[0];
      assert.equal(h.page.data.teamEventsLoading, false);
      assert.deepEqual(
        Array.from(h.page.data.teamEntries, (entry) => entry.id),
        outcome === 'success' ? ['current-entry'] : [],
      );
      assert.equal(h.page.data.teamEventsError, outcome === 'success' ? '' : '当前报名读取失败');
      if (paging === 'failure') assert.equal(h.page.data.error, '球队分页读取失败');
      if (paging === 'pending') {
        assert.equal(h.page.data.loading, true);
        h.finishPage();
        await more;
      }
      assert.equal(h.page.data.loading, false);
      assert.equal(h.page.data.teams.length, paging === 'failure' ? 1 : 2);
    });
  }
}

for (const change of ['refresh-same-team', 'institution', 'identity', 'unload', 'permission']) {
  for (const outcome of ['success', 'failure']) {
    test(`old registration ${outcome} cannot revive after ${change}`, async () => {
      const h = device();
      await h.page.load();
      if (change === 'refresh-same-team') await h.page.load();
      if (change === 'institution') {
        h.page.selectOrg({ detail: { value: 1 } });
        await started(() => h.events.length === 2);
      }
      if (change === 'identity') h.changeIdentity();
      if (change === 'unload') h.page.onUnload();
      if (change === 'permission')
        await h.page.loadTeamEvents(
          { ...h.page.data.primaryTeam, canRegister: false },
          h.ui.begin(h.page),
        );
      const before = JSON.stringify({
        entries: h.page.data.teamEntries,
        loading: h.page.data.teamEventsLoading,
        error: h.page.data.teamEventsError,
        loginRequired: h.page.data.loginRequired,
      });
      finishEvent(h.events[0], outcome, 'stale-entry');
      await h.eventReads[0];
      assert.equal(
        JSON.stringify({
          entries: h.page.data.teamEntries,
          loading: h.page.data.teamEventsLoading,
          error: h.page.data.teamEventsError,
          loginRequired: h.page.data.loginRequired,
        }),
        before,
      );
      if (change === 'refresh-same-team' || change === 'institution') {
        assert.equal(
          h.page.data.teamEventsLoading,
          true,
          'old completion must not settle the replacement read',
        );
        h.events[1].resolve(eventResult('fresh-entry'));
        await h.eventReads[1];
        assert.equal(h.page.data.teamEventsLoading, false);
        assert.deepEqual(
          Array.from(h.page.data.teamEntries, (entry) => entry.id),
          ['fresh-entry'],
        );
      }
      if (change === 'permission') assert.match(h.page.data.teamEventsError, /没有球队报名授权/);
    });
  }
}
