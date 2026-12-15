import type { PoolClient } from 'pg';
import { ApiError } from './errors.js';
import { hashToken } from './security.js';
import type { Actor } from './service.js';

export type MobileReauthAction = 'BIND' | 'UNBIND' | 'CLOSE_REQUEST' | 'CLOSE_CANCEL';

const required = () => new ApiError(409, 'MOBILE_REAUTH_REQUIRED', '请重新验证当前登录凭证');

/**
 * Consume a purpose-scoped proof in the same transaction as the protected action.
 * Caller must lock the account under the account-maintenance advisory fence,
 * then obtain the live session and user locks (session -> user) before use.
 * Never accept an actor, method, credential ID or version supplied by a client.
 * A rolled-back action rolls back its proof consumption too.
 */
export async function consumeMobileReauth(
  client: PoolClient,
  actor: Actor,
  token: string,
  action: MobileReauthAction,
): Promise<void> {
  if (
    typeof token !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(token) ||
    !['BIND', 'UNBIND', 'CLOSE_REQUEST', 'CLOSE_CANCEL'].includes(action)
  )
    throw required();
  const result = await client.query(
    `UPDATE mobile_reauth_tokens t SET consumed_at=clock_timestamp()
     WHERE t.token_hash=$1 AND t.user_id=$2 AND t.session_id=$3 AND t.action=$4
       AND t.consumed_at IS NULL AND t.created_at<=clock_timestamp() AND t.expires_at>clock_timestamp()
       AND t.created_at+interval '5 minutes'>clock_timestamp()
       AND EXISTS(
         SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
         WHERE s.id=t.session_id AND s.user_id=t.user_id AND s.revoked_at IS NULL
           AND s.expires_at>clock_timestamp() AND u.status='ACTIVE' AND NOT u.password_change_required
           AND s.created_at>COALESCE(u.credential_reset_at,'-infinity'::timestamptz)
           AND t.created_at>=s.created_at
       )
       AND (
         (t.method='WECHAT' AND EXISTS(
           SELECT 1 FROM wechat_identities i
           WHERE i.id=t.credential_id AND i.user_id=t.user_id AND i.status='ACTIVE'
             AND i.version=t.credential_version
         ))
         OR (t.method='PHONE' AND EXISTS(
           SELECT 1 FROM mobile_phone_identities i
           WHERE i.id=t.credential_id AND i.user_id=t.user_id AND i.status='ACTIVE'
             AND i.version=t.credential_version
         ))
       )
     RETURNING t.token_hash`,
    [hashToken(token), actor.user.id, actor.sessionId, action],
  );
  if (result.rowCount !== 1) throw required();
}
