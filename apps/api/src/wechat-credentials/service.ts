import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { readRequiredSecret } from '../env.js';
import { ApiError, forbidden } from '../errors.js';
import type { MobileAuthService } from '../mobile-auth-service.js';
import { requestWechatToken, WechatCredentialsRejected } from '../notification-provider.js';
import { ApplicationService, type ApiOptions } from '../service.js';
import { invalid, objectInput } from '../validation.js';
import { validateWechatConfiguration } from '../wechat-provider.js';
import {
  changed,
  configKey,
  credentialRow,
  keyUnavailable,
  locked,
  openCredential,
  seal,
} from './store.js';

import {
  applyCommand,
  noCredentials,
  parseCommand,
  publicSettings,
  settings,
  unavailable,
  type CheckStatus,
  type Command,
} from './settings.js';

function parseInput(raw: unknown) {
  const { appId, appSecret, expectedVersion } = objectInput(raw, [
    'appId',
    'appSecret',
    'expectedVersion',
  ]);
  if (
    typeof appId !== 'string' ||
    typeof appSecret !== 'string' ||
    typeof expectedVersion !== 'number' ||
    !Number.isSafeInteger(expectedVersion) ||
    expectedVersion < 0
  )
    invalid('请检查微信小程序配置');
  try {
    validateWechatConfiguration({ enabled: true, appId, appSecret });
  } catch {
    invalid('请检查 AppID 和 AppSecret 格式');
  }
  return { appId, appSecret, expectedVersion };
}

function hasServerSecret(appId: string | undefined) {
  if (!appId) return false;
  try {
    validateWechatConfiguration({
      enabled: true,
      appId,
      appSecret: readRequiredSecret('WECHAT_MINI_APP_SECRET'),
    });
    return true;
  } catch {
    return false;
  }
}

export class WechatCredentialsService extends ApplicationService {
  constructor(
    pool: Pool,
    options: ApiOptions,
    private readonly mobile: MobileAuthService,
    private readonly quarantined: boolean,
    private readonly transport: typeof fetch = fetch,
    private readonly consoleEnabled = false,
  ) {
    super(pool, options);
  }

  private async operator(client: PoolClient, cookie?: string) {
    // lockActor holds the user row for SHARE. The maintenance role must
    // lock that same row FOR UPDATE before changing platform membership.
    const actor = await this.lockActor(client, cookie);
    if (
      !(
        await client.query(
          "SELECT user_id FROM platform_operators WHERE user_id=$1 AND status='ACTIVE'",
          [actor.user.id],
        )
      ).rowCount
    )
      throw forbidden();
    await this.ensureFreshSession(client, actor);
    return actor;
  }

  private async view(client: PoolClient) {
    const row = await credentialRow(client);
    const serverId = process.env.WECHAT_MINI_APP_ID || undefined;
    const history = await client.query<{ app_id: string }>(
      'SELECT DISTINCT app_id FROM wechat_identities LIMIT 2',
    );
    const ids = new Set(
      [serverId, row?.app_id, ...history.rows.map((r) => r.app_id)].filter(Boolean),
    );
    if (ids.size > 1) throw locked();
    const appId = serverId ?? row?.app_id ?? history.rows[0]?.app_id ?? null;
    let canSave = !this.quarantined;
    try {
      if (row) openCredential(row);
      else configKey();
    } catch {
      canSave = false;
    }
    const source = row ? 'ADMIN' : hasServerSecret(serverId) ? 'SERVER' : 'NONE';
    const capabilities = this.mobile.capabilities();
    return {
      appId,
      configured: source !== 'NONE',
      source,
      version: row?.version ?? 0,
      canSave,
      updatedAt: row?.updated_at.toISOString() ?? null,
      agreementReady: !!capabilities.agreement,
      wechatLogin: capabilities.wechatLogin,
      canRegister: capabilities.canRegister,
      ...(this.consoleEnabled
        ? publicSettings(
            await settings(client),
            row?.version ?? 0,
            this.participantRegistrationEnabled,
          )
        : {}),
    };
  }

  async snapshot(cookie?: string) {
    return this.transaction(async (client) => {
      await this.operator(client, cookie);
      return this.view(client);
    });
  }

  async command(cookie: string | undefined, kind: Command, raw: unknown) {
    // Authenticate before parsing. Recheck both the session and versions after external I/O.
    const initial = await this.transaction(async (client) => {
      const actor = await this.operator(client, cookie);
      if (this.quarantined || !this.consoleEnabled) throw unavailable();
      const command = parseCommand(kind, raw);
      if (kind !== 'check') return { actorId: actor.user.id, command };
      const current = await this.view(client);
      if (
        current.version !== command.expectedVersion ||
        current.console?.revision !== command.expectedRevision
      )
        throw changed();
      const row = await credentialRow(client);
      if (!row) throw noCredentials();
      if (row.version !== command.expectedVersion) throw changed();
      return { actorId: actor.user.id, command, credential: openCredential(row) };
    });
    const { actorId, command } = initial;
    let check: CheckStatus | undefined;
    if (initial.credential) {
      await this.rateLimit('wechat-credentials:' + actorId, 10, 600);
      try {
        await requestWechatToken(
          this.transport,
          initial.credential.appId!,
          initial.credential.appSecret!,
        );
        check = 'OK';
      } catch (e) {
        check = e instanceof WechatCredentialsRejected ? 'REJECTED' : 'UNAVAILABLE';
      }
    }
    return this.transaction(async (client) => {
      // The first transaction already authorized the command. Lock in the same
      // order as mobile reauthentication, then revalidate the actor and versions.
      await client.query('SELECT revision FROM wechat_login_settings WHERE singleton FOR UPDATE');
      const row = await credentialRow(client, true);
      const actor = await this.operator(client, cookie);
      if (actor.user.id !== actorId) throw forbidden();
      // A concurrent publication committed while waiting is now visible.
      const state = await settings(client);
      if ((row?.version ?? 0) !== command.expectedVersion) throw changed();
      if (
        kind === 'switches' &&
        ((command.wechatLogin && !state.wechat_login) ||
          (command.canRegister && !state.auto_register))
      ) {
        if (!row) throw noCredentials();
        openCredential(row);
      }
      const details = await applyCommand(
        client,
        command,
        state,
        check,
        this.participantRegistrationEnabled,
      );
      await this.audit(
        client,
        actorId,
        null,
        'WECHAT_LOGIN_' + kind.toUpperCase(),
        'wechat_login_settings',
        randomUUID(),
        { revision: state.revision + 1, credentialVersion: command.expectedVersion, ...details },
      );
      return this.view(client);
    });
  }

  async save(cookie: string | undefined, raw: unknown) {
    const initial = await this.transaction(async (client) => {
      const actor = await this.operator(client, cookie);
      if (this.quarantined) throw forbidden();
      const input = parseInput(raw);
      const before = await this.view(client);
      if (!before.canSave) throw keyUnavailable();
      if (before.version !== input.expectedVersion) throw changed();
      if (before.appId && before.appId !== input.appId) throw locked();
      return { actorId: actor.user.id, ...input };
    });
    const { appId, appSecret, expectedVersion, actorId } = initial;
    await this.rateLimit('wechat-credentials:' + actorId, 10, 600);
    // No transaction or database locks while waiting on WeChat. The token is never returned or stored.
    try {
      await requestWechatToken(this.transport, appId, appSecret);
    } catch (error) {
      if (error instanceof WechatCredentialsRejected)
        throw new ApiError(
          422,
          'WECHAT_CREDENTIALS_REJECTED',
          '微信未通过校验，请核对 AppID 和 AppSecret',
        );
      throw new ApiError(
        503,
        'WECHAT_VERIFICATION_UNAVAILABLE',
        '微信校验暂不可用，请检查服务器网络与微信 IP 白名单',
      );
    }
    return this.transaction(async (client) => {
      // Drain mobile guards before locking an operator who might be reauthenticating.
      if (this.consoleEnabled)
        await client.query('SELECT revision FROM wechat_login_settings WHERE singleton FOR UPDATE');
      const actor = await this.operator(client, cookie);
      if (actor.user.id !== actorId) throw forbidden();
      const before = await this.view(client);
      if (!before.canSave) throw keyUnavailable();
      if (before.version !== expectedVersion) throw changed();
      if (before.appId && before.appId !== appId) throw locked();
      const version = expectedVersion + 1;
      const { ciphertext, nonce, tag } = seal(appId, appSecret, version);
      const result =
        expectedVersion === 0
          ? await client.query(
              'INSERT INTO wechat_app_credentials(app_id,version,ciphertext,nonce,tag) VALUES($1,1,$2,$3,$4) ON CONFLICT(singleton) DO NOTHING',
              [appId, ciphertext, nonce, tag],
            )
          : await client.query(
              'UPDATE wechat_app_credentials SET ciphertext=$1,nonce=$2,tag=$3,version=version+1,updated_at=clock_timestamp() WHERE singleton=true AND version=$4 AND app_id=$5',
              [ciphertext, nonce, tag, expectedVersion, appId],
            );
      if (result.rowCount !== 1) throw changed();
      await this.audit(
        client,
        actorId,
        null,
        'WECHAT_CREDENTIALS_SAVED',
        'wechat_app_credentials',
        randomUUID(),
        { version },
      );
      return this.view(client);
    });
  }
}
