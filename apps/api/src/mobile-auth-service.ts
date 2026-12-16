import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { SessionData } from '@small-city-basketball/contracts';
import { ApiError, unauthenticated } from './errors.js';
import { readRequiredSecret } from './env.js';
import { assertRegistrationAllowed } from './first-run-setup.js';
import { consumeMobileReauth } from './mobile-reauth.js';
import type { MobileReauthAction } from './mobile-reauth.js';
import { readMobilePolicy } from './mobile-policy.js';
import type { MobilePolicy } from './mobile-policy.js';
import { readTencentSmsConfiguration, TencentSmsProvider } from './mobile-sms.js';
import type { MobileSmsProvider } from './mobile-sms.js';
import { revokeNotificationGrants } from './notification-service.js';
import { hashToken, newSessionToken, readSessionToken } from './security.js';
import { ApplicationService } from './service.js';
import type { Actor, ApiOptions, DbUser } from './service.js';
import { invalid, objectInput, resourceId } from './validation.js';
import { OfficialWechatExchange, validateWechatConfiguration } from './wechat-provider.js';
import type {
  WechatConfiguration,
  WechatExchange,
  WechatProviderContext,
} from './wechat-provider.js';

const methods = ['WECHAT', 'PHONE'] as const;
type Method = (typeof methods)[number];
type Purpose = 'LOGIN' | 'BIND' | 'REAUTH';
const actions = ['BIND', 'UNBIND', 'CLOSE_REQUEST', 'CLOSE_CANCEL'] as const;
const rejected = () => new ApiError(409, 'MOBILE_CHALLENGE_REJECTED', '认证请求已失效，请重新发起');
const disabled = () => new ApiError(503, 'MOBILE_AUTH_DISABLED', '当前登录方式暂未开放');
const reauthRequired = () => new ApiError(409, 'MOBILE_REAUTH_REQUIRED', '请重新验证当前登录凭证');
const identityRejected = () =>
  new ApiError(422, 'MOBILE_IDENTITY_REJECTED', '无法使用该身份，请检查账号或联系平台');
const policyChanged = () =>
  new ApiError(409, 'MOBILE_POLICY_CHANGED', '请阅读并确认最新用户服务协议和隐私政策');
const statePattern = /^[A-Za-z0-9_-]{43}$/;
const digestPattern = /^[0-9a-f]{64}$/;
const maxOtpAttempts = 5;

interface Challenge {
  id: string;
  method: Method;
  purpose: Purpose;
  action: MobileReauthAction | null;
  user_id: string | null;
  session_id: string | null;
  state_hash: string;
  phone_hash: string | null;
  phone_last4: string | null;
  otp_hash: string | null;
  agreement_version: string | null;
  agreement_digest: string | null;
  status: 'PENDING' | 'CLAIMED' | 'COMPLETE' | 'FAILED';
  attempts: number;
  expires_at: Date;
}
interface Identity {
  id: string;
  user_id: string;
  status: 'ACTIVE' | 'REVOKED';
  version: number;
}
export interface MobileAuthStatus {
  wechatBound: boolean;
  phoneBound: boolean;
  phoneMasked: string | null;
  canUnbindWechat: boolean;
  canUnbindPhone: boolean;
}
export interface MobileAuthOptions {
  /** Request-scoped cutover fence. Runs again after the external code exchange. */
  guard?: (client: PoolClient) => Promise<void>;
  wechatEnabled: boolean;
  phoneEnabled: boolean;
  registrationEnabled: boolean;
  policy: MobilePolicy | null;
  hmacKey?: Buffer;
  wechatConfiguration?: WechatConfiguration;
  exchange?: WechatExchange;
  sms?: MobileSmsProvider;
  /** All API replicas share the durable database counter. */
  smsHourlyLimit?: number;
}
export type MobileVerifyResult =
  | { kind: 'LOGIN'; session: SessionData; token: string }
  | { kind: 'BIND'; status: MobileAuthStatus }
  | { kind: 'REAUTH'; reauthToken: string };

function flag(name: string) {
  const value = process.env[name];
  if (value !== undefined && !['true', 'false'].includes(value))
    throw new Error('Invalid mobile auth flag');
  return value === 'true';
}

export function readMobileAuthOptions(managed?: WechatConfiguration): MobileAuthOptions {
  const wechatEnabled = flag('MOBILE_AUTH_WECHAT_ENABLED');
  const phoneEnabled = flag('MOBILE_AUTH_PHONE_ENABLED');
  const registrationEnabled = flag('MOBILE_AUTH_REGISTRATION_ENABLED');
  const policy = readMobilePolicy();
  if (!policy || (!wechatEnabled && !phoneEnabled))
    return { wechatEnabled: false, phoneEnabled: false, registrationEnabled: false, policy };
  let hmacKey: Buffer | undefined;
  let sms: MobileSmsProvider | undefined;
  if (phoneEnabled) {
    const raw = readRequiredSecret('MOBILE_AUTH_HMAC_KEY');
    hmacKey = Buffer.from(raw, 'base64');
    if (hmacKey.length !== 32 || hmacKey.toString('base64') !== raw)
      throw new Error('Invalid mobile authentication key');
    sms = new TencentSmsProvider(readTencentSmsConfiguration());
  }
  const wechatConfiguration = wechatEnabled
    ? validateWechatConfiguration(
        managed ?? {
          enabled: true,
          appId: process.env.WECHAT_MINI_APP_ID,
          appSecret: readRequiredSecret('WECHAT_MINI_APP_SECRET'),
        },
      )
    : undefined;
  const rawLimit = process.env.MOBILE_AUTH_SMS_HOURLY_LIMIT;
  if (rawLimit !== undefined && !/^\d{1,4}$/.test(rawLimit))
    throw new Error('Invalid mobile SMS limit');
  const smsHourlyLimit = rawLimit === undefined ? 60 : Number(rawLimit);
  return {
    wechatEnabled,
    phoneEnabled,
    registrationEnabled,
    policy,
    hmacKey,
    wechatConfiguration,
    sms,
    smsHourlyLimit,
  };
}

/** Do not expose parallel production login paths that bypass versioned consent. */
export function assertMobileCutover(
  production: boolean,
  mobileAvailable: boolean,
  registrationOnly: boolean,
  legacyWechatEnabled: boolean,
): void {
  if (production && mobileAvailable && (!registrationOnly || legacyWechatEnabled))
    throw new Error(
      'Mobile V6 requires exclusive participant registration and legacy WeChat login disabled',
    );
}

export function normalizeMobilePhone(raw: unknown): string {
  if (typeof raw !== 'string' || !/^(?:\+86)?1[3-9]\d{9}$/.test(raw))
    invalid('请输入有效的中国大陆手机号');
  return raw.startsWith('+86') ? raw : `+86${raw}`;
}

export class MobileAuthService extends ApplicationService {
  private readonly configuration: MobileAuthOptions;
  private readonly exchange?: WechatExchange;
  private readonly wechatConfiguration?: WechatConfiguration;
  private readonly appId?: string;
  private readonly hmacKey?: Buffer;
  constructor(pool: Pool, options: ApiOptions, mobile = readMobileAuthOptions()) {
    super(pool, options);
    this.configuration = mobile;
    if (!mobile.policy) return;
    if (
      !mobile.policy.version ||
      !digestPattern.test(mobile.policy.digest) ||
      !mobile.policy.terms ||
      !mobile.policy.privacy ||
      !mobile.policy.operatorName ||
      !mobile.policy.contact
    )
      throw new Error('Invalid mobile policy');
    if (mobile.wechatEnabled) {
      const config = validateWechatConfiguration(mobile.wechatConfiguration ?? { enabled: false });
      if (!config.enabled) throw new Error('Missing mobile WeChat configuration');
      this.wechatConfiguration = config;
      this.appId = config.appId;
      this.exchange = mobile.exchange ?? new OfficialWechatExchange(config);
    }
    if (mobile.phoneEnabled) {
      if (
        !Buffer.isBuffer(mobile.hmacKey) ||
        mobile.hmacKey.length !== 32 ||
        typeof mobile.sms?.send !== 'function' ||
        !Number.isSafeInteger(mobile.smsHourlyLimit ?? 60) ||
        (mobile.smsHourlyLimit ?? 60) < 1 ||
        (mobile.smsHourlyLimit ?? 60) > 1000
      )
        throw new Error('Incomplete mobile SMS configuration');
      this.hmacKey = Buffer.from(mobile.hmacKey);
    }
  }

  /** A changed HMAC key would make every known phone look new. Pin the
   * keyed fingerprint in the isolated mobile configuration before serving
   * any requests; rotation requires a separately reviewed migration.
   */
  async assertConfiguration() {
    if (!this.hmacKey) return;
    const fingerprint = createHmac('sha256', this.hmacKey)
      .update('scb-mobile-auth-phone-key-v1')
      .digest('hex');
    await this.transaction(async (c) => {
      await c.query(
        'INSERT INTO mobile_auth_configuration(singleton,phone_key_id) VALUES(true,$1) ON CONFLICT(singleton) DO NOTHING',
        [fingerprint],
      );
      const row = (
        await c.query<{ phone_key_id: string }>(
          'SELECT phone_key_id FROM mobile_auth_configuration WHERE singleton=true',
        )
      ).rows[0];
      if (!row || row.phone_key_id.trim() !== fingerprint)
        throw new Error('Mobile authentication key mismatch');
    });
  }

  capabilities() {
    const agreement = this.configuration.policy;
    const wechatLogin = !!agreement && !!this.exchange && this.configuration.wechatEnabled;
    const phoneLogin = !!agreement && !!this.hmacKey && this.configuration.phoneEnabled;
    return {
      wechatLogin,
      phoneLogin,
      canRegister:
        (wechatLogin || phoneLogin) &&
        this.participantRegistrationEnabled &&
        this.configuration.registrationEnabled,
      agreement,
    };
  }

  /** Only the approved, enabled mobile WeChat identity provider is shareable. */
  wechatProvider(): WechatProviderContext | undefined {
    if (!this.capabilities().wechatLogin || !this.wechatConfiguration || !this.exchange)
      return undefined;
    return { configuration: this.wechatConfiguration, exchange: this.exchange };
  }

  private enabled(method: Method) {
    const cap = this.capabilities();
    if (method === 'WECHAT' ? !cap.wechatLogin : !cap.phoneLogin) throw disabled();
  }

  private phoneHash(phone: string) {
    if (!this.hmacKey) throw disabled();
    return createHmac('sha256', this.hmacKey).update(`phone\0${phone}`).digest('hex');
  }
  private otpHash(id: string, code: string) {
    if (!this.hmacKey) throw disabled();
    return createHmac('sha256', this.hmacKey).update(`otp\0${id}\0${code}`).digest('hex');
  }

  private async accountLock(c: PoolClient, userId: string) {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `scb-account-maintenance:${userId}`,
    ]);
  }
  /** The account lock precedes session/user row locks, same as identity maintenance.
   * Bound credentials and step-up consumption cannot race closure/unlink.
   */
  private async mobileActor(c: PoolClient, cookie?: string, drainSessions = false): Promise<Actor> {
    const token = readSessionToken(cookie);
    if (!token) throw unauthenticated();
    const candidate = (
      await c.query<{ user_id: string }>(
        'SELECT user_id FROM sessions WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp()',
        [hashToken(token)],
      )
    ).rows[0];
    if (!candidate) throw unauthenticated();
    await this.accountLock(c, candidate.user_id);
    if (drainSessions)
      await c.query(
        'SELECT id FROM sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY id FOR UPDATE',
        [candidate.user_id],
      );
    const actor = await this.lockActor(c, cookie);
    if (actor.user.id !== candidate.user_id) throw unauthenticated();
    await this.ensureFreshSession(c, actor);
    // Take the exclusive user lock while holding the account mutex, including
    // binding and step-up operations. This also serializes with old maintenance.
    await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [actor.user.id]);
    return actor;
  }

  private async statusFor(c: PoolClient, userId: string): Promise<MobileAuthStatus> {
    const phone = (
      await c.query<{ phone_last4: string }>(
        "SELECT phone_last4 FROM mobile_phone_identities WHERE user_id=$1 AND status='ACTIVE'",
        [userId],
      )
    ).rows[0];
    const wx = this.appId
      ? (
          await c.query(
            "SELECT id FROM wechat_identities WHERE user_id=$1 AND app_id=$2 AND status='ACTIVE'",
            [userId, this.appId],
          )
        ).rowCount
      : 0;
    const cap = this.capabilities();
    const twoAvailable = !!wx && !!phone && cap.wechatLogin && cap.phoneLogin;
    return {
      wechatBound: !!wx,
      phoneBound: !!phone,
      phoneMasked: phone ? `+86 *******${phone.phone_last4.trim()}` : null,
      canUnbindWechat: twoAvailable,
      canUnbindPhone: twoAvailable,
    };
  }

  async status(cookie?: string) {
    if (!this.capabilities().wechatLogin && !this.capabilities().phoneLogin) throw disabled();
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      return this.statusFor(c, actor.user.id);
    });
  }

  private requirePolicy(version: unknown, digest: unknown) {
    const policy = this.configuration.policy;
    if (!policy || version !== policy.version || digest !== policy.digest) throw policyChanged();
    return policy;
  }

  async challenge(cookie: string | undefined, raw: unknown, ip: string) {
    const body = objectInput(raw, [
      'method',
      'purpose',
      'phone',
      'agreement',
      'action',
      'reauthToken',
      'consent',
    ]);
    if (body.consent !== true) invalid('请明确同意本次登录或身份验证');
    if (!methods.includes(body.method as Method)) invalid('登录方式无效');
    const method = body.method as Method;
    this.enabled(method);
    if (!['LOGIN', 'BIND', 'REAUTH'].includes(String(body.purpose))) invalid('认证用途无效');
    const purpose = body.purpose as Purpose;
    let version: string | null = null;
    let digest: string | null = null;
    let action: MobileReauthAction | null = null;
    if (purpose === 'LOGIN') {
      if (body.action !== undefined || body.reauthToken !== undefined) invalid('认证用途无效');
      const agreement = objectInput(body.agreement, ['version', 'digest', 'consent']);
      if (agreement.consent !== true) invalid('请先明确同意用户服务协议和隐私政策');
      const reviewed = this.requirePolicy(agreement.version, agreement.digest);
      version = reviewed.version;
      digest = reviewed.digest;
    } else if (purpose === 'REAUTH') {
      if (
        !actions.includes(body.action as MobileReauthAction) ||
        body.reauthToken !== undefined ||
        body.agreement !== undefined
      )
        invalid('认证用途无效');
      action = body.action as MobileReauthAction;
    } else if (
      typeof body.reauthToken !== 'string' ||
      !statePattern.test(body.reauthToken) ||
      body.agreement !== undefined ||
      body.action !== undefined
    )
      throw reauthRequired();
    const phone = method === 'PHONE' ? normalizeMobilePhone(body.phone) : null;
    if (method === 'WECHAT' && body.phone !== undefined) invalid('认证用途无效');
    const phoneHash = phone ? this.phoneHash(phone) : null;
    // Reject missing/expired sessions prior to consuming the global SMS budget.
    if (purpose !== 'LOGIN')
      await this.transaction(async (c) => {
        await this.lockActor(c, cookie);
      });
    await this.rateLimit(`mobile-challenge:${hashToken(ip)}`, 30, 900);
    if (phoneHash) {
      // Global durable cap and per-number/IP controls apply before every provider call.
      await this.rateLimit(`mobile-sms-minute:${phoneHash}`, 1, 60);
      await this.rateLimit(`mobile-sms-hour:${phoneHash}`, 5, 3600);
      await this.rateLimit(`mobile-sms-ip:${hashToken(ip)}`, 10, 3600);
      await this.rateLimit('mobile-sms-global', this.configuration.smsHourlyLimit ?? 60, 3600);
    }
    await this.pool.query(
      `WITH expired AS (
        SELECT id FROM mobile_auth_challenges
        WHERE expires_at<=statement_timestamp()-interval '10 minutes'
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
      ) DELETE FROM mobile_auth_challenges a USING expired WHERE a.id=expired.id`,
    );
    await this.pool.query(
      `WITH expired AS (
        SELECT token_hash FROM mobile_reauth_tokens
        WHERE expires_at<=statement_timestamp()-interval '10 minutes'
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
      ) DELETE FROM mobile_reauth_tokens a USING expired WHERE a.token_hash=expired.token_hash`,
    );
    const id = randomUUID();
    const state = newSessionToken();
    const otp = phone ? String(randomInt(0, 1000000)).padStart(6, '0') : null;
    const result = await this.transaction(async (c) => {
      await this.configuration.guard?.(c);
      let actor: Actor | null = null;
      if (purpose !== 'LOGIN') {
        actor = await this.mobileActor(c, cookie);
        if (purpose === 'BIND')
          await consumeMobileReauth(c, actor, body.reauthToken as string, 'BIND');
        const bound = await this.statusFor(c, actor.user.id);
        if (purpose === 'BIND' && (method === 'PHONE' ? bound.phoneBound : bound.wechatBound))
          throw new ApiError(409, 'MOBILE_ALREADY_BOUND', '当前账号已有该登录方式');
      }
      const row = (
        await c.query<{ expires_at: Date }>(
          `INSERT INTO mobile_auth_challenges
          (id,method,purpose,action,user_id,session_id,state_hash,phone_hash,phone_last4,otp_hash,agreement_version,agreement_digest,expires_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,statement_timestamp()+interval '5 minutes')
          RETURNING expires_at`,
          [
            id,
            method,
            purpose,
            action,
            actor?.user.id ?? null,
            actor?.sessionId ?? null,
            hashToken(state),
            phoneHash,
            phone?.slice(-4) ?? null,
            otp ? this.otpHash(id, otp) : null,
            version,
            digest,
          ],
        )
      ).rows[0]!;
      return { challengeId: id, state, expiresAt: row.expires_at.toISOString() };
    });
    if (phone && otp) {
      try {
        await this.configuration.sms!.send(phone, otp);
      } catch {
        await this.fail(id);
        throw new ApiError(503, 'MOBILE_SMS_UNAVAILABLE', '短信验证码暂时无法发送，请稍后重试');
      }
    }
    return result;
  }

  private async fail(id: string) {
    try {
      await this.pool.query(
        "UPDATE mobile_auth_challenges SET status='FAILED' WHERE id=$1 AND status IN ('PENDING','CLAIMED')",
        [id],
      );
    } catch {
      // No provider data, OTP or identity is logged. A claimed attempt is still single-use
      // even if the failure marker could not be recorded.
    }
  }

  private async claim(cookie: string | undefined, raw: unknown, ip: string) {
    const body = objectInput(raw, ['challengeId', 'state', 'code', 'phone']);
    const id = resourceId(typeof body.challengeId === 'string' ? body.challengeId : '');
    if (
      typeof body.state !== 'string' ||
      !statePattern.test(body.state) ||
      typeof body.code !== 'string' ||
      !/^[A-Za-z0-9_-]{1,512}$/.test(body.code)
    )
      invalid('认证请求格式无效');
    await this.rateLimit(`mobile-verify-ip:${hashToken(ip)}`, 60, 900);
    const stateHash = hashToken(body.state);
    const candidate = (
      await this.pool.query<Challenge>(
        "SELECT * FROM mobile_auth_challenges WHERE id=$1 AND state_hash=$2 AND status='PENDING' AND expires_at>clock_timestamp()",
        [id, stateHash],
      )
    ).rows[0];
    if (!candidate) throw rejected();
    this.enabled(candidate.method);
    if (candidate.purpose === 'LOGIN')
      this.requirePolicy(candidate.agreement_version, candidate.agreement_digest);
    if (candidate.method === 'PHONE') {
      if (!/^\d{6}$/.test(body.code)) invalid('请输入六位数字验证码');
      if (
        body.phone !== undefined &&
        this.phoneHash(normalizeMobilePhone(body.phone)) !== candidate.phone_hash
      )
        throw rejected();
      await this.rateLimit(`mobile-verify-phone:${candidate.phone_hash}`, 12, 900);
    } else if (body.phone !== undefined) invalid('认证用途无效');

    const result = await this.transaction(async (c) => {
      await this.configuration.guard?.(c);
      const actor = candidate.purpose !== 'LOGIN' ? await this.mobileActor(c, cookie) : null;
      const row = (
        await c.query<Challenge>(
          "SELECT * FROM mobile_auth_challenges WHERE id=$1 AND state_hash=$2 AND status='PENDING' AND expires_at>clock_timestamp() FOR UPDATE",
          [id, stateHash],
        )
      ).rows[0];
      if (!row || (actor && (row.user_id !== actor.user.id || row.session_id !== actor.sessionId)))
        throw rejected();
      if (row.method === 'PHONE') {
        const expected = Buffer.from(row.otp_hash!, 'hex');
        const actual = Buffer.from(this.otpHash(id, body.code as string), 'hex');
        if (!timingSafeEqual(expected, actual)) {
          await c.query(
            "UPDATE mobile_auth_challenges SET attempts=attempts+1,status=CASE WHEN attempts+1>=$2 THEN 'FAILED' ELSE 'PENDING' END WHERE id=$1",
            [id, maxOtpAttempts],
          );
          return null;
        }
      }
      await c.query(
        "UPDATE mobile_auth_challenges SET status='CLAIMED',attempts=attempts+1,provider_code_hash=$2 WHERE id=$1",
        [id, row.method === 'WECHAT' ? hashToken(`${this.appId}\n${body.code}`) : null],
      );
      return row;
    });
    if (!result) throw new ApiError(422, 'MOBILE_CODE_INVALID', '验证码无效，请检查后重试');
    return { challenge: result, code: body.code as string };
  }

  private async exchanged(code: string) {
    try {
      const result = await this.exchange!.exchange(code);
      if (result.appId !== this.appId || !/^[A-Za-z0-9_-]{1,128}$/.test(result.openid))
        throw new Error();
      // Same app-scoped hash as the existing WeChat identity table, not UnionID.
      return hashToken(`${this.appId}\n${result.openid}`);
    } catch {
      throw new ApiError(422, 'MOBILE_WECHAT_REJECTED', '微信认证未完成，请重新发起');
    }
  }

  private async identity(c: PoolClient, method: Method, key: string, lock = false) {
    const suffix = lock ? ' FOR UPDATE' : '';
    return (
      await (method === 'WECHAT'
        ? c.query<Identity>(
            'SELECT id,user_id,status,version FROM wechat_identities WHERE app_id=$1 AND openid_hash=$2' +
              suffix,
            [this.appId, key],
          )
        : c.query<Identity>(
            'SELECT id,user_id,status,version FROM mobile_phone_identities WHERE phone_hash=$1' +
              suffix,
            [key],
          ))
    ).rows[0];
  }

  private async addIdentity(c: PoolClient, row: Challenge, key: string, userId: string) {
    if (row.method === 'WECHAT') {
      await c.query(
        'INSERT INTO wechat_identities(id,user_id,app_id,openid_hash) VALUES($1,$2,$3,$4)',
        [randomUUID(), userId, this.appId, key],
      );
    } else {
      await c.query(
        'INSERT INTO mobile_phone_identities(id,user_id,phone_hash,phone_last4) VALUES($1,$2,$3,$4)',
        [randomUUID(), userId, key, row.phone_last4],
      );
    }
  }

  async verify(cookie: string | undefined, raw: unknown, ip: string): Promise<MobileVerifyResult> {
    let claim: Awaited<ReturnType<MobileAuthService['claim']>>;
    try {
      claim = await this.claim(cookie, raw, ip);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw rejected();
      throw error;
    }
    const row = claim.challenge;
    try {
      const key = row.method === 'WECHAT' ? await this.exchanged(claim.code) : row.phone_hash!;
      return await this.transaction<MobileVerifyResult>(async (c) => {
        await this.configuration.guard?.(c);
        const actor = row.purpose !== 'LOGIN' ? await this.mobileActor(c, cookie) : null;
        // Identity advisory lock covers concurrent automatic registration of the same key.
        // User locks precede identity row locks to match account maintenance.
        if (!actor)
          await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
            `scb-mobile-identity:${row.method}:${row.method === 'WECHAT' ? this.appId : ''}:${key}`,
          ]);
        let identity = await this.identity(c, row.method, key);
        if (!actor && identity) await this.accountLock(c, identity.user_id);
        if (identity) identity = await this.identity(c, row.method, key, true);
        const attempt = await c.query(
          "SELECT id FROM mobile_auth_challenges WHERE id=$1 AND status='CLAIMED' AND expires_at>clock_timestamp() FOR UPDATE",
          [row.id],
        );
        if (
          !attempt.rowCount ||
          (actor && (actor.user.id !== row.user_id || actor.sessionId !== row.session_id))
        )
          throw rejected();
        this.enabled(row.method);
        const complete = () =>
          c.query("UPDATE mobile_auth_challenges SET status='COMPLETE' WHERE id=$1", [row.id]);

        if (row.purpose === 'LOGIN') {
          const policy = this.requirePolicy(row.agreement_version, row.agreement_digest);
          let user: DbUser;
          if (identity) {
            if (identity.status !== 'ACTIVE') throw identityRejected();
            const current = (
              await c.query<DbUser>(
                "SELECT * FROM users WHERE id=$1 AND status='ACTIVE' FOR SHARE",
                [identity.user_id],
              )
            ).rows[0];
            if (!current) throw identityRejected();
            // Never bypass a legacy administrator's temporary-password obligation.
            this.requirePasswordChanged(current);
            user = current;
          } else {
            if (!this.capabilities().canRegister)
              throw new ApiError(403, 'MOBILE_REGISTRATION_DISABLED', '当前尚未开放新用户注册');
            await assertRegistrationAllowed(c);
            user = (
              await c.query<DbUser>(
                'INSERT INTO users(id,display_name,email,password_hash) VALUES($1,$2,NULL,NULL) RETURNING *',
                [randomUUID(), '篮球爱好者'],
              )
            ).rows[0]!;
            await this.addIdentity(c, row, key, user.id);
            await this.audit(c, user.id, null, 'AUTH_MOBILE_REGISTER', 'user', user.id, {
              method: row.method,
            });
          }
          await c.query(
            `INSERT INTO mobile_policy_consents(user_id,version,digest,method)
              VALUES($1,$2,$3,$4) ON CONFLICT(user_id,version,digest) DO NOTHING`,
            [user.id, policy.version, policy.digest, row.method],
          );
          const session = await this.createSession(c, user.id);
          await complete();
          await this.audit(c, user.id, null, 'AUTH_MOBILE_LOGIN', 'session', session.id, {
            method: row.method,
          });
          return { kind: 'LOGIN', token: session.token, session: await this.sessionData(c, user) };
        }

        if (!actor) throw unauthenticated();
        if (row.purpose === 'REAUTH') {
          if (!identity || identity.user_id !== actor.user.id || identity.status !== 'ACTIVE')
            throw reauthRequired();
          const token = newSessionToken();
          await c.query(
            `INSERT INTO mobile_reauth_tokens(token_hash,user_id,session_id,action,method,credential_id,credential_version,expires_at)
              VALUES($1,$2,$3,$4,$5,$6,$7,statement_timestamp()+interval '5 minutes')`,
            [
              hashToken(token),
              actor.user.id,
              actor.sessionId,
              row.action,
              row.method,
              identity.id,
              identity.version,
            ],
          );
          await complete();
          return { kind: 'REAUTH', reauthToken: token };
        }
        // Explicit re-binding by the same authenticated owner is permitted only
        // after a fresh proof of another current credential. Anonymous login
        // via a revoked identity or reassignment to a different account is denied.
        if (identity && (identity.user_id !== actor.user.id || identity.status !== 'REVOKED'))
          throw identityRejected();
        const bound = await this.statusFor(c, actor.user.id);
        if (row.method === 'PHONE' ? bound.phoneBound : bound.wechatBound)
          throw new ApiError(409, 'MOBILE_ALREADY_BOUND', '当前账号已有该登录方式');
        if (identity) {
          if (row.method === 'WECHAT')
            await c.query(
              "UPDATE wechat_identities SET status='ACTIVE',version=version+1,updated_at=clock_timestamp(),revoked_at=NULL WHERE id=$1",
              [identity.id],
            );
          else
            await c.query(
              "UPDATE mobile_phone_identities SET status='ACTIVE',version=version+1,updated_at=clock_timestamp(),revoked_at=NULL WHERE id=$1",
              [identity.id],
            );
        } else await this.addIdentity(c, row, key, actor.user.id);
        await complete();
        await this.audit(c, actor.user.id, null, 'AUTH_MOBILE_BOUND', 'user', actor.user.id, {
          method: row.method,
        });
        return { kind: 'BIND', status: await this.statusFor(c, actor.user.id) };
      });
    } catch (error) {
      await this.fail(row.id);
      if ((error as { code?: string }).code === '23505') throw identityRejected();
      throw error;
    }
  }

  async unbind(cookie: string | undefined, raw: unknown, ip: string) {
    const body = objectInput(raw, ['method', 'reauthToken', 'consent']);
    if (
      !methods.includes(body.method as Method) ||
      body.consent !== true ||
      typeof body.reauthToken !== 'string' ||
      !statePattern.test(body.reauthToken)
    )
      invalid('请确认解绑并重新验证当前登录凭证');
    const method = body.method as Method;
    this.enabled(method);
    await this.rateLimit(`mobile-unbind-ip:${hashToken(ip)}`, 10, 900);
    return this.transaction(async (c) => {
      await this.configuration.guard?.(c);
      const actor = await this.mobileActor(c, cookie, true);
      const bound = await this.statusFor(c, actor.user.id);
      if (!bound.canUnbindPhone || !bound.canUnbindWechat)
        throw new ApiError(409, 'MOBILE_LAST_CREDENTIAL', '请保留至少一个可用的登录方式');
      // Prove possession of the remaining enabled method, not the credential being removed.
      const token = (
        await c.query<{ method: Method }>(
          'SELECT method FROM mobile_reauth_tokens WHERE token_hash=$1 AND user_id=$2 AND session_id=$3',
          [hashToken(body.reauthToken as string), actor.user.id, actor.sessionId],
        )
      ).rows[0];
      if (!token || token.method === method) throw reauthRequired();
      await consumeMobileReauth(c, actor, body.reauthToken as string, 'UNBIND');
      if (method === 'PHONE')
        await c.query(
          "UPDATE mobile_phone_identities SET status='REVOKED',version=version+1,updated_at=clock_timestamp(),revoked_at=clock_timestamp() WHERE user_id=$1 AND status='ACTIVE'",
          [actor.user.id],
        );
      else {
        await c.query(
          "UPDATE wechat_identities SET status='REVOKED',version=version+1,updated_at=clock_timestamp(),revoked_at=clock_timestamp() WHERE user_id=$1 AND app_id=$2 AND status='ACTIVE'",
          [actor.user.id, this.appId],
        );
        await revokeNotificationGrants(c, actor.user.id);
      }
      await c.query(
        'UPDATE sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL',
        [actor.user.id],
      );
      await this.audit(c, actor.user.id, null, 'AUTH_MOBILE_UNBOUND', 'user', actor.user.id, {
        method,
      });
      return { status: await this.statusFor(c, actor.user.id), loggedOut: true };
    });
  }
}
