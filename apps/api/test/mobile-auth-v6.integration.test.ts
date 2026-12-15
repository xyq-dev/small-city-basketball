import { createHmac } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SessionData } from '@small-city-basketball/contracts';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import type { MobileAuthOptions, MobileAuthStatus } from '../src/mobile-auth-service.js';
import { validateMobilePolicy } from '../src/mobile-policy.js';
import { hashToken } from '../src/security.js';
import {
  ORIGIN,
  RUN_ID,
  call,
  data,
  error,
  register,
  sessionCookie,
  setCookies,
  testDatabaseUrl,
} from './support.js';
import type { Api } from './support.js';

const url = testDatabaseUrl();
const path = '/v1/auth/mobile';
const key = Buffer.alloc(32, 17);
const policy = validateMobilePolicy({
  approved: true,
  version: 'mobile-v6-fixture',
  effectiveDate: '2020-01-01',
  operatorName: '隔离测试主体',
  contact: 'fixture-privacy@scb.invalid',
  terms: '仅用于本地隔离测试的合成服务协议文本。'.repeat(10),
  privacy: '仅用于本地隔离测试的合成隐私政策文本。'.repeat(10),
});
const agreement = { version: policy.version, digest: policy.digest, consent: true };
const config = {
  enabled: true,
  appId: 'wx0000000000000001',
  appSecret: 'SYNTHETIC_WECHAT_SECRET',
};
type Challenge = { challengeId: string; state: string; expiresAt: string };
type Method = 'WECHAT' | 'PHONE';
describe(
  'WXAUTH06 isolated PostgreSQL HTTP; injected transports only',
  { concurrent: false },
  () => {
    let api: Api;
    let serial = 0;
    let phoneSerial = 0;
    let sends = 0;
    const codeIdentity = new Map<string, string>();
    const sent = new Map<string, string>();
    const otp = (phone: string) => {
      const value = sent.get(phone);
      expect(value).toMatch(/^\d{6}$/);
      return value!;
    };
    const nextPhone = () =>
      '+86199' +
      String((parseInt(RUN_ID.slice(0, 8), 16) + ++phoneSerial) % 100000000).padStart(8, '0');
    const wxCode = (identity: string) => {
      const value = `v6_${RUN_ID}_${++serial}`;
      codeIdentity.set(value, identity);
      return value;
    };
    const mobileAuth: MobileAuthOptions = {
      wechatEnabled: true,
      phoneEnabled: true,
      registrationEnabled: true,
      policy,
      hmacKey: key,
      wechatConfiguration: config,
      exchange: {
        async exchange(code) {
          const openid = codeIdentity.get(code);
          if (!openid) throw new Error('Synthetic exchange rejected');
          return { appId: config.appId, openid };
        },
      },
      sms: {
        async send(phone, code) {
          sends++;
          sent.set(phone, code);
        },
      },
      smsHourlyLimit: 1000,
    };
    const options = {
      databaseUrl: url,
      appOrigin: ORIGIN,
      registrationEnabled: true,
      mobileAuth,
    };
    beforeAll(async () => {
      const pool = new Pool({ connectionString: url });
      try {
        await migrate(pool);
      } finally {
        await pool.end();
      }
      api = await createApi(options);
      await register(api, 'mobile-v6-owner');
    });
    afterAll(async () => {
      if (api) {
        await api.app.close();
        await api.pool.end();
      }
    });
    const challenge = async (
      method: Method,
      purpose: 'LOGIN' | 'BIND' | 'REAUTH' = 'LOGIN',
      extra: Record<string, unknown> = {},
      cookie?: string,
      instance = api,
    ) =>
      data<Challenge>(
        await call(instance, 'post', path + '/challenges', {
          cookie,
          body: {
            method,
            purpose,
            consent: true,
            ...(purpose === 'LOGIN' ? { agreement } : {}),
            ...extra,
          },
        }),
      );
    const verify = (attempt: Challenge, code: string, cookie?: string, instance = api) =>
      call(instance, 'post', path + '/verify', {
        cookie,
        body: { challengeId: attempt.challengeId, state: attempt.state, code },
      });
    const wxLogin = async (identity: string) => {
      const response = await verify(await challenge('WECHAT'), wxCode(identity));
      return {
        session: data<{ session: SessionData }>(response).session,
        cookie: sessionCookie(response),
      };
    };
    const reauth = async (cookie: string, identity: string, action: string) =>
      data<{ reauthToken: string }>(
        await verify(
          await challenge('WECHAT', 'REAUTH', { action }, cookie),
          wxCode(identity),
          cookie,
        ),
      ).reauthToken;
    const phoneHash = (phone: string) =>
      createHmac('sha256', key).update(`phone\0${phone}`).digest('hex');

    test('default disabled capability neither claims a policy nor sends SMS; missing/stale consent rejected', async () => {
      const closed = await createApi({
        ...options,
        mobileAuth: { ...mobileAuth, policy: null },
      });
      try {
        expect(data(await call(closed, 'get', path + '/capabilities'))).toEqual({
          wechatLogin: false,
          phoneLogin: false,
          canRegister: false,
          agreement: null,
        });
        const before = sends;
        error(
          await call(closed, 'post', path + '/challenges', {
            body: {
              consent: true,
              method: 'PHONE',
              purpose: 'LOGIN',
              phone: nextPhone(),
              agreement,
            },
          }),
          503,
        );
        for (const input of [
          undefined,
          { ...agreement, digest: 'a'.repeat(64) },
          { ...agreement, consent: false },
        ]) {
          const response = await call(api, 'post', path + '/challenges', {
            body: {
              consent: true,
              method: 'PHONE',
              purpose: 'LOGIN',
              phone: nextPhone(),
              agreement: input,
            },
          });
          expect(response.status).toBe(input?.digest === 'a'.repeat(64) ? 409 : 422);
        }
        expect(sends).toBe(before);
      } finally {
        await closed.app.close();
        await closed.pool.end();
      }
    });

    test('concurrent first WeChat login creates exactly one passwordless personal account and one consent; provider code replay denied', async () => {
      const identity = 'mobile_concurrent_' + RUN_ID;
      const attempts = await Promise.all([challenge('WECHAT'), challenge('WECHAT')]);
      const codes = [wxCode(identity), wxCode(identity)];
      const replies = await Promise.all(attempts.map((a, index) => verify(a, codes[index]!)));
      const sessions = replies.map((response) => data<{ session: SessionData }>(response).session);
      expect(sessions[0]?.user.id).toEqual(sessions[1]?.user.id);
      expect(sessions[0]?.user.email).toBeNull();
      expect(sessions[0]?.organizations).toEqual([]);
      expect(sessions[0]?.teamContexts).toEqual([]);
      expect(sessions[0]?.platformOperator).not.toBe(true);
      const id = sessions[0]!.user.id;
      expect(
        (await api.pool.query('SELECT email,password_hash FROM users WHERE id=$1', [id])).rows[0],
      ).toEqual({ email: null, password_hash: null });
      expect(
        (
          await api.pool.query(
            'SELECT version,digest,method FROM mobile_policy_consents WHERE user_id=$1',
            [id],
          )
        ).rows,
      ).toEqual([{ version: policy.version, digest: policy.digest, method: 'WECHAT' }]);
      error(await verify(attempts[0]!, codes[0]!), 409);
      error(await verify(await challenge('WECHAT'), codes[0]!), 409);
      expect(
        (
          await api.pool.query(
            'SELECT count(*)::int AS n FROM wechat_identities WHERE app_id=$1 AND openid_hash=$2',
            [config.appId, hashToken(config.appId + '\n' + identity)],
          )
        ).rows[0]?.n,
      ).toBe(1);
    });

    test('registration gate cannot be bypassed by an unbound verified WeChat identity', async () => {
      const closed = await createApi({
        ...options,
        mobileAuth: { ...mobileAuth, registrationEnabled: false },
      });
      try {
        const cap = data<{ canRegister: boolean }>(
          await call(closed, 'get', path + '/capabilities'),
        );
        expect(cap.canRegister).toBe(false);
        const attempt = await challenge('WECHAT', 'LOGIN', {}, undefined, closed);
        error(await verify(attempt, wxCode('gate_' + RUN_ID), undefined, closed), 403);
        error(await verify(attempt, wxCode('gate_' + RUN_ID), undefined, closed), 409);
      } finally {
        await closed.app.close();
        await closed.pool.end();
      }
    });

    test('phone code is independent of WX; failed proof consumes attempts, plaintext never stored or returned', async () => {
      const phone = nextPhone();
      const attempt = await challenge('PHONE', 'LOGIN', { phone });
      const correct = otp(phone);
      expect(JSON.stringify(attempt)).not.toContain(correct);
      const wrong = correct === '000000' ? '000001' : '000000';
      for (let index = 0; index < 5; index++) error(await verify(attempt, wrong), 422);
      error(await verify(attempt, correct), 409);
      const persisted = (
        await api.pool.query('SELECT * FROM mobile_auth_challenges WHERE id=$1', [
          attempt.challengeId,
        ])
      ).rows[0];
      expect(persisted).toMatchObject({
        attempts: 5,
        status: 'FAILED',
        phone_hash: phoneHash(phone),
      });
      expect(persisted.otp_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(persisted)).not.toContain(phone);
      expect(persisted.otp_hash).not.toBe(correct);
      const another = nextPhone();
      const correctAttempt = await challenge('PHONE', 'LOGIN', { phone: another });
      const response = await verify(correctAttempt, otp(another));
      const session = data<{ session: SessionData }>(response).session;
      expect(session.user.email).toBeNull();
      const cookie = sessionCookie(response);
      const status = data<MobileAuthStatus>(await call(api, 'get', path + '/status', { cookie }));
      expect(status).toMatchObject({
        phoneBound: true,
        wechatBound: false,
        phoneMasked: '+86 *******' + another.slice(-4),
        canUnbindPhone: false,
      });
      expect(
        (
          await api.pool.query(
            'SELECT phone_hash,phone_last4 FROM mobile_phone_identities WHERE user_id=$1',
            [session.user.id],
          )
        ).rows[0],
      ).toEqual({ phone_hash: phoneHash(another), phone_last4: another.slice(-4) });
      error(await verify(correctAttempt, otp(another)), 409);
    });

    test('purpose-bound step-up permits binding but denies mismatched sessions and removing last credential', async () => {
      const wx = 'binding_' + RUN_ID;
      const account = await wxLogin(wx);
      const other = await wxLogin('other_' + RUN_ID);
      const phone = nextPhone();
      const proof = await reauth(account.cookie, wx, 'BIND');
      // A valid proof is scoped to actor, session, action and active credential.
      error(
        await call(api, 'post', path + '/unbind', {
          cookie: account.cookie,
          body: { method: 'WECHAT', reauthToken: proof, consent: true },
        }),
        409,
      );
      const attempt = await challenge(
        'PHONE',
        'BIND',
        { phone, reauthToken: proof },
        account.cookie,
      );
      error(await verify(attempt, otp(phone), other.cookie), 409);
      const bound = data<{ status: MobileAuthStatus }>(
        await verify(attempt, otp(phone), account.cookie),
      );
      expect(bound.status).toMatchObject({
        phoneBound: true,
        wechatBound: true,
        canUnbindPhone: true,
        canUnbindWechat: true,
      });
      const remove = await reauth(account.cookie, wx, 'UNBIND');
      const response = await call(api, 'post', path + '/unbind', {
        cookie: account.cookie,
        body: { method: 'PHONE', reauthToken: remove, consent: true },
      });
      expect(data<{ status: MobileAuthStatus; loggedOut: boolean }>(response)).toMatchObject({
        loggedOut: true,
        status: {
          phoneBound: false,
          wechatBound: true,
          canUnbindPhone: false,
          canUnbindWechat: false,
        },
      });
      expect(setCookies(response)[0]).toContain('Max-Age=0');
      error(await call(api, 'get', path + '/status', { cookie: account.cookie }), 401);
      const relogged = await wxLogin(wx);
      expect(relogged.session.user.id).toBe(account.session.user.id);
      const lastProof = await reauth(relogged.cookie, wx, 'UNBIND');
      error(
        await call(api, 'post', path + '/unbind', {
          cookie: relogged.cookie,
          body: { method: 'WECHAT', reauthToken: lastProof, consent: true },
        }),
        409,
      );
      expect(
        (
          await api.pool.query(
            'SELECT user_id,status FROM mobile_phone_identities WHERE phone_hash=$1',
            [phoneHash(phone)],
          )
        ).rows[0],
      ).toEqual({ user_id: account.session.user.id, status: 'REVOKED' });
    });

    test('changing the HMAC key is refused before serving any phone auth', async () => {
      await expect(
        createApi({ ...options, mobileAuth: { ...mobileAuth, hmacKey: Buffer.alloc(32, 18) } }),
      ).rejects.toThrow('Mobile authentication key mismatch');
    });
  },
);
