import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { SessionData } from '@small-city-basketball/contracts';
import type { WechatChallengeData } from '../../../packages/contracts/wechat.js';
import type { AccountMail } from '../src/account-mail-provider.js';
import { createApi } from '../src/app.js';
import { migrate } from '../src/database/migrate.js';
import { maintainAccount } from '../src/account-maintenance.js';
import { AccountRecoveryService } from '../src/account-recovery-service.js';
import { SCB_ACCOUNT_RECOVERY } from '../src/account-recovery-controller.js';
import { hashPassword, verifyPassword } from '../src/security.js';
import { ORIGIN, RUN_ID, call, data, error, sessionCookie, testDatabaseUrl } from './support.js';
import type { Api } from './support.js';

const databaseUrl = testDatabaseUrl();
const original = 'AUTH01 synthetic original password';
const temporary = 'AUTH01 synthetic temporary password';
// Six letters alone satisfy the current mixed-case policy; no digit or symbol is required.
const replacement = 'Abcdef';
const appId = 'wx0000000000000001';
const mailbox: AccountMail[] = [];
let api: Api;

describe('AUTH01 restricted authentication and first password change', () => {
  beforeAll(async () => {
    const pool = new Pool({ connectionString: databaseUrl });
    try {
      await migrate(pool);
    } finally {
      await pool.end();
    }
    api = await createApi({
      databaseUrl,
      appOrigin: ORIGIN,
      backgroundWorkersEnabled: false,
      accountClosure: { enabled: true, autoDispatch: false },
      accountRecovery: {
        encryptionKey: Buffer.alloc(32, 0x22).toString('base64'),
        autoDispatch: false,
        provider: {
          async send(id, mail) {
            mailbox.push(structuredClone(mail));
            return { state: 'ACCEPTED', providerId: id };
          },
        },
      },
      wechat: {
        configuration: { enabled: true, appId, appSecret: 'AUTH01_SYNTHETIC_SECRET' },
        exchange: {
          async exchange(code) {
            return { appId, openid: `auth01_synthetic_openid_${code.slice(1)}` };
          },
        },
      },
    });
  }, 120000);

  afterAll(async () => {
    if (api) {
      await api.app.close();
      await api.pool.end();
    }
  });

  async function seed(label: string) {
    const user = {
      id: randomUUID(),
      orgId: randomUUID(),
      email: `auth01-${label}-${RUN_ID}@example.test`,
      alias: `a${randomUUID().replaceAll('-', '').slice(0, 20)}`,
    };
    await api.pool.query(
      'INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)',
      [user.id, user.email, '合成首次改密账号', await hashPassword(original)],
    );
    await api.pool.query('INSERT INTO organizations(id,name) VALUES($1,$2)', [
      user.orgId,
      '合成首次改密机构',
    ]);
    await api.pool.query(
      "INSERT INTO organization_memberships(org_id,user_id,role) VALUES($1,$2,'ORG_OWNER')",
      [user.orgId, user.id],
    );
    return user;
  }

  async function requireChange(user: Awaited<ReturnType<typeof seed>>) {
    return maintainAccount(api.pool, {
      email: user.email,
      loginName: user.alias,
      password: temporary,
      reason: '合成首次改密验收',
      requirePasswordChange: true,
    });
  }

  const login = (email: string, password: string) =>
    call(api, 'post', '/v1/auth/login', { body: { email, password } });
  const change = (cookie: string, newPassword = replacement, currentPassword = temporary) =>
    call(api, 'post', '/v1/auth/change-password', {
      cookie,
      body: { currentPassword, newPassword, confirmPassword: newPassword },
    });

  test('maintenance retains identity and restricts both email and alias sessions before any business data', async () => {
    const user = await seed('restriction');
    const old = sessionCookie(await login(user.email, original));
    await api.pool.query(
      "INSERT INTO platform_operators(user_id,status,maintenance_actor_id,reason) VALUES($1,'ACTIVE',$2,'合成权限验收记录')",
      [user.id, randomUUID()],
    );
    await requireChange(user);
    error(await call(api, 'get', '/v1/auth/session', { cookie: old }), 401);
    for (const identifier of [user.email, user.alias]) {
      const response = await login(identifier, temporary);
      const session = data<SessionData>(response);
      expect(session).toEqual({
        user: { id: user.id, email: user.email, displayName: '合成首次改密账号' },
        organizations: [],
        teamContexts: [],
        passwordChangeRequired: true,
      });
      const cookie = sessionCookie(response);
      expect(data(await call(api, 'get', '/v1/auth/session', { cookie }))).toEqual(session);
      for (const path of [
        `/v1/orgs/${user.orgId}/events`,
        `/v1/orgs/${user.orgId}/seasons`,
        `/v1/orgs/${user.orgId}/local-services/bookings`,
        '/v1/auth/wechat/binding',
        '/v1/account-closure/me',
        '/v1/account-recovery/me',
      ]) {
        const blocked = await call(api, 'get', path, { cookie });
        error(blocked, 403);
        expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
      }
      const closure = await call(api, 'post', '/v1/account-closure/requests', {
        cookie,
        body: { clientRequestId: randomUUID(), password: temporary, coolingOffDays: 7 },
      });
      error(closure, 403);
      expect(closure.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    }
    expect(
      (
        await api.pool.query('SELECT role FROM organization_memberships WHERE user_id=$1', [
          user.id,
        ])
      ).rows,
    ).toEqual([{ role: 'ORG_OWNER' }]);
    expect(
      (await api.pool.query('SELECT 1 FROM account_closure_requests WHERE user_id=$1', [user.id]))
        .rowCount,
    ).toBe(0);
  }, 60000);

  test('invalid changes preserve restriction, credential and session; success consumes it atomically', async () => {
    const user = await seed('change');
    await requireChange(user);
    const cookie = sessionCookie(await login(user.alias, temporary));
    const before = (await api.pool.query('SELECT password_hash FROM users WHERE id=$1', [user.id]))
      .rows[0].password_hash;
    error(await change(cookie, replacement, 'AUTH01 wrong synthetic password'), 422);
    for (const invalid of ['Abcde', 'abcdef', 'ABCDEF', '123456', 'Ab' + '🔒'.repeat(127)])
      error(await change(cookie, invalid), 422);
    error(await change(cookie, temporary), 422);
    error(
      await call(api, 'post', '/v1/auth/change-password', {
        cookie,
        body: { currentPassword: temporary, newPassword: replacement, confirmPassword: original },
      }),
      422,
    );
    expect(
      (
        await api.pool.query(
          'SELECT password_hash,password_change_required FROM users WHERE id=$1',
          [user.id],
        )
      ).rows[0],
    ).toEqual({ password_hash: before, password_change_required: true });
    expect(
      data<SessionData>(await call(api, 'get', '/v1/auth/session', { cookie }))
        .passwordChangeRequired,
    ).toBe(true);
    data(await change(cookie));
    error(await call(api, 'get', '/v1/auth/session', { cookie }), 401);
    error(await login(user.alias, temporary), 401);
    const changed = (await api.pool.query('SELECT * FROM users WHERE id=$1', [user.id])).rows[0];
    expect(changed.password_change_required).toBe(false);
    expect(await verifyPassword(replacement, changed.password_hash)).toBe(true);
    for (const identifier of [user.alias, user.email]) {
      const response = await login(identifier, replacement);
      const session = data<SessionData>(response);
      expect(session.passwordChangeRequired).toBeUndefined();
      expect(session.user.id).toBe(user.id);
      expect(session.organizations).toEqual([
        { id: user.orgId, name: '合成首次改密机构', role: 'ORG_OWNER' },
      ]);
      data(
        await call(api, 'get', `/v1/orgs/${user.orgId}/seasons`, {
          cookie: sessionCookie(response),
        }),
      );
    }
  }, 60000);

  test('concurrent first changes settle once and revoke all restricted sessions', async () => {
    const user = await seed('race');
    await requireChange(user);
    const cookies = await Promise.all([
      login(user.email, temporary),
      login(user.alias, temporary),
    ]).then((rs) => rs.map(sessionCookie));
    const alternatives = [replacement + ' A', replacement + ' B'];
    const responses = await Promise.all(
      cookies.map((cookie, i) => change(cookie, alternatives[i])),
    );
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => [401, 409].includes(r.status))).toHaveLength(1);
    for (const cookie of cookies)
      error(await call(api, 'get', '/v1/auth/session', { cookie }), 401);
    const winning = alternatives[responses.findIndex((r) => r.status === 200)];
    expect(
      data<SessionData>(await login(user.alias, winning!)).passwordChangeRequired,
    ).toBeUndefined();
  }, 60000);

  test('an unchanged account remains ordinary and restricted logout never removes the requirement', async () => {
    const ordinary = await seed('ordinary');
    const response = await login(ordinary.email, original);
    expect(data<SessionData>(response).passwordChangeRequired).toBeUndefined();
    data(
      await call(api, 'get', `/v1/orgs/${ordinary.orgId}/events`, {
        cookie: sessionCookie(response),
      }),
    );
    await requireChange(ordinary);
    const cookie = sessionCookie(await login(ordinary.alias, temporary));
    data(await call(api, 'post', '/v1/auth/logout', { cookie }));
    error(await call(api, 'get', '/v1/auth/session', { cookie }), 401);
    expect(data<SessionData>(await login(ordinary.email, temporary)).passwordChangeRequired).toBe(
      true,
    );
  }, 60000);

  test('bound synthetic Wechat login also returns a restricted session and cannot bypass the API gate', async () => {
    const user = await seed('wechat');
    const cookie = sessionCookie(await login(user.email, original));
    const bindAttempt = data<WechatChallengeData>(
      await call(api, 'post', '/v1/auth/wechat/challenges', {
        cookie,
        body: { purpose: 'BIND', consent: true, password: original },
      }),
    );
    const code = randomUUID().replaceAll('-', '');
    data(
      await call(api, 'post', '/v1/auth/wechat/bind', {
        cookie,
        body: {
          challengeId: bindAttempt.challengeId,
          state: bindAttempt.state,
          code: `b${code}`,
          consent: true,
        },
      }),
    );
    await requireChange(user);
    const attempt = data<WechatChallengeData>(
      await call(api, 'post', '/v1/auth/wechat/challenges', {
        body: { purpose: 'LOGIN', consent: true },
      }),
    );
    const loggedIn = await call(api, 'post', '/v1/auth/wechat/login', {
      body: {
        challengeId: attempt.challengeId,
        state: attempt.state,
        code: `l${code}`,
        consent: true,
      },
    });
    expect(data<SessionData>(loggedIn).passwordChangeRequired).toBe(true);
    const blocked = await call(api, 'get', `/v1/orgs/${user.orgId}/events`, {
      cookie: sessionCookie(loggedIn),
    });
    error(blocked, 403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  }, 60000);

  test('recovery cannot reuse the temporary password to clear the requirement', async () => {
    const user = await seed('recovery');
    await requireChange(user);
    data(
      await call(api, 'post', '/v1/account-recovery/reset-requests', {
        body: { clientRequestId: randomUUID(), email: user.email },
      }),
    );
    await api.app.get<AccountRecoveryService>(SCB_ACCOUNT_RECOVERY).drain();
    const mail = mailbox.findLast((m) => m.to === user.email);
    const token = mail?.text.split('\n').find((line) => /^[A-Za-z0-9_-]{43}$/.test(line));
    expect(token).toBeDefined();
    const same = await call(api, 'post', '/v1/account-recovery/consume', {
      body: { clientRequestId: randomUUID(), token, newPassword: temporary },
    });
    error(same, 422);
    expect(same.body.error.code).toBe('PASSWORD_REUSE_NOT_ALLOWED');
    expect(
      (await api.pool.query('SELECT password_change_required FROM users WHERE id=$1', [user.id]))
        .rows[0].password_change_required,
    ).toBe(true);
    data(
      await call(api, 'post', '/v1/account-recovery/consume', {
        body: { clientRequestId: randomUUID(), token, newPassword: replacement },
      }),
    );
    expect(
      data<SessionData>(await login(user.alias, replacement)).passwordChangeRequired,
    ).toBeUndefined();
  }, 60000);
});
