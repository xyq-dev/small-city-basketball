import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { readRequiredSecret } from '../env.js';
import { ApiError } from '../errors.js';
import { validateWechatConfiguration, type WechatConfiguration } from '../wechat-provider.js';

export interface CredentialRow {
  app_id: string;
  version: number;
  ciphertext: Buffer;
  nonce: Buffer;
  tag: Buffer;
  updated_at: Date;
}

export const keyUnavailable = () =>
  new ApiError(503, 'WECHAT_CONFIG_KEY_UNAVAILABLE', '微信配置加密密钥不可用，请联系运维');
export const locked = () =>
  new ApiError(409, 'WECHAT_APP_ID_LOCKED', 'AppID 与已绑定的小程序不一致，不能切换');
export const changed = () =>
  new ApiError(409, 'WECHAT_CONFIG_CHANGED', '微信配置已更新，请刷新后重试');

export function configKey(): Buffer {
  try {
    const hex = readRequiredSecret('SCB_WECHAT_CONFIG_KEY');
    if (!/^[a-fA-F0-9]{64}$/.test(hex)) throw keyUnavailable();
    return Buffer.from(hex, 'hex');
  } catch {
    throw keyUnavailable();
  }
}

function aad(appId: string, version: number) {
  return Buffer.from(JSON.stringify(['scb-wechat-credentials-v1', appId, version]));
}

export function seal(appId: string, appSecret: string, version: number, key = configKey()) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(aad(appId, version));
  const ciphertext = Buffer.concat([cipher.update(appSecret, 'utf8'), cipher.final()]);
  return { nonce, ciphertext, tag: cipher.getAuthTag() };
}

export function openCredential(row: CredentialRow, key = configKey()): WechatConfiguration {
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, row.nonce);
    decipher.setAAD(aad(row.app_id, row.version));
    decipher.setAuthTag(row.tag);
    const appSecret = Buffer.concat([decipher.update(row.ciphertext), decipher.final()]).toString(
      'utf8',
    );
    return validateWechatConfiguration({ enabled: true, appId: row.app_id, appSecret });
  } catch {
    throw keyUnavailable();
  }
}

export async function credentialRow(
  db: Pool | PoolClient,
  lock = false,
): Promise<CredentialRow | undefined> {
  return (
    await db.query<CredentialRow>(
      'SELECT * FROM wechat_app_credentials WHERE singleton=true' + (lock ? ' FOR SHARE' : ''),
    )
  ).rows[0];
}

// Only the absence of a managed row permits the legacy server secret. Never
// recover from a lost key or corrupt ciphertext by silently using a stale secret.
export async function managedCredential(db: Pool | PoolClient, pinnedId?: string) {
  const row = await credentialRow(db);
  if (!row) return undefined;
  if (pinnedId && row.app_id !== pinnedId) throw locked();
  return openCredential(row);
}
