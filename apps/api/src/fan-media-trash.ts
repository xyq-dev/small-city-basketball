import { recordMediaOperation } from './fan-media-operations.js';
import type { PoolClient } from 'pg';
import { ApiError, notFound } from './errors.js';
import { fanUuid } from './fan-media-domain.js';
import { fanObjectKeyAllowed, type FanObjectStore } from './fan-media-store.js';
import { invalid, objectInput, text } from './validation.js';

// The caller aliases the asset as "a". Only live pack inclusions protect an
// object. Excluded entries (e.g. licence withdrawn) are not working copies.
export const FAN_MEDIA_IN_USE = `(
  EXISTS (SELECT FROM fan_media_projects p WHERE p.org_id=a.org_id
          AND p.shots @> jsonb_build_array(jsonb_build_object('assetId',a.id::text)))
  OR EXISTS (SELECT FROM fan_media_pack_items i WHERE i.asset_id=a.id AND i.excluded_reason='')
)`;

// Preserve PostgreSQL microseconds for the identity of this stay in the bin.
const trashVersion = `to_char(trashed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const expires = "trashed_at + interval '720 hours'";
const unavailable = () =>
  new ApiError(409, 'TRASH_STATE_CHANGED', '回收站状态已变化或保留期已满，请刷新');
const inUse = () =>
  new ApiError(409, 'FAN_MEDIA_IN_USE', '所选素材正在被剪辑项目或剪辑包使用，请先移除引用');

function numberParam(raw: unknown, fallback: number, min: number, max: number) {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !/^\d{1,9}$/.test(raw) || Number(raw) < min || Number(raw) > max)
    invalid('分页参数无效');
  return Number(raw);
}

export async function trashList(c: PoolClient, org: string, _user: string, raw: unknown) {
  const q = objectInput(raw ?? {}, ['offset', 'limit']);
  const limit = numberParam(q.limit, 50, 1, 100);
  const offset = numberParam(q.offset, 0, 0, 10_000_000);
  const where = 'org_id=$1 AND trashed_at IS NOT NULL AND purged_at IS NULL';
  const { rows } = await c.query(
    `SELECT id, COALESCE(archive_name,filename) AS filename, byte_length::float8 AS "byteLength", ${trashVersion} AS "trashedAt",
            ${expires} AS "expiresAt", trash_reason AS reason,
            (purge_requested_at IS NOT NULL OR ${expires}<=clock_timestamp()) AS "purgeRequested"
       FROM fan_media_assets WHERE ${where}
      ORDER BY trashed_at DESC, id DESC LIMIT $2 OFFSET $3`,
    [org, limit, offset],
  );
  const count = await c.query(`SELECT count(*)::int AS n FROM fan_media_assets WHERE ${where}`, [
    org,
  ]);
  return { total: count.rows[0].n, items: rows };
}

export function parseTrash(raw: unknown) {
  const { action, ids, reason, confirm, trashedAt } = objectInput(raw, [
    'action',
    'ids',
    'reason',
    'confirm',
    'trashedAt',
  ]);
  if (action !== 'trash' && action !== 'restore' && action !== 'purge') invalid('回收站操作无效');
  if (action === 'purge' && confirm !== '永久删除') invalid('请再次确认永久删除');
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) invalid('每批请选择 1 至 100 份素材');
  if (action === 'purge') {
    objectInput(raw, ['action', 'ids', 'confirm', 'trashedAt']);
    if (
      ids.length !== 1 ||
      typeof trashedAt !== 'string' ||
      !Number.isFinite(Date.parse(trashedAt))
    )
      invalid('请先核对回收站中的一份素材');
  } else {
    objectInput(raw, action === 'trash' ? ['action', 'ids', 'reason'] : ['action', 'ids']);
  }
  const selected = ids.map((id) => fanUuid(id, 'ids'));
  if (new Set(selected).size !== selected.length) invalid('请勿重复选择素材');
  const why = action === 'trash' ? text(reason ?? '管理员移入回收站', 'reason', 1, 200) : '';
  if (/[\uD800-\uDFFF]/u.test(why)) invalid('移入原因包含无效字符');
  return { action, ids: selected, reason: why, trashedAt };
}

export async function trashCommand(c: PoolClient, org: string, user: string, raw: unknown) {
  const { action, ids, reason, trashedAt } = parseTrash(raw);
  // FOR SHARE in project and pack creation conflicts with this sorted lock.
  // Use a *new* READ COMMITTED statement for references after waiting for a writer.
  const locked = await c.query(
    `SELECT id,${trashVersion} AS trashed_at FROM fan_media_assets
      WHERE org_id=$1 AND id=ANY($2::uuid[]) AND purged_at IS NULL AND status<>'uploading'
      ORDER BY id FOR UPDATE`,
    [org, ids],
  );
  if (locked.rowCount !== ids.length) throw notFound();
  if (locked.rows.some((row) => Boolean(row.trashed_at) === (action === 'trash')))
    throw unavailable();
  // An old dialog cannot delete an item which was restored and trashed again.
  if (action === 'purge' && locked.rows[0].trashed_at !== trashedAt) throw unavailable();
  if (action !== 'restore') {
    const usage = await c.query(
      `SELECT FROM fan_media_assets a WHERE a.org_id=$1 AND a.id=ANY($2::uuid[]) AND ${FAN_MEDIA_IN_USE} LIMIT 1`,
      [org, ids],
    );
    if (usage.rowCount) throw inUse();
  }

  const change =
    action === 'trash'
      ? 'trashed_at=statement_timestamp(), trashed_by=$3, trash_reason=$4'
      : action === 'restore'
        ? 'trashed_at=NULL, trashed_by=NULL, trash_reason=NULL'
        : 'purge_requested_at=statement_timestamp(), purge_requested_by=$3';
  const values =
    action === 'trash'
      ? [org, ids, user, reason]
      : action === 'restore'
        ? [org, ids]
        : [org, ids, user];
  const result = await c.query(
    `UPDATE fan_media_assets SET ${change} WHERE org_id=$1 AND id=ANY($2::uuid[])
          AND purge_requested_at IS NULL AND (trashed_at IS NULL OR ${expires} > statement_timestamp())`,
    values,
  );
  if (result.rowCount !== ids.length) throw unavailable();

  const verb =
    action === 'trash' ? 'trashed' : action === 'restore' ? 'restored' : 'purge_requested';
  for (const id of ids) await recordMediaOperation(c, org, user, id, 'fan_media.' + verb, reason);
  return { action, count: ids.length };
}

// A committed claim disallows restoration even if COS succeeds but our next
// transaction rolls back. The lease schedules retry after crashes or lost ACKs.
export async function claimPurge(c: PoolClient) {
  const { rows } = await c.query<{ id: string }>(`
    WITH due AS (
      SELECT a.id FROM fan_media_assets a WHERE a.trashed_at IS NOT NULL AND a.purged_at IS NULL
        AND (a.purge_requested_at IS NOT NULL OR ${expires} <= statement_timestamp())
        AND (a.purge_retry_at IS NULL OR a.purge_retry_at <= statement_timestamp())
        AND NOT ${FAN_MEDIA_IN_USE}
        ORDER BY a.trashed_at, a.id LIMIT 30 FOR UPDATE OF a SKIP LOCKED
    )
    UPDATE fan_media_assets a SET purge_requested_at=COALESCE(purge_requested_at,statement_timestamp()),
       purge_retry_at=statement_timestamp()+interval '5 minutes'
      FROM due WHERE a.id=due.id RETURNING a.id`);
  return rows;
}

export async function purgeClaim(
  c: PoolClient,
  id: string,
  resolveStore: (client: PoolClient) => Promise<FanObjectStore>,
) {
  const { rows } = await c.query(
    `SELECT a.id,a.org_id,a.cos_key,a.cos_bucket,a.cos_region,a.source,a.trashed_by,a.purge_requested_by
       FROM fan_media_assets a WHERE a.id=$1 AND a.trashed_at IS NOT NULL AND a.purge_requested_at IS NOT NULL
       AND a.purged_at IS NULL AND NOT ${FAN_MEDIA_IN_USE} FOR UPDATE OF a SKIP LOCKED`,
    [id],
  );
  const row = rows[0];
  if (!row) return false;
  if (row.cos_key) {
    const store = await resolveStore(c);
    const key = String(row.cos_key);
    // Refuse storage changes, cross-tenant/object keys, and quarantined stores.
    if (
      !store.bucket ||
      store.bucket !== row.cos_bucket ||
      store.region !== row.cos_region ||
      !fanObjectKeyAllowed(store.prefix, key) ||
      !(row.source === 'DIRECT'
        ? key.startsWith(`${store.prefix}/direct/${row.org_id}/`) &&
          key.split('/').at(-1)?.split('.')[0] === id
        : key.startsWith(`${store.prefix}/${row.org_id}/${id}/`))
    )
      throw new ApiError(503, 'MEDIA_STORAGE_UNAVAILABLE', '原片存储位置无法核实');
    await store.delete(key);
  }
  // Release the existing unique digest reservation only after confirmed deletion.
  await c.query(
    `UPDATE fan_media_assets SET purged_at=clock_timestamp(),sha256=NULL,cos_key=NULL,upload_id=NULL,
    purge_retry_at=NULL,updated_at=clock_timestamp() WHERE id=$1`,
    [id],
  );
  await recordMediaOperation(
    c,
    row.org_id,
    row.purge_requested_by ?? row.trashed_by,
    id,
    'fan_media.purged',
    row.purge_requested_by ? '管理员确认永久删除' : '保留期满自动清理',
  );
  return true;
}
