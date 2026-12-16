import { ApiError, type ApiClient } from '../api/client';

const endpoint = '/v1/platform/wechat-credentials';
export const appIdPattern = /^wx[a-fA-F0-9]{16}$/;

export interface Policy {
  version: string;
  effectiveDate: string;
  operatorName: string;
  contact: string;
  terms: string;
  privacy: string;
}

export interface LoginConsole {
  revision: number;
  draft: Policy | null;
  published: (Policy & { digest: string }) | null;
  publishedAt: string | null;
  checkedAt: string | null;
  checkStatus: 'OK' | 'REJECTED' | 'UNAVAILABLE' | null;
  checkFresh: boolean;
  registrationAllowed: boolean;
}

export type ConsoleCommand =
  | { action: 'draft'; policy: Policy }
  | { action: 'publish'; approved: true }
  | { action: 'check' }
  | { action: 'switches'; wechatLogin: boolean; canRegister: boolean };

export interface WechatConfiguration {
  console?: LoginConsole;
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

function invalidResponse(): never {
  throw new ApiError(200, 'INVALID_RESPONSE', '无法核对微信小程序配置');
}

function readPolicy(policy: Policy): Policy {
  const { version, effectiveDate, operatorName, contact, terms, privacy } = policy ?? {};
  if (
    ![version, effectiveDate, operatorName, contact, terms, privacy].every(
      (v) => typeof v === 'string',
    )
  )
    invalidResponse();
  return { version, effectiveDate, operatorName, contact, terms, privacy };
}

function timestamp(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));
}

function readConsole(value: LoginConsole): LoginConsole {
  if (!value) invalidResponse();
  const {
    revision,
    draft,
    published,
    publishedAt,
    checkedAt,
    checkStatus,
    checkFresh,
    registrationAllowed,
  } = value;
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !timestamp(publishedAt) ||
    !timestamp(checkedAt) ||
    (published !== null && typeof published?.digest !== 'string') ||
    ![null, 'OK', 'REJECTED', 'UNAVAILABLE'].includes(checkStatus) ||
    typeof checkFresh !== 'boolean' ||
    typeof registrationAllowed !== 'boolean'
  )
    invalidResponse();
  return {
    revision,
    draft: draft === null ? null : readPolicy(draft),
    published: published === null ? null : { ...readPolicy(published), digest: published.digest },
    publishedAt,
    checkedAt,
    checkStatus,
    checkFresh,
    registrationAllowed,
  };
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
    console: controls,
  } = (value ?? {}) as Partial<WechatConfiguration>;
  if (
    !(appId === null || (typeof appId === 'string' && appIdPattern.test(appId))) ||
    typeof configured !== 'boolean' ||
    (source !== 'ADMIN' && source !== 'SERVER' && source !== 'NONE') ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    typeof canSave !== 'boolean' ||
    !timestamp(updatedAt) ||
    typeof wechatLogin !== 'boolean' ||
    typeof agreementReady !== 'boolean' ||
    typeof canRegister !== 'boolean'
  )
    invalidResponse();
  return {
    ...(controls === undefined ? {} : { console: readConsole(controls) }),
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

export type ConsoleConfig = WechatConfiguration & { console: LoginConsole };

export async function postCommand(
  client: ApiClient,
  config: ConsoleConfig,
  command: ConsoleCommand,
) {
  const { action, ...fields } = command;
  const {
    version: expectedVersion,
    console: { revision: expectedRevision },
  } = config;
  const response = await client.request<unknown>(endpoint + '/' + action, {
    method: 'POST',
    redirect: 'error',
    body: JSON.stringify({ expectedRevision, expectedVersion, ...fields }),
  });
  const next = snapshot(response.data);
  if (
    !next.console ||
    next.console.revision <= expectedRevision ||
    next.version !== expectedVersion ||
    (command.action === 'draft' && !next.console.draft) ||
    (command.action === 'publish' &&
      (!next.console.published ||
        next.console.published.version !== config.console.draft?.version ||
        next.console.draft !== null)) ||
    (command.action === 'check' && (!next.console.checkStatus || !next.console.checkedAt)) ||
    (command.action === 'switches' &&
      (next.wechatLogin !== command.wechatLogin || next.canRegister !== command.canRegister))
  )
    invalidResponse();
  return { ...next, console: next.console };
}

export function failureMessage(error: unknown, saving: boolean) {
  if (error instanceof ApiError) {
    switch (error.apiCode) {
      case 'WECHAT_POLICY_INVALID':
        return '请检查协议版本、生效日期、主体、联系方式和两份协议正文。';
      case 'WECHAT_POLICY_VERSION_USED':
        return '该版本号已发布过，请更换版本号并重新保存草稿。';
      case 'WECHAT_POLICY_REQUIRED':
        return '请先审核并发布注册协议。';
      case 'WECHAT_CHECK_REQUIRED':
        return '请重新检测微信连接，通过后再开启。';
      case 'WECHAT_CONSOLE_DISABLED':
        return '当前服务未启用微信登录管理，请联系运维人员。';
      case 'WECHAT_REGISTRATION_UNAVAILABLE':
        return '新用户注册暂不可用，请核对微信登录和个人注册设置。';
      case 'WECHAT_CREDENTIALS_REQUIRED':
        return '请先在本页核验并保存小程序凭据。';
    }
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
