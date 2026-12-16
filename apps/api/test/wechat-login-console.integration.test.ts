import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { Pool } from 'pg';
import { beforeAll, afterAll, beforeEach, expect, test, vi } from 'vitest';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { call, data, error, ORIGIN, testDatabaseUrl, type Api } from './support.js';
import type { MobilePolicy } from '../src/mobile-policy.js';
import type { WechatCredentialsService } from '../src/wechat-credentials/service.js';
import { loginConsoleEnabled } from '../src/wechat-credentials/managed-mobile.js';

const admin = new Pool({ connectionString: testDatabaseUrl() });
const schema = 'wxconsole_' + randomUUID().replaceAll('-', '');
const url = new URL(testDatabaseUrl());
url.searchParams.set('options', '-c search_path=' + schema);
const databaseUrl = url.toString();
const path = '/v1/platform/wechat-credentials';
const mobile = '/v1/auth/mobile';
const db = new Pool({ connectionString: databaseUrl });
const random = () => randomBytes(32).toString('hex');
const secret = random();
const accessToken = random();
const apiKey = random();
const appId = 'wx0000000000000013';
const operatorId = randomUUID();
const policy = {
  version: '2026.1',
  effectiveDate: '2020-01-01',
  operatorName: '合成测试主体',
  contact: 'test@scb.invalid',
  terms: '合成服务协议。'.repeat(16),
  privacy: '合成隐私说明。'.repeat(16),
};
const ok = () => new Response(JSON.stringify({ access_token: accessToken, expires_in: 7200 }));
const exchange = (openid: string) =>
  new Response(JSON.stringify({ openid, session_key: random() }));
const provider = vi.fn<typeof fetch>();
let operator: string, ordinary: string, api: Api, replica: Api;
type Config = Awaited<ReturnType<WechatCredentialsService['snapshot']>>;
const start = (participantRegistrationEnabled = true) =>
  createApi({
    databaseUrl,
    appOrigin: ORIGIN,
    backgroundWorkersEnabled: false,
    participantRegistrationEnabled,
    wechatCredentialsTransport: provider,
  });
async function stop(target?: Api) {
  if (target) {
    await target.app.close();
    await target.pool.end();
  }
}
async function user(id: string) {
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)', [
    id,
    id + '@scb.invalid',
    '测试账号',
    random() + random(),
  ]);
  await db.query(
    "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '1 hour')",
    [randomUUID(), id, createHash('sha256').update(token).digest('hex')],
  );
  return 'scb.sid=' + token;
}
const read = async (target = api) =>
  data<Config>(await call(target, 'get', path, { cookie: operator }));
const caps = async (target = replica) =>
  data<{
    wechatLogin: boolean;
    canRegister: boolean;
    phoneLogin: boolean;
    agreement: MobilePolicy | null;
  }>(await call(target, 'get', mobile + '/capabilities'));
const cmd = (action: string, state: Config, fields: object = {}, target = api) =>
  call(target, 'post', path + '/' + action, {
    cookie: operator,
    body: { expectedVersion: state.version, expectedRevision: state.console?.revision, ...fields },
  });
const perform = async (action: string, state: Config, fields: object = {}) =>
  data<Config>(await cmd(action, state, fields));
const switches = (s: Config, wechatLogin: boolean, canRegister = false) =>
  perform('switches', s, { wechatLogin, canRegister });
async function save(expectedVersion = 0) {
  provider.mockResolvedValueOnce(ok());
  return data<Config>(
    await call(api, 'put', path, {
      cookie: operator,
      body: { expectedVersion, appId, appSecret: secret },
    }),
  );
}
async function ready() {
  const saved = await save();
  const draft = await perform('draft', saved, { policy });
  const published = await perform('publish', draft, { approved: true });
  provider.mockResolvedValueOnce(ok());
  return perform('check', published);
}
const challenge = (p: MobilePolicy, consent = true) =>
  call(replica, 'post', mobile + '/challenges', {
    body: {
      method: 'WECHAT',
      purpose: 'LOGIN',
      consent: true,
      agreement: { consent, version: p.version, digest: p.digest },
    },
  });
const pending = async () =>
  data<{ challengeId: string; state: string }>(await challenge((await caps()).agreement!));
const verify = (ch: { challengeId: string; state: string }) =>
  call(replica, 'post', mobile + '/verify', {
    body: { challengeId: ch.challengeId, state: ch.state, code: 'synthetic_' + randomUUID() },
  });
async function login(openid: string) {
  const ch = await pending();
  provider.mockResolvedValueOnce(exchange(openid));
  return verify(ch);
}

beforeAll(async () => {
  await admin.query('CREATE SCHEMA ' + schema);
  await migrate(db);
  await db.query('UPDATE first_run_setup SET initialized_at=clock_timestamp() WHERE singleton');
  operator = await user(operatorId);
  ordinary = await user(randomUUID());
  await db.query(
    "INSERT INTO platform_operators(user_id,status,maintenance_actor_id,reason) VALUES($1,'ACTIVE',$2,'fixture')",
    [operatorId, randomUUID()],
  );
  for (const k of [
    'WECHAT_MINI_APP_ID',
    'WECHAT_MINI_LOGIN_ENABLED',
    'SCB_WECHAT_CONFIG_KEY_FILE',
    'MOBILE_AUTH_POLICY_FILE',
    'MOBILE_AUTH_WECHAT_ENABLED',
    'MOBILE_AUTH_PHONE_ENABLED',
    'MOBILE_AUTH_REGISTRATION_ENABLED',
  ])
    vi.stubEnv(k, undefined);
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', apiKey);
  vi.stubEnv('SCB_WECHAT_LOGIN_CONSOLE_ENABLED', 'true');
  api = await start();
  replica = await start();
}, 60000);
beforeEach(async () => {
  await db.query(
    'TRUNCATE mobile_policy_consents,auth_rate_limits,wechat_login_settings, wechat_policy_publications, wechat_app_credentials',
  );
  await db.query('INSERT INTO wechat_login_settings(singleton) VALUES(true)');
  provider.mockReset();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await stop(api);
  await stop(replica);
  await db.end();
  await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  await admin.end();
});

test('restricts all four commands before any provider call, protects versions and isolates drafts', async () => {
  const base = await read();
  expect(base.console).toMatchObject({
    revision: 0,
    draft: null,
    published: null,
    checkFresh: false,
  });
  for (const action of ['publish', 'switches', 'draft', 'check']) {
    for (const [cookie, status] of [
      [undefined, 401],
      [ordinary, 403],
    ] as const)
      error(await call(api, 'post', path + '/' + action, { cookie, body: {} }), status);
    error(
      await call(api, 'post', path + '/' + action, {
        cookie: operator,
        origin: 'https://other.invalid',
        body: {},
      }),
      403,
    );
  }
  error(await cmd('check', base, { url: 'https://other.invalid' }), 422);
  error(await cmd('check', base), 409);
  error(await cmd('switches', base, { wechatLogin: true, canRegister: false }), 409);
  error(await cmd('switches', base, { wechatLogin: false, canRegister: true }), 422);
  const incomplete = await perform('draft', base, { policy: { ...policy, terms: '' } });
  error(await cmd('publish', incomplete, { approved: true }), 422);
  error(await cmd('draft', base, { policy }), 409);
  const long = { ...policy, terms: '协议'.repeat(30000), privacy: '隐私'.repeat(30000) };
  const draft = await perform('draft', incomplete, { policy: long });
  expect((await caps()).agreement).toBeNull();
  error(await cmd('publish', draft, { approved: false }), 422);
  const published = await perform('publish', draft, { approved: true });
  expect(published.console?.draft).toBeNull();
  const mobileView = await caps();
  expect(mobileView).toMatchObject({
    wechatLogin: false,
    phoneLogin: false,
    canRegister: false,
    agreement: { version: policy.version, digest: expect.stringMatching(/^[0-9a-f]{64}$/) },
  });
  expect(mobileView.agreement?.terms.length).toBe(60000);
  const duplicate = await perform('draft', published, { policy });
  error(await cmd('publish', duplicate, { approved: true }), 409);
  expect((await caps()).agreement?.digest).toBe(mobileView.agreement?.digest);
  expect(provider).not.toHaveBeenCalled();
});

test('checks only the stored credential, masks failures and invalidates results after rotation', async () => {
  let s = await ready();
  expect(s.console?.checkFresh).toBe(true);
  expect(provider.mock.calls[1]?.[0]).toBe('https://api.weixin.qq.com/cgi-bin/stable_token');
  expect(provider.mock.calls[1]?.[1]).toMatchObject({ redirect: 'error', method: 'POST' });
  expect(JSON.parse(String(provider.mock.calls[1]?.[1]?.body))).toMatchObject({
    appid: appId,
    secret,
    force_refresh: false,
  });
  await db.query("UPDATE wechat_login_settings SET checked_at=now()-interval '31 minutes'");
  const on = { wechatLogin: true, canRegister: true };
  error(await cmd('switches', s, on), 409);
  provider.mockResolvedValueOnce(new Response(JSON.stringify({ errcode: 40125, errmsg: secret })));
  s = await perform('check', s);
  expect(s.console?.checkStatus).toBe('REJECTED');
  provider.mockRejectedValueOnce(new Error(secret));
  s = await perform('check', s);
  expect(s.console?.checkStatus).toBe('UNAVAILABLE');
  error(await cmd('switches', s, on), 409);
  provider.mockResolvedValueOnce(ok());
  s = await perform('check', s);
  const rotated = await save(1);
  expect(rotated.console).toMatchObject({ checkFresh: false, checkedAt: null, checkStatus: null });
  error(await cmd('switches', s, on), 409);
  error(await cmd('switches', rotated, on), 409);
  const audit = JSON.stringify(
    (await db.query("SELECT * FROM audit_logs WHERE action LIKE 'WECHAT_LOGIN_%'")).rows,
  );
  for (const text of [audit, JSON.stringify(s)])
    for (const privateValue of [secret, accessToken, apiKey])
      expect(text).not.toContain(privateValue);
  expect(audit).not.toContain(policy.privacy);
});

test('a second API instance applies policy, login and ordinary account switches immediately', async () => {
  let s = await ready();
  const before = (await caps()).agreement!;
  const old = () => call(replica, 'get', '/v1/auth/capabilities');
  expect(data(await old())).toMatchObject({ canRegisterParticipant: true });
  error(await challenge(before), 503);
  s = await switches(s, true);
  expect(await caps()).toMatchObject({ wechatLogin: true, canRegister: false, phoneLogin: false });
  expect(data(await old())).toMatchObject({ canRegisterParticipant: false });
  error(await call(replica, 'post', '/v1/auth/register-participant', { body: {} }), 403);
  error(await challenge(before, false), 422);
  const openid = 'member_' + randomUUID();
  error(await login(openid), 403);
  s = await switches(s, true, true);
  const result = await login(openid);
  const personal = data<{ session: { user: { id: string }; organizations: unknown[] } }>(
    result,
  ).session;
  expect(personal.organizations).toEqual([]);
  expect(personal).not.toHaveProperty('platformOperator');
  expect(
    (
      await db.query('SELECT version,digest FROM mobile_policy_consents WHERE user_id=$1', [
        personal.user.id,
      ])
    ).rows,
  ).toEqual([{ version: policy.version, digest: before.digest }]);
  const ch = await pending();
  s = await perform('draft', s, {
    policy: { ...policy, version: '2026.2', terms: policy.terms + '更新' },
  });
  expect((await caps()).agreement!.digest).toBe(before.digest);
  s = await perform('publish', s, { approved: true });
  expect((await caps()).agreement?.version).toBe('2026.2');
  error(await verify(ch), 409);
  error(await challenge(before), 409);
  s = await switches(s, true, false);
  expect(data(await login(openid))).toMatchObject({ session: { user: { id: personal.user.id } } });
  error(await login('other_' + randomUUID()), 403);
  const restarted = await start();
  try {
    expect(await caps(restarted)).toMatchObject({
      wechatLogin: true,
      canRegister: false,
      agreement: { version: '2026.2' },
    });
  } finally {
    await stop(restarted);
  }
  const pendingLogin = await pending();
  s = await switches(s, false);
  expect(data(await old())).toMatchObject({ canRegisterParticipant: false });
  expect(await caps()).toMatchObject({ wechatLogin: false, canRegister: false });
  await switches(s, true);
  error(await verify(pendingLogin), 409);
});

test('concurrent edits conflict, and turning off login during code exchange prevents any new session', async () => {
  const s = await ready();
  const opened = { wechatLogin: true, canRegister: true };
  const attempts = await Promise.all([
    cmd('switches', s, opened),
    cmd('switches', s, opened, replica),
  ]);
  expect(attempts.map((x) => x.status).sort()).toEqual([200, 409]);
  const now = await read();
  const userCount = async () => (await db.query('SELECT count(*) FROM users')).rows[0].count;
  const count = await userCount();
  const pendingLogin = await pending();
  provider.mockImplementationOnce(async () => {
    await switches(now, false);
    return exchange('racing_' + randomUUID());
  });
  error(await verify(pendingLogin), 409);
  expect(await userCount()).toBe(count);
  expect((await caps()).wechatLogin).toBe(false);
});

test('credential changes in flight invalidate check, revoked operators cannot commit, emergency off requires no connection', async () => {
  const state = await ready();
  provider.mockImplementationOnce(async () => {
    await save(1);
    return ok();
  });
  error(await cmd('check', state), 409);
  const rotated = await read();
  expect(rotated.console?.checkFresh).toBe(false);
  provider.mockImplementationOnce(async () => {
    await db.query("UPDATE platform_operators SET status='DISABLED' WHERE user_id=$1", [
      operatorId,
    ]);
    return ok();
  });
  try {
    error(await cmd('check', rotated), 403);
  } finally {
    await db.query("UPDATE platform_operators SET status='ACTIVE' WHERE user_id=$1", [operatorId]);
  }
  expect((await read()).console?.revision).toBe(rotated.console?.revision);
  provider.mockResolvedValueOnce(ok());
  const good = await perform('check', rotated);
  const active = await switches(good, true, true);
  provider.mockRejectedValueOnce(new Error('outage'));
  const failed = await perform('check', active);
  expect(failed.wechatLogin).toBe(true);
  expect(failed.console?.checkFresh).toBe(false);
  expect(await switches(failed, false)).toMatchObject({ wechatLogin: false, canRegister: false });
});

async function waitForBlockedRequest(pid: number) {
  await vi.waitFor(
    async () => {
      const result = await db.query(
        'SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1 = ANY(pg_blocking_pids(pid))',
        [pid],
      );
      expect(result.rowCount).toBeGreaterThan(0);
    },
    { timeout: 10000, interval: 30 },
  );
}

test('legacy registration holds the cutover lock through the account write transaction', async () => {
  const blocker = await db.connect();
  try {
    await blocker.query('BEGIN');
    const pid = (
      await blocker.query('SELECT pg_backend_pid() AS pid FROM first_run_setup FOR UPDATE')
    ).rows[0].pid;
    const registration = call(replica, 'post', '/v1/auth/register-participant', {
      body: {
        email: randomUUID() + '@example.test',
        displayName: '合成注册验证',
        password: 'Synthetic-' + random(),
      },
    });
    try {
      await waitForBlockedRequest(pid);
      await expect(
        db.query('SELECT singleton FROM wechat_login_settings FOR UPDATE NOWAIT'),
      ).rejects.toMatchObject({ code: '55P03' });
    } finally {
      await blocker.query('ROLLBACK');
      data(await registration, 201);
    }
  } finally {
    blocker.release(true);
  }
});

test('a console write waiting on the mobile guard leaves the actor available for reauthentication', async () => {
  const current = await read();
  const blocker = await db.connect();
  try {
    await blocker.query('BEGIN');
    const pid = (
      await blocker.query('SELECT pg_backend_pid() AS pid FROM wechat_login_settings FOR SHARE')
    ).rows[0].pid;
    const write = cmd('draft', current, { policy });
    try {
      await waitForBlockedRequest(pid);
      expect(
        (await blocker.query('SELECT id FROM users WHERE id=$1 FOR UPDATE NOWAIT', [operatorId]))
          .rowCount,
      ).toBe(1);
    } finally {
      await blocker.query('ROLLBACK');
      data(await write);
    }
  } finally {
    blocker.release(true);
  }
});

test('explicit notifications can restart after approved cutover, separately from the login switch', async () => {
  const s = await ready();
  vi.stubEnv('WECHAT_NOTIFICATIONS_ENABLED', 'true');
  vi.stubEnv('SCB_NOTIFICATION_DATA_KEY', randomBytes(32).toString('base64'));
  vi.stubEnv(
    'WECHAT_NOTIFICATION_TEMPLATES',
    JSON.stringify({
      MATCH_STARTING: { id: 'synthetic', fields: { thing1: 'event', time2: 'time' } },
    }),
  );
  const requests = provider.mock.calls.length;
  try {
    await expect(start()).rejects.toThrow('approved WeChat configuration');
    const live = await switches(s, true);
    const active = await start();
    try {
      expect(await caps(active)).toMatchObject({ wechatLogin: true, canRegister: false });
      expect((await db.query('SELECT key_id FROM notification_configuration')).rowCount).toBe(1);
      await switches(live, false);
    } finally {
      await stop(active);
    }
    const paused = await start();
    try {
      expect(await caps(paused)).toMatchObject({ wechatLogin: false, canRegister: false });
      expect(provider.mock.calls.length).toBe(requests);
    } finally {
      await stop(paused);
    }
  } finally {
    vi.stubEnv('WECHAT_NOTIFICATIONS_ENABLED', undefined);
    vi.stubEnv('SCB_NOTIFICATION_DATA_KEY', undefined);
    vi.stubEnv('WECHAT_NOTIFICATION_TEMPLATES', undefined);
  }
});

test('registration cap, offline environment and restore isolation remain authoritative', async () => {
  const restricted = await start(false);
  try {
    const s = await ready();
    expect((await read(restricted)).console?.registrationAllowed).toBe(false);
    error(await cmd('switches', s, { wechatLogin: true, canRegister: true }, restricted), 409);
    await switches(s, true, true);
    expect((await caps(restricted)).canRegister).toBe(false);
    expect(loginConsoleEnabled(true, false)).toBe(false);
    expect(() => loginConsoleEnabled(false, true)).toThrow();
    vi.stubEnv('WECHAT_MINI_LOGIN_ENABLED', 'true');
    try {
      expect(() => loginConsoleEnabled(false, false)).toThrow();
    } finally {
      vi.stubEnv('WECHAT_MINI_LOGIN_ENABLED', undefined);
    }
    vi.stubEnv('SCB_WECHAT_CONFIG_KEY', random());
    try {
      error(await call(replica, 'get', mobile + '/capabilities'), 503);
    } finally {
      vi.stubEnv('SCB_WECHAT_CONFIG_KEY', apiKey);
    }
    await db.query(
      "INSERT INTO audit_logs(id,actor_id,action,resource_type,resource_id,metadata) VALUES($1,$2,'RESTORE_QUARANTINE','restore',$3,'{}')",
      [randomUUID(), operatorId, randomUUID()],
    );
    const quarantined = await start();
    try {
      expect(await caps(quarantined)).toMatchObject({ wechatLogin: false, canRegister: false });
      error(await cmd('check', await read(), {}, quarantined), 403);
      expect((await read(quarantined)).canSave).toBe(false);
    } finally {
      await stop(quarantined);
    }
  } finally {
    await stop(restricted);
  }
});
