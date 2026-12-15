import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AccountClosureService } from '../src/account-closure-service.js';
import { ACCOUNT_CLOSURE_DOMAINS } from '../src/account-closure-domain.js';
import { migrate } from '../src/database/migrate.js';
import { bootstrapOwner } from '../src/bootstrap-owner.js';
import { hashToken, newSessionToken } from '../src/security.js';
import type { MobileReauthAction } from '../src/mobile-reauth.js';
import { ORIGIN, testDatabaseUrl } from './support.js';

const databaseUrl = testDatabaseUrl();
describe('WXAUTH06 PostgreSQL mobile closure / exact one-use proof', { concurrent: false }, () => {
  let pool: Pool;
  let service: AccountClosureService;

  // These fixtures exercise the actual migration, row guards, session fence
  // and core closure writes without invoking any external provider. Cross-domain
  // closure hooks continue to have their own real-DB integration suites.
  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    await migrate(pool);
    if (
      !(await pool.query('SELECT initialized_at FROM first_run_setup WHERE singleton=true')).rows[0]
        ?.initialized_at
    ) {
      await bootstrapOwner(pool, {
        email: 'mobile-fixture-owner-' + randomUUID() + '@example.test',
        password: 'Synthetic-Migration-Owner-Aa-2026',
        displayName: '合成初始负责人',
        organizationName: '合成初始赛事组织',
      });
    }
    service = new AccountClosureService(
      pool,
      { databaseUrl, appOrigin: ORIGIN },
      {
        enabled: true,
        autoDispatch: false,
        hooks: {
          domains: ACCOUNT_CLOSURE_DOMAINS,
          lockAndInspect: async () => [],
          revoke: async () => {},
        },
      },
    );
  }, 120000);
  afterAll(async () => {
    await pool?.end();
  });

  async function mobileUser() {
    const id = randomUUID(),
      phoneId = randomUUID(),
      wechatId = randomUUID(),
      sessionId = randomUUID(),
      sessionToken = newSessionToken();
    await pool.query("INSERT INTO users(id,display_name) VALUES($1,'合成移动端注销账号')", [id]);
    await pool.query(
      `INSERT INTO sessions(id,user_id,token_hash,created_at,expires_at)
       VALUES($1,$2,$3,clock_timestamp()-interval '15 minutes',clock_timestamp()+interval '15 minutes')`,
      [sessionId, id, hashToken(sessionToken)],
    );
    await pool.query(
      `INSERT INTO mobile_phone_identities(id,user_id,phone_hash,phone_last4)
       VALUES($1,$2,$3,'0000')`,
      [phoneId, id, hashToken(randomUUID())],
    );
    await pool.query(
      'INSERT INTO wechat_identities(id,user_id,app_id,openid_hash) VALUES($1,$2,$3,$4)',
      [wechatId, id, 'wx0123456789abcdef', hashToken(randomUUID())],
    );
    return { id, phoneId, wechatId, sessionId, cookie: `scb.sid=${sessionToken}` };
  }
  type MobileUser = Awaited<ReturnType<typeof mobileUser>>;
  async function proof(
    user: MobileUser,
    options: {
      action?: MobileReauthAction;
      method?: 'WECHAT' | 'PHONE';
      version?: number;
      expired?: boolean;
    } = {},
  ) {
    const token = newSessionToken();
    const method = options.method ?? 'PHONE';
    await pool.query(
      `INSERT INTO mobile_reauth_tokens(token_hash,user_id,session_id,action,method,credential_id,credential_version,created_at,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,
         CASE WHEN $8 THEN clock_timestamp()-interval '6 minutes' ELSE clock_timestamp() END,
         CASE WHEN $8 THEN clock_timestamp()-interval '2 minutes' ELSE clock_timestamp()+interval '4 minutes' END)`,
      [
        hashToken(token),
        user.id,
        user.sessionId,
        options.action ?? 'CLOSE_REQUEST',
        method,
        method === 'PHONE' ? user.phoneId : user.wechatId,
        options.version ?? 1,
        options.expired ?? false,
      ],
    );
    return token;
  }
  const invalidProof = { status: 409, code: 'MOBILE_REAUTH_REQUIRED' };

  test('rejects expired, other-account, wrong action/session and stale identity version without consuming proof', async () => {
    const u = await mobileUser();
    const other = await mobileUser();
    const anotherSessionId = randomUUID();
    await pool.query(
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '10 minutes')",
      [anotherSessionId, u.id, hashToken(newSessionToken())],
    );
    for (const token of [
      await proof(u, { expired: true }),
      await proof(other),
      await proof(u, { action: 'BIND' }),
      await proof({ ...u, sessionId: anotherSessionId }),
      await proof(u, { version: 2 }),
    ]) {
      await expect(
        service.request(u.cookie, { clientRequestId: randomUUID(), reauthToken: token }),
      ).rejects.toMatchObject(invalidProof);
      expect(
        (
          await pool.query('SELECT consumed_at FROM mobile_reauth_tokens WHERE token_hash=$1', [
            hashToken(token),
          ])
        ).rows[0]?.consumed_at,
      ).toBeNull();
    }
  });

  test('one proof wins only once under concurrency; retry and cancel require fresh purposeful proof', async () => {
    const u = await mobileUser();
    const token = await proof(u);
    const input = { clientRequestId: randomUUID(), coolingOffDays: 7, reauthToken: token };
    const results = await Promise.allSettled([
      service.request(u.cookie, input),
      service.request(u.cookie, input),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toEqual([
      expect.objectContaining({ reason: expect.objectContaining(invalidProof) }),
    ]);
    const r = await service.request(u.cookie, { ...input, reauthToken: await proof(u) });
    expect(r.status).toBe('PENDING');
    expect(
      (await pool.query('SELECT id FROM account_closure_requests WHERE user_id=$1', [u.id]))
        .rowCount,
    ).toBe(1);
    const cancel = {
      clientRequestId: randomUUID(),
      requestId: r.id,
      expectedVersion: r.version,
      reauthToken: await proof(u, { action: 'CLOSE_CANCEL', method: 'WECHAT' }),
    };
    expect((await service.cancel(u.cookie, cancel)).status).toBe('CANCELLED');
    await expect(service.cancel(u.cookie, cancel)).rejects.toMatchObject(invalidProof);
    expect(
      (
        await service.cancel(u.cookie, {
          ...cancel,
          reauthToken: await proof(u, { action: 'CLOSE_CANCEL' }),
        })
      ).status,
    ).toBe('CANCELLED');
  });

  test('phone identity change invalidates a delayed closure even when authorized through WeChat', async () => {
    const u = await mobileUser();
    const request = await service.request(u.cookie, {
      clientRequestId: randomUUID(),
      coolingOffDays: 7,
      reauthToken: await proof(u, { method: 'WECHAT' }),
    });
    await pool.query(
      "UPDATE mobile_phone_identities SET status='REVOKED',version=version+1,revoked_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$1",
      [u.phoneId],
    );
    expect(await service.processOne(request.id)).toBe('EXPIRED_AUTH');
    await expect(
      service.request(u.cookie, {
        clientRequestId: randomUUID(),
        reauthToken: await proof(u),
      }),
    ).rejects.toMatchObject(invalidProof);
  });

  test('finalization retains a mobile tombstone without inventing email/password; revokes all proofs and identities', async () => {
    const u = await mobileUser();
    const nextToken = await proof(u, { action: 'BIND', method: 'WECHAT' });
    const challenge = randomUUID();
    await pool.query(
      `INSERT INTO mobile_auth_challenges(id,method,purpose,action,user_id,session_id,state_hash,expires_at)
       VALUES($1,'WECHAT','REAUTH','CLOSE_CANCEL',$2,$3,$4,clock_timestamp()+interval '5 minutes')`,
      [challenge, u.id, u.sessionId, hashToken(randomUUID())],
    );
    const r = await service.request(u.cookie, {
      clientRequestId: randomUUID(),
      reauthToken: await proof(u),
    });
    expect(await service.processOne(r.id)).toBe('CLOSED');
    const user = (
      await pool.query('SELECT status,email,password_hash FROM users WHERE id=$1', [u.id])
    ).rows[0];
    expect(user).toEqual({ status: 'DISABLED', email: null, password_hash: null });
    expect(
      (await pool.query('SELECT status FROM mobile_phone_identities WHERE id=$1', [u.phoneId]))
        .rows[0]?.status,
    ).toBe('REVOKED');
    expect(
      (await pool.query('SELECT status FROM wechat_identities WHERE id=$1', [u.wechatId])).rows[0]
        ?.status,
    ).toBe('REVOKED');
    expect(
      (await pool.query('SELECT status FROM mobile_auth_challenges WHERE id=$1', [challenge]))
        .rows[0]?.status,
    ).toBe('FAILED');
    expect(
      (
        await pool.query('SELECT consumed_at FROM mobile_reauth_tokens WHERE token_hash=$1', [
          hashToken(nextToken),
        ])
      ).rows[0]?.consumed_at,
    ).not.toBeNull();
    expect(
      (await pool.query('SELECT user_id FROM account_closure_tombstones WHERE user_id=$1', [u.id]))
        .rowCount,
    ).toBe(1);
    await expect(service.workspace(u.cookie)).rejects.toMatchObject({ status: 401 });
    await expect(
      pool.query("UPDATE users SET status='ACTIVE' WHERE id=$1", [u.id]),
    ).rejects.toMatchObject({
      code: '23514',
    });
  });
});
