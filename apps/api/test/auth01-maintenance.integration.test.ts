import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { maintainAccount } from '../src/account-maintenance.js';
import { migrate } from '../src/database/migrate.js';
import { hashPassword, hashToken, verifyPassword } from '../src/security.js';
import { eventually, PASSWORD, RUN_ID, testDatabaseUrl } from './support.js';

const databaseUrl = testDatabaseUrl();
const temporaryPassword = 'AUTH01 synthetic temporary maintenance password 2026';
const prefix = `auth01_${RUN_ID.slice(0, 10)}`;

describe('AUTH01 first-password maintenance with real PostgreSQL', () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    await migrate(pool);
  });
  afterAll(async () => {
    await pool?.end();
  });

  async function fixture(label: string) {
    const userId = randomUUID();
    const orgId = randomUUID();
    const sessionId = randomUUID();
    const tokenId = randomUUID();
    const email = `${prefix}-${label}@example.test`;
    const hash = await hashPassword(PASSWORD);
    await pool.query('INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)', [
      userId,
      email,
      '合成管理员维护验收',
      hash,
    ]);
    await pool.query('INSERT INTO organizations(id,name) VALUES($1,$2)', [
      orgId,
      `合成维护机构 ${label}`,
    ]);
    await pool.query(
      "INSERT INTO organization_memberships(org_id,user_id,role) VALUES($1,$2,'ORG_ADMIN')",
      [orgId, userId],
    );
    await pool.query(
      "INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '1 hour')",
      [sessionId, userId, hashToken(sessionId)],
    );
    await pool.query(
      `INSERT INTO account_action_tokens(id,user_id,purpose,token_hash,email_snapshot,credential_fingerprint,expires_at)
       VALUES($1,$2,'RESET_PASSWORD',$3,$4,$5,clock_timestamp()+interval '15 minutes')`,
      [tokenId, userId, hashToken(tokenId), email, hashToken(hash)],
    );
    return { userId, orgId, sessionId, tokenId, email, hash };
  }

  async function snapshot(userId: string) {
    return {
      user: (await pool.query('SELECT * FROM users WHERE id=$1', [userId])).rows[0],
      memberships: (
        await pool.query(
          'SELECT * FROM organization_memberships WHERE user_id=$1 ORDER BY org_id',
          [userId],
        )
      ).rows,
      sessions: (await pool.query('SELECT * FROM sessions WHERE user_id=$1 ORDER BY id', [userId]))
        .rows,
      tokens: (
        await pool.query('SELECT * FROM account_action_tokens WHERE user_id=$1 ORDER BY id', [
          userId,
        ])
      ).rows,
    };
  }

  function input(user: Awaited<ReturnType<typeof fixture>>, alias: string) {
    return {
      email: user.email,
      loginName: alias,
      password: temporaryPassword,
      reason: 'Synthetic AUTH01 acceptance',
      requirePasswordChange: true,
    };
  }

  test('sets the marker with credentials, revocation and audit without replacing identity or grants', async () => {
    const user = await fixture('selected');
    const other = await fixture('unaffected');
    const before = await snapshot(user.userId);
    const untouched = await snapshot(other.userId);
    expect(before.user.password_change_required).toBe(false);
    const activeUsersBefore = (
      await pool.query("SELECT id FROM users WHERE status='ACTIVE' ORDER BY id")
    ).rows;
    const result = await maintainAccount(pool, input(user, `${prefix}_selected`));
    expect(result).toMatchObject({ status: 'updated', userId: user.userId, sessionsRevoked: 1 });
    const after = await snapshot(user.userId);
    expect(after.user).toMatchObject({
      id: before.user.id,
      email: before.user.email,
      display_name: before.user.display_name,
      status: before.user.status,
      login_name: `${prefix}_selected`,
      password_change_required: true,
    });
    expect(after.user.credential_reset_at).toBeInstanceOf(Date);
    expect(await verifyPassword(temporaryPassword, after.user.password_hash)).toBe(true);
    expect(after.memberships).toEqual(before.memberships);
    expect(after.sessions[0].revoked_at).toBeInstanceOf(Date);
    expect(after.tokens[0].revoked_at).toBeInstanceOf(Date);
    expect(await snapshot(other.userId)).toEqual(untouched);
    expect(
      (await pool.query("SELECT id FROM users WHERE status='ACTIVE' ORDER BY id")).rows,
    ).toEqual(activeUsersBefore);
    expect(
      (
        await pool.query('SELECT status,password_change_required FROM users WHERE id=$1', [
          result.maintenanceActorId,
        ])
      ).rows,
    ).toEqual([{ status: 'DISABLED', password_change_required: false }]);
    expect(
      (
        await pool.query('SELECT 1 FROM organization_memberships WHERE user_id=$1', [
          result.maintenanceActorId,
        ])
      ).rows,
    ).toEqual([]);
    const audits = (
      await pool.query(
        "SELECT actor_id,metadata FROM audit_logs WHERE resource_id=$1 AND action='ACCOUNT_CREDENTIALS_RESET'",
        [user.userId],
      )
    ).rows;
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_id: result.maintenanceActorId,
      metadata: { requirePasswordChange: true, sessionsRevoked: 1 },
    });
    expect(JSON.stringify({ result, audits })).not.toContain(temporaryPassword);
    expect(JSON.stringify({ result, audits })).not.toContain(after.user.password_hash);
  });

  test('the legacy four-field input still resets with the default requirement false', async () => {
    const user = await fixture('legacy');
    await pool.query('UPDATE users SET password_change_required=true WHERE id=$1', [user.userId]);
    const { requirePasswordChange: _omitted, ...legacy } = input(user, `${prefix}_legacy`);
    await maintainAccount(pool, legacy);
    expect(
      (await pool.query('SELECT password_change_required FROM users WHERE id=$1', [user.userId]))
        .rows,
    ).toEqual([{ password_change_required: false }]);
  });

  test('an occupied alias cannot move or partially reset either account', async () => {
    const user = await fixture('conflict_target');
    const other = await fixture('conflict_owner');
    const alias = `${prefix}_occupied`;
    await pool.query('UPDATE users SET login_name=$2 WHERE id=$1', [other.userId, alias]);
    const before = await snapshot(user.userId);
    const occupied = await snapshot(other.userId);
    const actorsBefore = (await pool.query('SELECT id FROM users ORDER BY id')).rows;
    await expect(maintainAccount(pool, input(user, alias))).rejects.toThrow(
      'Account maintenance failed',
    );
    expect(await snapshot(user.userId)).toEqual(before);
    expect(await snapshot(other.userId)).toEqual(occupied);
    expect((await pool.query('SELECT id FROM users ORDER BY id')).rows).toEqual(actorsBefore);
  });

  test('an audit failure rolls the marker, credentials, alias, revocations and disabled actor back together', async () => {
    const user = await fixture('audit_rollback');
    const before = await snapshot(user.userId);
    const usersBefore = (await pool.query('SELECT id FROM users ORDER BY id')).rows;
    const guard = `auth01_reject_audit_${randomUUID().replaceAll('-', '')}`;
    await pool.query(`CREATE FUNCTION ${guard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.action='ACCOUNT_CREDENTIALS_RESET' AND NEW.resource_id::text=TG_ARGV[0] THEN
        RAISE EXCEPTION 'isolated audit rejection'; END IF; RETURN NEW; END $$`);
    try {
      await pool.query(
        `CREATE TRIGGER ${guard} BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION ${guard}('${user.userId}')`,
      );
      await expect(maintainAccount(pool, input(user, `${prefix}_rollback`))).rejects.toThrow(
        'Account maintenance failed',
      );
      expect(await snapshot(user.userId)).toEqual(before);
      expect((await pool.query('SELECT id FROM users ORDER BY id')).rows).toEqual(usersBefore);
    } finally {
      await pool.query(`DROP TRIGGER IF EXISTS ${guard} ON audit_logs`);
      await pool.query(`DROP FUNCTION IF EXISTS ${guard}()`);
    }
  });

  test('maintenance actually waits for sessions before taking the user mutation lock', async () => {
    const user = await fixture('lock_order');
    const before = await snapshot(user.userId);
    const blocker = await pool.connect();
    const probe = await pool.connect();
    let pending: ReturnType<typeof maintainAccount> | undefined;
    try {
      await blocker.query('BEGIN');
      const blockerPid = (await blocker.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await blocker.query('SELECT id FROM sessions WHERE id=$1 FOR UPDATE', [user.sessionId]);
      pending = maintainAccount(pool, input(user, `${prefix}_locked`));
      await eventually(
        async () =>
          (
            await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM pg_stat_activity
               WHERE datname=current_database() AND $1::int=ANY(pg_blocking_pids(pid))
                 AND query='SELECT id FROM sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY id FOR UPDATE'`,
              [blockerPid],
            )
          ).rows[0]!.n,
        (n) => n === 1,
        'Maintenance did not reach the held session row',
      );
      // A user-first implementation would fail NOWAIT here while holding the
      // user lock and waiting for the session, creating a cycle with lockActor.
      await probe.query('BEGIN');
      await probe.query('SELECT id FROM users WHERE id=$1 FOR UPDATE NOWAIT', [user.userId]);
      expect(await snapshot(user.userId)).toEqual(before);
      await probe.query('ROLLBACK');
      await blocker.query('ROLLBACK');
      expect(await pending).toMatchObject({ status: 'updated', sessionsRevoked: 1 });
      expect((await snapshot(user.userId)).user.password_change_required).toBe(true);
    } finally {
      await probe.query('ROLLBACK').catch(() => {});
      await blocker.query('ROLLBACK').catch(() => {});
      probe.release();
      blocker.release();
      if (pending) await Promise.allSettled([pending]);
    }
  });
});
