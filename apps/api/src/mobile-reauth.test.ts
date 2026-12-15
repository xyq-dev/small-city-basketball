import { describe, expect, test, vi } from 'vitest';
import type { PoolClient } from 'pg';
import { consumeMobileReauth } from './mobile-reauth.js';
import { hashToken } from './security.js';
import type { Actor } from './service.js';

const actor: Actor = {
  sessionId: '00000000-0000-4000-8000-000000000001',
  user: {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'fixture@example.test',
    password_hash: 'synthetic hash',
    status: 'ACTIVE',
    display_name: '合成账号',
  },
};
const token = 'x'.repeat(43);
const client = (count: number) => {
  const query = vi.fn(async (_sql: string, _params: unknown[]) => ({ rowCount: count }));
  return { query, conn: { query } as unknown as PoolClient };
};

describe('mobile proof is consumed for the live account, session, action and exact identity', () => {
  test('one conditional update; raw token is never sent to PostgreSQL', async () => {
    const { conn, query } = client(1);
    await consumeMobileReauth(conn, actor, token, 'CLOSE_REQUEST');
    expect(query).toHaveBeenCalledOnce();
    const call = query.mock.calls[0]!;
    expect(call[1]).toEqual([hashToken(token), actor.user.id, actor.sessionId, 'CLOSE_REQUEST']);
    expect(call[0]).not.toContain(token);
    for (const check of [
      't.user_id=$2',
      't.session_id=$3',
      't.action=$4',
      't.consumed_at IS NULL',
      't.expires_at>clock_timestamp()',
      "t.created_at+interval '5 minutes'>clock_timestamp()",
      "u.status='ACTIVE'",
      's.revoked_at IS NULL',
      's.expires_at>clock_timestamp()',
      'u.credential_reset_at',
      'NOT u.password_change_required',
      'i.version=t.credential_version',
      'i.id=t.credential_id',
      "i.status='ACTIVE'",
    ])
      expect(call[0]).toContain(check);
  });
  test('expired, consumed, wrong-session/action and stale identity proofs share a controlled 409', async () => {
    const { conn } = client(0);
    await expect(consumeMobileReauth(conn, actor, token, 'BIND')).rejects.toMatchObject({
      status: 409,
      code: 'MOBILE_REAUTH_REQUIRED',
    });
  });
  test.each(['', 'x'.repeat(44), 'a/b'])(
    'malformed proof never queries the database',
    async (bad) => {
      const { conn, query } = client(1);
      await expect(consumeMobileReauth(conn, actor, bad, 'UNBIND')).rejects.toMatchObject({
        status: 409,
        code: 'MOBILE_REAUTH_REQUIRED',
      });
      expect(query).not.toHaveBeenCalled();
    },
  );
});
