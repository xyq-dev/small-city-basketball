import { randomBytes } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { openCredential, seal } from './store.js';
import { requestWechatToken } from '../notification-provider.js';

afterEach(() => vi.unstubAllEnvs());

test('AES-GCM binds AppID, version and ciphertext; encryption uses fresh nonces', () => {
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY_FILE', undefined);
  const app_id = 'wx0000000000000001';
  const secret = randomBytes(32).toString('hex');
  const row = { ...seal(app_id, secret, 1), app_id, version: 1, updated_at: new Date() };
  expect(row.nonce.equals(seal(app_id, secret, 1).nonce)).toBe(false);
  expect(openCredential(row).appSecret).toBe(secret);
  for (const changed of [
    { app_id: 'wx0000000000000002' },
    { version: 2 },
    { tag: randomBytes(16) },
    { ciphertext: randomBytes(64) },
  ]) {
    expect(() => openCredential({ ...row, ...changed })).toThrow('微信配置加密密钥不可用');
  }
  vi.stubEnv('SCB_WECHAT_CONFIG_KEY', undefined);
  expect(() => openCredential(row)).toThrow('微信配置加密密钥不可用');
});

test('invalid or missing WeChat token responses do not authorize storage', async () => {
  for (const response of [
    new Response('{}'),
    new Response('{"access_token":"fake","expires_in":7200}', { status: 500 }),
    new Response('{"access_token":"fake","expires_in":1}'),
    new Response('x'.repeat(17000)),
    new Response('{"errcode":40164,"errmsg":"IP not allowed"}'),
  ])
    await expect(
      requestWechatToken(async () => response, 'wx0000000000000001', 'SYNTHETIC_SECRET'),
    ).rejects.toThrow();
});
