import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { migrate } from '../src/database/migrate.js';
import { bootstrapOwner } from '../src/bootstrap-owner.js';
import { hashToken } from '../src/security.js';
import { testDatabaseUrl } from './support.js';

const databaseUrl = testDatabaseUrl();

describe('WXAUTH06 mobile-only account schema and immutable authorization receipts', () => {
  let pool: Pool;
  const mobile = randomUUID();
  const other = randomUUID();
  const session = randomUUID();
  const phoneId = randomUUID();
  const phoneHash = hashToken(randomUUID());
  const user = (id: string) =>
    pool.query('INSERT INTO users(id,display_name,email,password_hash) VALUES($1,$2,NULL,NULL)', [
      id,
      '合成手机账号',
    ]);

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
    await user(mobile);
    await user(other);
    await pool.query(
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '1 hour')",
      [session, mobile, hashToken(randomUUID())],
    );
  }, 90000);

  afterAll(async () => {
    await pool?.end();
  });

  test('mobile-only user has genuinely absent credentials; half credential and forced-password aliases fail', async () => {
    const row = (
      await pool.query(
        'SELECT email,password_hash,email_verified_at,login_name,password_change_required FROM users WHERE id=$1',
        [mobile],
      )
    ).rows[0];
    expect(row).toEqual({
      email: null,
      password_hash: null,
      email_verified_at: null,
      login_name: null,
      password_change_required: false,
    });
    await expect(
      pool.query('UPDATE users SET email=$2 WHERE id=$1', [
        mobile,
        `synthetic-${randomUUID()}@example.test`,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query("UPDATE users SET login_name='mobile_alias' WHERE id=$1", [mobile]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('UPDATE users SET password_change_required=true WHERE id=$1', [mobile]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  test('phone ownership cannot transfer or be recycled even after revocation', async () => {
    await pool.query(
      'INSERT INTO mobile_phone_identities(id,user_id,phone_hash,phone_last4) VALUES($1,$2,$3,$4)',
      [phoneId, mobile, phoneHash, '0123'],
    );
    await expect(
      pool.query(
        'INSERT INTO mobile_phone_identities(id,user_id,phone_hash,phone_last4) VALUES($1,$2,$3,$4)',
        [randomUUID(), other, phoneHash, '0123'],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        "UPDATE mobile_phone_identities SET user_id=$2,status='REVOKED',version=version+1,revoked_at=clock_timestamp() WHERE id=$1",
        [phoneId, other],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await pool.query(
      "UPDATE mobile_phone_identities SET status='REVOKED',version=version+1,updated_at=clock_timestamp(),revoked_at=clock_timestamp() WHERE id=$1",
      [phoneId],
    );
    await expect(
      pool.query('DELETE FROM mobile_phone_identities WHERE id=$1', [phoneId]),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        'INSERT INTO mobile_phone_identities(id,user_id,phone_hash,phone_last4) VALUES($1,$2,$3,$4)',
        [randomUUID(), other, phoneHash, '0123'],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  test('phone challenge accepts one claim, rejects reopening and cross-owner session references', async () => {
    const challengeId = randomUUID();
    const insert = (id: string, owner: string) =>
      pool.query(
        `INSERT INTO mobile_auth_challenges(id,method,purpose,action,user_id,session_id,state_hash,phone_hash,phone_last4,otp_hash,expires_at)
         VALUES($1,'PHONE','REAUTH','BIND',$2,$3,$4,$5,'0123',$6,statement_timestamp()+interval '5 minutes')`,
        [id, owner, session, hashToken(randomUUID()), phoneHash, hashToken(randomUUID())],
      );
    await expect(insert(randomUUID(), other)).rejects.toMatchObject({ code: '23503' });
    await insert(challengeId, mobile);
    await pool.query(
      "UPDATE mobile_auth_challenges SET status='PENDING',attempts=attempts+1 WHERE id=$1",
      [challengeId],
    );
    await pool.query(
      "UPDATE mobile_auth_challenges SET status='CLAIMED',attempts=attempts+1 WHERE id=$1",
      [challengeId],
    );
    await expect(
      pool.query("UPDATE mobile_auth_challenges SET status='PENDING' WHERE id=$1", [challengeId]),
    ).rejects.toMatchObject({ code: '23514' });
    await pool.query("UPDATE mobile_auth_challenges SET status='COMPLETE' WHERE id=$1", [
      challengeId,
    ]);
    await expect(
      pool.query("UPDATE mobile_auth_challenges SET status='CLAIMED' WHERE id=$1", [challengeId]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  test('policy acceptance cannot be edited and step-up tokens cannot be consumed twice', async () => {
    const digest = hashToken(randomUUID());
    await pool.query(
      "INSERT INTO mobile_policy_consents(user_id,version,digest,method) VALUES($1,'test-1',$2,'PHONE')",
      [mobile, digest],
    );
    await expect(
      pool.query("UPDATE mobile_policy_consents SET method='WECHAT' WHERE user_id=$1", [mobile]),
    ).rejects.toThrow();
    const token = hashToken(randomUUID());
    await pool.query(
      `INSERT INTO mobile_reauth_tokens(token_hash,user_id,session_id,action,method,credential_id,credential_version,expires_at)
       VALUES($1,$2,$3,'CLOSE_REQUEST','PHONE',$4,1,statement_timestamp()+interval '5 minutes')`,
      [token, mobile, session, phoneId],
    );
    await pool.query(
      'UPDATE mobile_reauth_tokens SET consumed_at=clock_timestamp() WHERE token_hash=$1',
      [token],
    );
    await expect(
      pool.query('UPDATE mobile_reauth_tokens SET consumed_at=NULL WHERE token_hash=$1', [token]),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
