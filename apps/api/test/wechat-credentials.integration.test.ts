import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { runtimeWechat } from '../src/wechat-credentials/runtime.js';
import { managedCredential } from '../src/wechat-credentials/store.js';
import { call, data, error, ORIGIN, testDatabaseUrl, type Api } from './support.js';

const path = '/v1/platform/wechat-credentials';
const schema = 'wxkey_' + randomUUID().replaceAll('-', '');
const admin = new Pool({ connectionString: testDatabaseUrl() });
const appId = 'wx0000000000000101';
const secret = () => randomBytes(24).toString('hex');
const first = secret();
const key = secret() + randomBytes(8).toString('hex');
let api: Api;
let db: Pool;
let databaseUrl: string;
let operator: string;
let ordinary: string;
let temp: string;
let policyPath: string;
const operatorId = randomUUID();
const providerToken = secret();
const transport = vi.fn<typeof fetch>();
const ok = () => new Response(JSON.stringify({ access_token: providerToken, expires_in: 7200 }));
async function user(id: string) {
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)', [
    id,
    id + '@example.test',
    'synthetic operator',
    'x'.repeat(100),
  ]);
  await db.query(
    "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '1 hour')",
    [randomUUID(), id, createHash('sha256').update(token).digest('hex')],
  );
  return 'scb.sid=' + token;
}
const create = () =>
  createApi({
    databaseUrl,
    appOrigin: ORIGIN,
    backgroundWorkersEnabled: false,
    wechatCredentialsTransport: transport,
  });
const put = (version: number, appSecret: string, override = {}) =>
  call(api, 'put', path, {
    cookie: operator,
    body: { appId, appSecret, expectedVersion: version, ...override },
  });
beforeAll(async () => {
  const url = new URL(testDatabaseUrl());
  await admin.query('CREATE SCHEMA ' + schema);
  url.searchParams.set('options', '-c search_path=' + schema);
  databaseUrl = url.toString();
  db = new Pool({ connectionString: databaseUrl });
  await migrate(db);
  operator = await user(operatorId);
  ordinary = await user(randomUUID());
  await db.query(
    "INSERT INTO platform_operators(user_id,status,maintenance_actor_id,reason) VALUES($1,'ACTIVE',$2,'test admin')",
    [operatorId, randomUUID()],
  );
  temp = await mkdtemp(join(tmpdir(), 'scb-wxkey-'));
  policyPath = join(temp, 'policy.json');
  await writeFile(
    policyPath,
    JSON.stringify({
      approved: true,
      version: 'synthetic-v1',
      effectiveDate: '2020-01-01',
      operatorName: '隔离测试主体',
      contact: 'fake@scb.invalid',
      terms: '隔离验收的合成服务协议内容。'.repeat(12),
      privacy: '隔离验收的合成隐私政策内容。'.repeat(12),
    }),
  );
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', key);
  for (const name of [
    'WECHAT_MINI_APP_ID',
    'WECHAT_MINI_APP_SECRET',
    'WECHAT_MINI_APP_SECRET_FILE',
    'SCB_WECHAT_CONFIG_KEY_FILE',
    'MOBILE_AUTH_POLICY_FILE',
    'MOBILE_AUTH_WECHAT_ENABLED',
    'WECHAT_MINI_LOGIN_ENABLED',
  ])
    vi.stubEnv(name, undefined);
  api = await create();
}, 60000);
afterAll(async () => {
  vi.unstubAllEnvs();
  if (api) {
    await api.app.close();
    await api.pool.end();
  }
  await db?.end();
  await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  await admin.end();
  if (temp) await rm(temp, { recursive: true, force: true });
});

test('only active platform operators can verify and rotate, without exposing secrets or enabling login', async () => {
  error(await call(api, 'get', path), 401);
  error(await call(api, 'get', path, { cookie: ordinary }), 403);
  error(
    await call(api, 'put', path, {
      cookie: ordinary,
      body: { appId, appSecret: first, expectedVersion: 0 },
    }),
    403,
  );
  error(
    await call(api, 'put', path, {
      cookie: operator,
      origin: 'https://other.invalid',
      body: { appId, appSecret: first, expectedVersion: 0 },
    }),
    403,
  );
  error(await put(0, 'bad'), 422);
  error(await put(0, first, { url: 'https://other.invalid' }), 422);
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', undefined);
  expect(data(await call(api, 'get', path, { cookie: operator }))).toMatchObject({
    canSave: false,
  });
  error(await put(0, first), 503);
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', key);
  vi.stubEnv('WECHAT_MINI_APP_ID', 'wx0000000000000902');
  error(await put(0, first), 409);
  vi.stubEnv('WECHAT_MINI_APP_ID', undefined);
  expect(transport).not.toHaveBeenCalled();
  transport.mockResolvedValueOnce(ok());
  const saved = await put(0, first);
  expect(data(saved)).toMatchObject({
    source: 'ADMIN',
    configured: true,
    appId,
    version: 1,
    wechatLogin: false,
    canRegister: false,
    agreementReady: false,
  });
  expect(saved.headers['cache-control']).toBe('no-store');
  const [target, options] = transport.mock.calls[0]!;
  expect(target).toBe('https://api.weixin.qq.com/cgi-bin/stable_token');
  expect(options?.redirect).toBe('error');
  expect(JSON.parse(String(options?.body))).toMatchObject({
    appid: appId,
    secret: first,
    force_refresh: false,
  });
  const status = await call(api, 'get', path, { cookie: operator });
  expect(data(status)).toEqual(data(saved));
  const audit = await db.query("SELECT * FROM audit_logs WHERE action='WECHAT_CREDENTIALS_SAVED'");
  expect(audit.rows).toHaveLength(1);
  expect(audit.rows[0].metadata).toEqual({ version: 1 });
  const row = (await db.query('SELECT * FROM wechat_app_credentials')).rows[0];
  expect(row.ciphertext.toString('utf8')).not.toBe(first);
  for (const value of [first, providerToken, key])
    expect(JSON.stringify([saved.body, status.body, audit.rows])).not.toContain(value);
  error(await put(0, secret()), 409);
  error(await put(1, secret(), { appId: 'wx0000000000000902' }), 409);
  expect(transport).toHaveBeenCalledTimes(1);

  transport.mockResolvedValueOnce(new Response(JSON.stringify({ errcode: 40125, errmsg: first })));
  const rejected = await put(1, secret());
  error(rejected, 422);
  expect(rejected.text).not.toContain(first);
  transport.mockRejectedValueOnce(new Error(first));
  const network = await put(1, secret());
  error(network, 503);
  expect(network.text).not.toContain(first);
  expect((await managedCredential(db))?.appSecret).toBe(first);
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', '0'.repeat(64));
  await expect(managedCredential(db)).rejects.toMatchObject({
    code: 'WECHAT_CONFIG_KEY_UNAVAILABLE',
  });
  error(await put(1, secret()), 503);
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', key);

  vi.stubEnv('MOBILE_AUTH_POLICY_FILE', policyPath);
  vi.stubEnv('MOBILE_AUTH_WECHAT_ENABLED', 'true');
  const runtime = await runtimeWechat(db, { wechatCredentialsTransport: transport });
  expect(runtime.mobileAuth.wechatConfiguration?.appSecret).toBe(first);
  expect(runtime.wechat.configuration.enabled).toBe(false);
  expect(runtime.mobileAuth.registrationEnabled).toBe(false);
  const second = secret();
  transport.mockResolvedValueOnce(ok());
  expect(data(await put(1, second))).toMatchObject({ version: 2 });
  expect(await runtime.resolveSecret!()).toBe(second);
  transport.mockResolvedValueOnce(
    new Response(JSON.stringify({ openid: 'synthetic_user', session_key: 'test_session' })),
  );
  await expect(runtime.mobileAuth.exchange!.exchange('synthetic_code')).resolves.toEqual({
    appId,
    openid: 'synthetic_user',
  });
  expect(new URL(String(transport.mock.calls.at(-1)![0])).searchParams.get('secret')).toBe(second);
  const restarted = await create();
  try {
    expect(data(await call(restarted, 'get', '/v1/auth/mobile/capabilities'))).toMatchObject({
      wechatLogin: true,
      canRegister: false,
    });
  } finally {
    await restarted.app.close();
    await restarted.pool.end();
  }
  transport.mockImplementationOnce(async () => {
    await db.query("UPDATE platform_operators SET status='DISABLED' WHERE user_id=$1", [
      operatorId,
    ]);
    return ok();
  });
  error(await put(2, secret()), 403);
  expect((await managedCredential(db))?.appSecret).toBe(second);
}, 30000);
