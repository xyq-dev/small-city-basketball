import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

// Called in the same transaction as the mutation. Never copy object keys, URLs or credentials.
export async function recordMediaOperation(
  c: PoolClient,
  org: string,
  userId: string,
  assetId: string,
  action: string,
  reason = '',
) {
  await c.query(
    `WITH entry AS (
    INSERT INTO fan_media_operations (id,org_id,actor_id,asset_id,action,reason)
    SELECT $1,org_id,$3,id,$5,$6 FROM fan_media_assets WHERE org_id=$2 AND id=$4
    RETURNING *
  ) INSERT INTO audit_logs(id,org_id,actor_id,action,resource_type,resource_id,metadata)
    SELECT id,org_id,actor_id,action,'fan_media_asset',asset_id,jsonb_build_object('reason',reason) FROM entry`,
    [randomUUID(), org, userId, assetId, action, reason],
  );
}
