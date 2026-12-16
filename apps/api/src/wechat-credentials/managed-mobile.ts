import type { Pool, PoolClient } from 'pg';
import { ApiError } from '../errors.js';
import { MobileAuthService, assertMobileCutover } from '../mobile-auth-service.js';
import type { ApiOptions } from '../service.js';
import { OfficialWechatExchange } from '../wechat-provider.js';
import { credentialRow, keyUnavailable, locked, openCredential } from './store.js';
import { settings } from './settings.js';

export function loginConsoleEnabled(restored: boolean, customAuth: boolean) {
  if (restored) return false;
  const flag = process.env.SCB_WECHAT_LOGIN_CONSOLE_ENABLED;
  if (flag === undefined || flag === 'false') return false;
  if (
    flag !== 'true' ||
    customAuth ||
    process.env.MOBILE_AUTH_POLICY_FILE ||
    [
      'WECHAT_MINI_LOGIN_ENABLED',
      'MOBILE_AUTH_PHONE_ENABLED',
      'MOBILE_AUTH_REGISTRATION_ENABLED',
      'MOBILE_AUTH_WECHAT_ENABLED',
    ].some((name) => process.env[name] === 'true')
  )
    throw new Error('Managed WeChat login requires exclusive configuration');
  return true;
}

// Read a new snapshot for every HTTP operation. Never mutate a shared service while
// an exchange is awaiting WeChat. Only a published policy reaches the mobile API.
export async function managedMobile(
  pool: Pool,
  options: ApiOptions,
  transport: typeof fetch = fetch,
) {
  const s = await settings(pool, 'mobile');
  const base = { policy: s.published, phoneEnabled: false };
  if (!s.wechat_login)
    return new MobileAuthService(pool, options, {
      ...base,
      wechatEnabled: false,
      registrationEnabled: false,
    });
  const row = await credentialRow(pool);
  if (!row || !s.published) throw keyUnavailable();
  if (process.env.WECHAT_MINI_APP_ID && row.app_id !== process.env.WECHAT_MINI_APP_ID)
    throw locked();
  const configuration = openCredential(row);
  const service = new MobileAuthService(pool, options, {
    ...base,
    wechatEnabled: true,
    registrationEnabled: s.auto_register,
    wechatConfiguration: configuration,
    exchange: new OfficialWechatExchange(configuration, transport),
    async guard(client: PoolClient) {
      // Always lock settings before credentials, then challenge/identity rows. No
      // provider network work under these locks. Draft edits do not invalidate login.
      const live = (
        await client.query(
          'SELECT wechat_login,auto_register,published_version FROM wechat_login_settings WHERE singleton FOR SHARE',
        )
      ).rows[0];
      if (
        !live?.wechat_login ||
        live.auto_register !== s.auto_register ||
        live.published_version !== s.published_version ||
        (await credentialRow(client, true))?.version !== row.version
      )
        throw new ApiError(409, 'MOBILE_POLICY_CHANGED', '登录配置已更新，请重新确认协议并登录');
    },
  });
  assertMobileCutover(service.options.production, true, s.mobile_only, false);
  return service;
}
