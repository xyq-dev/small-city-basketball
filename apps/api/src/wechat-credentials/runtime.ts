import type { Pool } from 'pg';
import { readMobileAuthOptions, type MobileAuthOptions } from '../mobile-auth-service.js';
import {
  OfficialWechatExchange,
  readWechatConfiguration,
  type WechatConfiguration,
} from '../wechat-provider.js';
import type { WechatServiceOptions } from '../wechat-service.js';
import { settings } from './settings.js';
import { managedCredential, keyUnavailable } from './store.js';

// Injected providers (including the restore quarantine) must never be replaced.
// Pin the AppID at startup. Consult the shared database at each code exchange
// or notification token renewal so rotation is visible across API replicas.
export async function runtimeWechat(
  pool: Pool,
  input: {
    wechat?: WechatServiceOptions;
    mobileAuth?: MobileAuthOptions;
    wechatCredentialsTransport?: typeof fetch;
  },
  managedNotifications = false,
) {
  const legacy = !input.wechat && process.env.WECHAT_MINI_LOGIN_ENABLED === 'true';
  const mobile = !input.mobileAuth && process.env.MOBILE_AUTH_WECHAT_ENABLED === 'true';
  const managed =
    legacy || mobile || managedNotifications
      ? await managedCredential(pool, process.env.WECHAT_MINI_APP_ID)
      : undefined;
  const wechat: WechatServiceOptions = input.wechat ?? {
    configuration: readWechatConfiguration(managed),
  };
  const mobileAuth = input.mobileAuth ?? readMobileAuthOptions(managed);
  const resolve = (initial: WechatConfiguration) => async () => {
    const current = await managedCredential(pool, initial.appId);
    if (!current && managed) throw keyUnavailable();
    return (current ?? initial).appSecret!;
  };
  const rotating = (initial: WechatConfiguration) => {
    const secret = resolve(initial);
    return {
      async exchange(code: string) {
        const provider = new OfficialWechatExchange(
          { ...initial, appSecret: await secret() },
          input.wechatCredentialsTransport,
        );
        return provider.exchange(code);
      },
    };
  };
  if (legacy) wechat.exchange = rotating(wechat.configuration);
  if (mobile && mobileAuth.wechatConfiguration)
    mobileAuth.exchange = rotating(mobileAuth.wechatConfiguration);
  // Notification delivery is independently enabled. Require a published policy
  // and a completed cutover, and follow rotations even after a login shutdown.
  // Do not enable the legacy endpoint or provide new payment capabilities.
  if (managedNotifications) {
    const state = await settings(pool, 'mobile');
    if (!state.published || !state.mobile_only || !managed)
      throw new Error('Managed notifications require an approved WeChat configuration');
    return {
      wechat,
      mobileAuth,
      notificationProvider: { configuration: managed, exchange: rotating(managed) },
      resolveSecret: resolve(managed),
    };
  }
  const shared = mobileAuth.wechatConfiguration?.enabled
    ? mobile
      ? mobileAuth.wechatConfiguration
      : undefined
    : legacy
      ? wechat.configuration
      : undefined;
  return { wechat, mobileAuth, resolveSecret: shared ? resolve(shared) : undefined };
}
