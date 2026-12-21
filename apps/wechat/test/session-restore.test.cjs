const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClient, API_ORIGIN } = require('../utils/api');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { capability, status } = require('./helpers/mobile-fixture.cjs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const cookie = 'scb.sid=' + 'x'.repeat(43);
const auth = '/v1/auth/session';
const verify = '/v1/auth/mobile/verify';
const session = {
  user: { id: owner, displayName: '合成用户' },
  organizations: [],
  teamContexts: [],
};
const ok = (data) => ({ statusCode: 200, data: { data, meta: { requestId: 'test' } } });
const denied = { statusCode: 401, data: { error: { code: 'UNAUTHENTICATED' } } };
const login = (client) => client.request(verify, 'POST', { code: 'one-time' }, false, 8000, true);
function runtime() {
  let answer = () => ok(session);
  const wx = createWx({
    request(o) {
      const url = o.url.slice(API_ORIGIN.length);
      if (url === verify)
        return {
          ...ok({ session }),
          cookies: [cookie + '; Path=/; Secure; Max-Age=3600; HttpOnly'],
        };
      if (url === '/v1/auth/mobile/capabilities') return ok(capability);
      if (url === '/v1/auth/mobile/status') return ok(status());
      if (url === '/v1/me/display-profile')
        return ok({ nickname: '合成昵称', avatar: null, version: 2 });
      if (url === '/v1/me/clubs') return ok({ clubs: [], applications: [] });
      return answer(o);
    },
  });
  const records = new Map();
  const remove = wx.removeStorageSync;
  wx.getAppBaseInfo = () => ({ SDKVersion: '3.5.0' });
  wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'trial' } });
  wx.setStorage = (o) => {
    assert.equal(o.encrypt, true);
    records.set(o.key, structuredClone(o.data));
    o.success();
  };
  wx.getStorage = (o) => {
    assert.equal(o.encrypt, true);
    o.success({ data: structuredClone(records.get(o.key)) });
  };
  wx.removeStorageSync = (key) => {
    records.delete(key);
    remove(key);
  };
  return {
    wx,
    records,
    client: () => createClient(wx),
    respond(fn) {
      answer = fn;
    },
    calls: () => wx.calls.filter((c) => c.type === 'request'),
  };
}

test('cold start verifies encrypted mobile session once before private data, leaves anonymous reads anonymous', async () => {
  const h = runtime();
  await login(h.client());
  assert.equal(h.records.size, 1);
  const record = [...h.records.values()][0];
  assert.deepEqual(Object.keys(record).sort(), ['expiresAt', 'owner', 'sid']);
  assert.ok(record.expiresAt <= Date.now() + 3600000);
  assert.deepEqual([...h.wx.storage.values()], [true]);
  const c = h.client();
  assert.equal(c.viewerId(), null);
  await c.requestPublic('/v1/public/regions');
  assert.equal(h.calls().at(-1).header.Cookie, undefined);
  assert.equal(h.calls().length, 2);
  let respond;
  h.respond(
    () =>
      new Promise((resolve) => {
        respond = resolve;
      }),
  );
  const reads = [c.request(auth), c.request(auth), c.request('/v1/me/clubs')];
  await new Promise(setImmediate);
  assert.equal(c.viewerId(), null);
  assert.equal(h.calls().length, 3);
  assert.equal(h.calls().at(-1).url, API_ORIGIN + auth);
  assert.equal(h.calls().at(-1).header.Cookie, cookie);
  respond(ok(session));
  await Promise.all(reads);
  assert.equal(c.viewerId(), owner);
  assert.equal(h.calls().at(-1).url, API_ORIGIN + '/v1/me/clubs');
  assert.equal(h.calls().at(-1).header.Cookie, cookie);
});

test('expiry, malformed credentials, server revocation, owner mismatch and cleared cookies cannot restore', async () => {
  for (const mode of ['expiry', 'bad', 'revoked', 'other', 'cleared', 'incomplete']) {
    const h = runtime();
    await login(h.client());
    const record = [...h.records.values()][0];
    if (mode === 'expiry') record.expiresAt = Date.now() - 1;
    if (mode === 'bad') record.sid += '; invalid';
    h.respond(() => {
      if (mode === 'other') return ok({ ...session, user: { ...session.user, id: other } });
      if (mode === 'cleared') return { ...ok(session), cookies: ['scb.sid=; Max-Age=0'] };
      if (mode === 'incomplete') return ok({ user: session.user });
      return denied;
    });
    const c = h.client();
    await assert.rejects(c.request('/v1/me/clubs'));
    assert.equal(h.calls().length, ['expiry', 'bad'].includes(mode) ? 1 : 2);
    assert.equal(c.viewerId(), null);
    assert.equal(h.client().hasSession(), false);
    assert.equal(h.records.size, 0);
  }
});

test('transient failures leave restoration retryable, a later 401 clears all saved access', async () => {
  const h = runtime();
  await login(h.client());
  const c = h.client();
  for (const error of [() => Promise.reject(Error()), () => ({ statusCode: 503 })]) {
    h.respond(error);
    await assert.rejects(c.request(auth));
    assert.equal(c.viewerId(), null);
    assert.equal(h.records.size, 1);
  }
  h.respond(() => ok(session));
  await c.request(auth);
  assert.equal(c.viewerId(), owner);
  h.respond(() => denied);
  await assert.rejects(c.request(auth));
  assert.equal(h.client().hasSession(), false);
  assert.equal(h.records.size, 0);
});

test('logout clears local state even offline and late validation never revives a cleared account', async () => {
  const h = runtime();
  const first = h.client();
  await login(first);
  h.respond(() => Promise.reject(Error()));
  await assert.rejects(first.request('/v1/auth/logout', 'POST'));
  assert.equal(h.calls().at(-1).header.Cookie, cookie);
  assert.equal(first.hasSession(), false);
  assert.equal(h.client().hasSession(), false);
  await login(first);
  const cold = h.client();
  let respond;
  h.respond(
    () =>
      new Promise((resolve) => {
        respond = resolve;
      }),
  );
  const read = cold.request(auth);
  await new Promise(setImmediate);
  cold.clearSession();
  respond(ok(session));
  await assert.rejects(read, { code: 'SESSION_CHANGED' });
  assert.equal(cold.viewerId(), null);
  assert.equal(h.client().hasSession(), false);
});

test('late storage write after logout is discarded, encryption failure never downgrades to plaintext', async () => {
  const h = runtime();
  const save = h.wx.setStorage;
  let finish;
  h.wx.setStorage = (options) => {
    finish = () => save(options);
  };
  const c = h.client();
  const writing = login(c);
  await new Promise(setImmediate);
  c.clearSession();
  finish();
  await assert.rejects(writing, { code: 'SESSION_CHANGED' });
  assert.equal(h.records.size, 0);
  assert.equal(h.client().hasSession(), false);
  h.wx.setStorage = (o) => o.fail();
  await login(c);
  assert.equal(c.viewerId(), owner);
  assert.equal(h.client().hasSession(), false);
  h.wx.getAppBaseInfo = () => ({ SDKVersion: '2.21.2' });
  h.wx.setStorage = save;
  await login(h.client());
  assert.equal(h.records.size, 0);
  assert.equal(h.wx.storage.size, 0);
});

test('account page restores an existing profile without another challenge, retrying offline validation', async () => {
  const h = runtime();
  await login(h.client());
  const client = h.client();
  const page = loadPage({
    root,
    route: 'pages/account/index',
    wx: h.wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { ...require('../utils/api'), getClient: () => client },
    },
  });
  h.respond(() => Promise.reject(Error()));
  page.page.onLoad();
  page.page.onShow();
  await page.flush();
  assert.equal(page.page.data.sessionRetry, true);
  assert.equal(page.page.data.user, null);
  h.respond(() => ok(session));
  page.page.retryMobile();
  await page.flush();
  assert.equal(page.page.data.sessionRetry, false);
  assert.equal(page.page.data.user.id, owner);
  assert.equal(page.page.data.profileNickname, '合成昵称');
  assert.equal(h.calls().filter((c) => c.method === 'POST').length, 1);
});

test('warm unbind succeeds and removes encrypted access, trial storage is isolated from release', async () => {
  const h = runtime();
  const c = h.client();
  await login(c);
  h.wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'release' } });
  assert.equal(h.client().hasSession(), false);
  h.wx.getAccountInfoSync = () => ({ miniProgram: { envVersion: 'trial' } });
  assert.equal(h.client().hasSession(), true);
  h.respond(() => ({
    ...ok(null),
    header: { 'Set-Cookie': 'scb.sid=; Path=/; Max-Age=0; HttpOnly' },
  }));
  const result = await c.request('/v1/auth/mobile/unbind', 'POST', {});
  assert.equal(result.data, null);
  assert.equal(c.hasSession(), false);
  assert.equal(h.client().hasSession(), false);
  assert.equal(h.records.size, 0);
});

test('cold launch of a profile page waits for identity without resetting the page or replaying writes', async () => {
  const h = runtime();
  await login(h.client());
  const c = h.client();
  await assert.rejects(c.request('/v1/me/display-profile', 'POST', {}), {
    code: 'SESSION_CHANGED',
  });
  const { page } = loadPage({
    root,
    route: 'pages/display-profile/index',
    wx: h.wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { ...require('../utils/api'), getClient: () => c },
    },
  });
  h.respond(() => ({ statusCode: 503 }));
  await page.onShow();
  assert.equal(page.data.loginRequired, false);
  assert.equal(page.data.loaded, false);
  h.respond(() => ok(session));
  await page.load();
  assert.equal(page.data.loaded, true);
  assert.equal(page.data.nickname, '合成昵称');
  assert.equal(h.calls().filter((o) => o.method === 'POST').length, 1);
});

test('leaving an offline account locally discards the unverified credential and does not send it', async () => {
  const h = runtime();
  await login(h.client());
  const c = h.client();
  const { page, flush } = loadPage({
    root,
    route: 'pages/account/index',
    wx: h.wx,
    modules: {
      [path.join(root, 'utils/api.js')]: { ...require('../utils/api'), getClient: () => c },
    },
  });
  h.respond(() => Promise.reject(Error()));
  page.onLoad();
  page.onShow();
  await flush();
  assert.equal(page.data.sessionRetry, true);
  const count = h.calls().length;
  await page.logout();
  assert.equal(h.calls().length, count);
  assert.equal(h.client().hasSession(), false);
  assert.equal(page.data.sessionRetry, false);
  assert.equal(h.records.size, 0);
});

test('native WeChat login followed by a fresh home runtime restores using the session GET alone', async () => {
  const h = runtime();
  h.wx.login = ({ success }) => success({ code: 'synthetic-code' });
  const open = (route) => {
    const client = h.client();
    return loadPage({
      root,
      route: 'pages/' + route + '/index',
      wx: h.wx,
      modules: {
        [path.join(root, 'utils/api.js')]: { ...require('../utils/api'), getClient: () => client },
      },
    });
  };
  h.respond((o) =>
    o.url.endsWith('/challenges')
      ? ok(require('./helpers/mobile-fixture.cjs').attempt())
      : ok(session),
  );
  const account = open('account');
  account.page.onLoad();
  account.page.onShow();
  await account.flush();
  account.page.markTerms({ detail: { value: ['yes'] } });
  await account.page.wechatLogin();
  await account.flush();
  assert.equal(account.page.data.user.id, owner);
  account.page.onUnload();
  const before = h.calls().length;
  const home = open('home');
  home.page.onLoad();
  await home.page.loadEvents();
  assert.equal(home.page.data.signedIn, true);
  assert.deepEqual(
    h
      .calls()
      .slice(before)
      .map((o) => [o.method, o.url]),
    [['GET', API_ORIGIN + auth]],
  );
});
