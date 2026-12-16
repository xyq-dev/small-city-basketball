import { ApiError, type ApiClient } from '../api/client';

const endpoint = '/v1/platform/wechat-credentials';
export const appIdPattern = /^wx[a-fA-F0-9]{16}$/;

export interface WechatConfiguration {
  appId: string | null;
  configured: boolean;
  source: 'ADMIN' | 'SERVER' | 'NONE';
  version: number;
  canSave: boolean;
  updatedAt: string | null;
  wechatLogin: boolean;
  agreementReady: boolean;
  canRegister: boolean;
}

// Keep only non-sensitive fields. Never render a raw provider response or error message.
function snapshot(value: unknown): WechatConfiguration {
  const {
    appId,
    configured,
    source,
    version,
    canSave,
    updatedAt,
    wechatLogin,
    agreementReady,
    canRegister,
  } = (value ?? {}) as Partial<WechatConfiguration>;
  if (
    !(appId === null || (typeof appId === 'string' && appIdPattern.test(appId))) ||
    typeof configured !== 'boolean' ||
    (source !== 'ADMIN' && source !== 'SERVER' && source !== 'NONE') ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    typeof canSave !== 'boolean' ||
    !(
      updatedAt === null ||
      (typeof updatedAt === 'string' && Number.isFinite(Date.parse(updatedAt)))
    ) ||
    typeof wechatLogin !== 'boolean' ||
    typeof agreementReady !== 'boolean' ||
    typeof canRegister !== 'boolean'
  )
    throw new ApiError(200, 'INVALID_RESPONSE', '无法核对微信小程序配置');
  return {
    appId,
    configured,
    source,
    version,
    canSave,
    updatedAt,
    wechatLogin,
    agreementReady,
    canRegister,
  };
}

export async function readConfiguration(client: ApiClient, signal: AbortSignal) {
  const result = await client.request<unknown>(endpoint, { signal, redirect: 'error' });
  return snapshot(result.data);
}

export async function saveConfiguration(
  client: ApiClient,
  input: { appId: string; appSecret: string; expectedVersion: number },
) {
  const result = await client.request<unknown>(endpoint, {
    method: 'PUT',
    redirect: 'error',
    body: JSON.stringify(input),
  });
  const next = snapshot(result.data);
  if (!next.configured || next.appId !== input.appId || next.version <= input.expectedVersion)
    throw new ApiError(200, 'INVALID_RESPONSE', '无法确认保存结果');
  return next;
}

export function failureMessage(error: unknown, saving: boolean) {
  if (error instanceof ApiError) {
    if (error.status === 401) return '登录已失效，请重新登录。';
    if (error.status === 403) return '当前账号无权管理微信小程序，请核对平台权限。';
    if (error.status === 429) return '核验过于频繁，请稍后重试。';
    if (error.apiCode === 'WECHAT_APP_ID_LOCKED')
      return 'AppID 与已有绑定不一致，请核对服务器配置和原小程序。';
    if (error.status === 409) return '其他管理员已更新配置，请重新读取后再操作。';
    if (error.apiCode === 'WECHAT_CONFIG_KEY_UNAVAILABLE')
      return '服务器加密密钥不可用，请联系运维人员。';
    if (error.apiCode === 'WECHAT_VERIFICATION_UNAVAILABLE')
      return '暂时无法通过微信核验，请检查服务器网络和微信 IP 白名单。';
    if (error.apiCode === 'WECHAT_CREDENTIALS_REJECTED')
      return '微信核验未通过，请核对 AppID 和 AppSecret 是否属于同一小程序。';
    if (error.status === 400 || error.status === 422) return '请检查 AppID 和 AppSecret 的格式。';
  }
  return saving ? '暂时无法确认保存结果，请重新读取配置。' : '暂时无法读取配置，请稍后重试。';
}
