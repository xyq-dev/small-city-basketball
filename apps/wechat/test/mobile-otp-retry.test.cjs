const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createClient } = require('../utils/api');
const { createWx, loadPage } = require('./helpers/native-page.cjs');
const { capability, status, attempt } = require('./helpers/mobile-fixture.cjs');

const root = path.resolve(__dirname, '..');
const mobile = '/v1/auth/mobile';
const closure = '/v1/account-closure';
const actor = '11111111-1111-4111-8111-111111111111';
const cookie = 'scb.sid=' + 'a'.repeat(43);
const phone = '13800138000';
const session = {
  user: { id: actor, email: null, displayName: '合成用户' },
  organizations: [],
  teamContexts: [],
};
const request = {
  id: '22222222-2222-4222-8222-222222222222',
  status: 'PENDING',
  version: 1,
  executeAfter: '2026-12-15T00:00:00Z',
  blockers: [],
};
const ok = (data, header = {}) => ({
  statusCode: 200,
  header,
  data: { data, meta: { requestId: 'synthetic-otp-retry' } },
});
const invalid = () => ({
  statusCode: 422,
  data: { error: { code: 'MOBILE_CODE_INVALID', message: '验证码无效，请检查后重试' } },
});
const rejected = () => ({
  statusCode: 409,
  data: { error: { code: 'MOBILE_CHALLENGE_REJECTED', message: '认证请求已失效，请重新发起' } },
});
const loginResponse = () => ok({ session }, { 'Set-Cookie': cookie + '; Secure; HttpOnly' });
const event = (field, value) => ({ currentTarget: { dataset: { field } }, detail: { value } });

function setup(route, { verify, readStatus = () => status(), current = null, modalAnswers = [] }) {
  const calls = [];
  const wx = createWx({
    modalAnswers,
    request(input) {
      const pathname = new URL(input.url).pathname;
      calls.push({ pathname, ...input });
      if (pathname === mobile + '/capabilities') return ok(capability);
      if (pathname === mobile + '/status') return ok(readStatus());
      if (pathname === mobile + '/challenges') return ok(attempt());
      if (pathname === mobile + '/verify') return verify(input);
      if (pathname === '/v1/auth/session') return ok(session);
      if (pathname === closure + '/me') return ok({ enabled: true, request: current });
      if (pathname === closure + '/requests') return ok(request);
      if (pathname === closure + '/cancel') return ok({ ...request, status: 'CANCELLED' });
      throw new Error('Unexpected fixture route: ' + pathname);
    },
  });
  const h = loadPage({ root, route: 'pages/' + route + '/index', wx });
  // Actual client runs in the same VM as the page; only wx.request is replaced.
  const client = h.requireLocal('utils/api.js').getClient();
  return {
    ...h,
    client,
    callsTo: (pathname) => calls.filter((call) => call.pathname === pathname),
  };
}

async function prepareLogin(h) {
  h.page.onLoad({});
  h.page.onShow();
  await h.flush();
  h.page.markTerms({ detail: { value: ['yes'] } });
  h.page.openPhone();
  h.page.input(event('phoneNumber', phone));
  await h.page.sendSms();
  assert.equal(h.page.data.smsReady, true);
}

async function prepareClosure(h) {
  // Use the native client to establish the signed-in fixture before entering the private page.
  await h.client.request(mobile + '/verify', 'POST', {}, false, 8000, true);
  h.page.onShow();
  await h.flush();
  h.page.chooseProof({ currentTarget: { dataset: { method: 'PHONE' } } });
  h.page.consentProof({ detail: { value: ['yes'] } });
  h.page.confirmTerms({ detail: { value: ['close'] } });
  h.page.input(event('phoneNumber', phone));
  await h.page.sendSms();
  assert.equal(h.page.data.smsReady, true);
}

async function prepareSecurity(h, action) {
  await h.client.request(mobile + '/verify', 'POST', {}, false, 8000, true);
  h.page.onLoad({});
  h.page.onShow();
  await h.flush();
  h.page.showSecurity();
  h.page.startSecurityAction({ currentTarget: { dataset: { action } } });
  h.page.markSecurityConsent({ detail: { value: ['yes'] } });
  assert.equal(h.page.data.securityPhase, 'reauth');
}

test('anonymous SMS login retries incorrect codes against the same challenge and establishes a real session', async (t) => {
  const h = setup('account', {
    verify: (input) => (input.data.code === '654321' ? loginResponse() : invalid()),
  });
  t.after(() => h.unload());
  await prepareLogin(h);
  const pending = h.page.smsAttempt;
  const revision = h.client.sessionRevision();
  const acceptedDigest = h.page.data.acceptedDigest;
  for (const code of ['111111', '222222']) {
    h.page.input(event('smsCode', code));
    await h.page.verifySms();
    assert.equal(h.page.smsAttempt, pending);
    assert.equal(h.page.data.phoneOpen, true);
    assert.equal(h.page.data.phoneNumber, phone);
    assert.equal(h.page.data.termsRead, true);
    assert.equal(h.page.data.acceptedDigest, acceptedDigest);
    assert.equal(h.page.data.smsReady, true);
    assert.ok(h.page.data.smsRemaining > 0);
    assert.ok(h.page.data.smsExpiresIn > 0);
    assert.equal(h.page.data.smsCode, '');
    assert.equal(h.page.data.codeReady, false);
    assert.equal(h.page.data.busy, false);
    assert.match(h.page.data.message, /验证码无效/);
    assert.equal(h.client.viewerId(), null);
    assert.equal(h.client.hasSession(), false);
    assert.equal(h.client.sessionRevision(), revision);
  }
  h.page.input(event('smsCode', '654321'));
  await h.page.verifySms();
  assert.equal(h.callsTo(mobile + '/challenges').length, 1);
  assert.equal(h.callsTo(mobile + '/verify').length, 3);
  for (const call of h.callsTo(mobile + '/verify')) {
    assert.equal(call.data.challengeId, pending.attempt.challengeId);
    assert.equal(call.data.state, pending.attempt.state);
    assert.equal(call.data.phone, '+86' + phone);
    assert.equal(call.header.Cookie, undefined);
  }
  assert.equal(h.client.viewerId(), actor);
  assert.equal(h.client.hasSession(), true);
  assert.equal(h.page.data.user.id, actor);
  assert.equal(h.page.smsAttempt, null);
  assert.equal(h.page.data.phoneNumber, '');
  assert.equal(h.wx.storage.size, 0);
});

test('anonymous SMS login drops a rejected challenge, and an expired challenge cannot be retried', async (t) => {
  let h,
    expire = false;
  h = setup('account', {
    verify() {
      if (!expire) return rejected();
      h.page.smsAttempt.attempt.expiresAt = new Date(Date.now() - 1000).toISOString();
      return invalid();
    },
  });
  t.after(() => h.unload());
  await prepareLogin(h);
  h.page.input(event('smsCode', '111111'));
  await h.page.verifySms();
  assert.equal(h.page.smsAttempt, null);
  assert.equal(h.page.data.smsReady, false);
  assert.equal(h.page.data.smsRemaining, 0);
  h.page.input(event('smsCode', '222222'));
  await h.page.verifySms();
  assert.equal(h.callsTo(mobile + '/verify').length, 1);
  expire = true;
  await prepareLogin(h);
  h.page.input(event('smsCode', '111111'));
  await h.page.verifySms();
  assert.equal(h.page.smsAttempt, null);
  assert.equal(h.page.data.smsReady, false);
  assert.equal(h.page.data.smsRemaining, 0);
  assert.equal(h.callsTo(mobile + '/challenges').length, 2);
});

test('late SMS rejection cannot restore credentials cleared by a session reset', async (t) => {
  let finish;
  const h = setup('account', {
    verify: () => new Promise((resolve) => (finish = resolve)),
  });
  t.after(() => h.unload());
  await prepareLogin(h);
  h.page.input(event('smsCode', '111111'));
  const verification = h.page.verifySms();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(typeof finish, 'function');
  h.client.clearSession();
  finish(invalid());
  await verification;
  assert.equal(h.page.smsAttempt, null);
  assert.equal(h.page.data.smsReady, false);
  assert.equal(h.page.data.phoneNumber, '');
  assert.equal(h.page.data.termsRead, false);
});

test('concurrent anonymous SMS verifications fence stale responses without a false session reset', async () => {
  const calls = [];
  const client = createClient({ request: (input) => calls.push(input) });
  const events = [];
  client.onSessionChange((_, reason) => events.push(reason));
  const revision = client.sessionRevision();
  const first = client.request(
    mobile + '/verify',
    'POST',
    { phone: '+86' + phone },
    false,
    8000,
    true,
  );
  const old = assert.rejects(first, (e) => e.code === 'SESSION_CHANGED');
  const second = client.request(
    mobile + '/verify',
    'POST',
    { phone: '+86' + phone },
    false,
    8000,
    true,
  );
  calls[1].success(invalid());
  await assert.rejects(second, (e) => e.code === 'MOBILE_CODE_INVALID');
  calls[0].success(loginResponse());
  await old;
  assert.equal(client.viewerId(), null);
  assert.equal(client.hasSession(), false);
  assert.equal(client.sessionRevision(), revision);
  assert.deepEqual(events, []);
  const third = client.request(
    mobile + '/verify',
    'POST',
    { phone: '+86' + phone },
    false,
    8000,
    true,
  );
  calls[2].success(loginResponse());
  await third;
  assert.equal(client.viewerId(), actor);
  assert.equal(client.hasSession(), true);
  assert.deepEqual(events, ['ACTOR']);
  // If a login were started with a real existing session, its failure must still clear it.
  const fourth = client.request(
    mobile + '/verify',
    'POST',
    { phone: '+86' + phone },
    false,
    8000,
    true,
  );
  calls[3].success(invalid());
  await assert.rejects(fourth, (e) => e.code === 'MOBILE_CODE_INVALID');
  assert.equal(client.hasSession(), false);
  assert.equal(client.viewerId(), null);
  assert.ok(events.includes('LOGIN'));
});

test('phone binding retries the original SMS challenge without reusing its consumed reauth token', async (t) => {
  let bound = false;
  const h = setup('account', {
    readStatus: () => status(true, bound),
    verify({ data }) {
      if (!data.code) return loginResponse();
      if (!data.phone) return ok({ reauthToken: 'synthetic-bind-proof' });
      if (data.code !== '654321') return invalid();
      bound = true;
      return ok({ status: status(true, true) });
    },
  });
  t.after(() => h.unload());
  h.wx.login = (o) => o.success({ code: 'synthetic-wechat-code' });
  await prepareSecurity(h, 'BIND_PHONE');
  await h.page.wechatLogin();
  assert.equal(h.page.data.securityPhase, 'bind');
  h.page.markSecurityConsent({ detail: { value: ['yes'] } });
  h.page.input(event('phoneNumber', phone));
  await h.page.sendSms();
  const pending = h.page.smsAttempt;
  assert.equal(h.page.reauthToken, null);
  assert.equal(h.page.data.bindSmsSent, true);
  const revision = h.client.sessionRevision();
  h.page.input(event('smsCode', '111111'));
  await h.page.verifySms();
  assert.equal(h.page.smsAttempt, pending);
  assert.equal(h.page.data.securityPhase, 'bind');
  assert.equal(h.page.data.securityMethod, 'PHONE');
  assert.equal(h.page.data.securityConsent, true);
  assert.equal(h.page.data.bindSmsSent, true);
  assert.equal(h.page.data.smsReady, true);
  assert.ok(h.page.data.smsRemaining > 0);
  assert.equal(h.page.data.smsCode, '');
  assert.equal(h.page.data.codeReady, false);
  assert.equal(h.page.reauthToken, null);
  assert.equal(h.client.sessionRevision(), revision);
  h.page.input(event('smsCode', '654321'));
  await h.page.verifySms();
  const challenges = h.callsTo(mobile + '/challenges');
  assert.equal(challenges.length, 2);
  assert.equal(challenges[1].data.purpose, 'BIND');
  assert.equal(challenges[1].data.reauthToken, 'synthetic-bind-proof');
  const phoneVerify = h.callsTo(mobile + '/verify').filter((call) => call.data.phone);
  assert.equal(phoneVerify.length, 2);
  for (const call of phoneVerify) {
    assert.equal(call.data.challengeId, pending.attempt.challengeId);
    assert.equal(call.data.state, pending.attempt.state);
    assert.equal(call.header.Cookie, cookie);
  }
  assert.equal(h.callsTo(mobile + '/status').length, 2);
  assert.equal(h.page.data.mobileStatus.phoneBound, true);
  assert.equal(h.page.smsAttempt, null);
  assert.equal(h.page.data.securityConsent, false);
  assert.equal(h.page.data.securityPhase, '');
  assert.match(h.page.data.message, /新登录方式已绑定当前账号/);
  assert.equal(h.client.viewerId(), actor);
  assert.equal(h.client.sessionRevision(), revision);
  assert.equal(h.wx.storage.size, 0);
});

test('phone reauth preserves security consent and phase for retry, then advances to a new binding proof', async (t) => {
  const h = setup('account', {
    readStatus: () => status(false, true),
    verify({ data }) {
      if (!data.code) return loginResponse();
      return data.code === '654321' ? ok({ reauthToken: 'synthetic-reauth-proof' }) : invalid();
    },
  });
  t.after(() => h.unload());
  await prepareSecurity(h, 'BIND_WECHAT');
  h.page.input(event('phoneNumber', phone));
  await h.page.sendSms();
  const pending = h.page.smsAttempt;
  const revision = h.client.sessionRevision();
  h.page.input(event('smsCode', '111111'));
  await h.page.verifySms();
  assert.equal(h.page.smsAttempt, pending);
  assert.equal(h.page.data.securityConsent, true);
  assert.equal(h.page.data.securityPhase, 'reauth');
  assert.equal(h.page.data.securityMethod, 'PHONE');
  assert.equal(h.page.data.smsReady, true);
  assert.ok(h.page.data.smsRemaining > 0);
  assert.equal(h.page.data.smsCode, '');
  assert.equal(h.page.data.codeReady, false);
  h.page.input(event('smsCode', '654321'));
  await h.page.verifySms();
  assert.equal(h.callsTo(mobile + '/challenges').length, 1);
  assert.equal(h.page.smsAttempt, null);
  assert.equal(h.page.data.securityPhase, 'bind');
  assert.equal(h.page.data.securityMethod, 'WECHAT');
  assert.equal(h.page.data.securityConsent, false);
  assert.equal(h.page.reauthToken, 'synthetic-reauth-proof');
  assert.equal(h.client.sessionRevision(), revision);
  assert.equal(h.client.viewerId(), actor);
  assert.equal(h.wx.storage.size, 0);
});

for (const operation of ['REQUEST', 'CANCEL']) {
  test(
    'account closure ' +
      operation +
      ' retries SMS without sending a second code or premature write',
    async (t) => {
      const h = setup('account-closure', {
        verify: ({ data }) =>
          !data.phone
            ? loginResponse()
            : data.code === '654321'
              ? ok({ reauthToken: 'synthetic-proof' })
              : invalid(),
        current: operation === 'CANCEL' ? request : null,
        modalAnswers: [true, true],
      });
      t.after(() => h.unload());
      await prepareClosure(h);
      const pending = h.page.attempt;
      const revision = h.client.sessionRevision();
      const write = () =>
        operation === 'REQUEST' ? h.page.requestClosure() : h.page.cancelClosure();
      const route = closure + (operation === 'REQUEST' ? '/requests' : '/cancel');
      h.page.input(event('smsCode', '111111'));
      await write();
      assert.equal(h.page.attempt, pending);
      assert.equal(h.page.data.reauthConsent, true);
      assert.equal(h.page.data.phoneNumber, phone);
      assert.equal(h.page.data.smsReady, true);
      assert.ok(h.page.data.smsRemaining > 0);
      assert.equal(h.page.data.smsCode, '');
      assert.equal(h.page.data.codeReady, false);
      assert.equal(h.page.data.busy, false);
      assert.match(h.page.data.error, /验证码无效/);
      assert.equal(h.callsTo(route).length, 0);
      assert.equal(h.wx.storage.size, 0);
      assert.equal(h.client.sessionRevision(), revision);
      h.page.input(event('smsCode', '654321'));
      await write();
      assert.equal(h.callsTo(mobile + '/challenges').length, 1);
      const verify = h.callsTo(mobile + '/verify').slice(1);
      assert.equal(verify.length, 2);
      for (const call of verify) {
        assert.equal(call.data.challengeId, pending.value.challengeId);
        assert.equal(call.data.state, pending.value.state);
        assert.equal(call.header.Cookie, cookie);
      }
      assert.equal(h.callsTo(route).length, 1);
      assert.equal(h.callsTo(route)[0].data.reauthToken, 'synthetic-proof');
      assert.equal(h.page.attempt, null);
      assert.equal(h.page.data.reauthConsent, false);
      assert.equal(h.wx.storage.size, 0);
    },
  );
}

test('account closure hard rejection clears proof and blocks mutation', async (t) => {
  const h = setup('account-closure', {
    verify: ({ data }) => (!data.phone ? loginResponse() : rejected()),
    modalAnswers: [true],
  });
  t.after(() => h.unload());
  await prepareClosure(h);
  h.page.input(event('smsCode', '111111'));
  await h.page.requestClosure();
  assert.equal(h.page.attempt, null);
  assert.equal(h.page.data.reauthConsent, false);
  assert.equal(h.page.data.smsReady, false);
  assert.equal(h.page.data.phoneNumber, '');
  assert.equal(h.callsTo(closure + '/requests').length, 0);
});
