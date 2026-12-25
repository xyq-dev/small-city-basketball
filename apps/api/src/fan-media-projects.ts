import type { PoolClient } from 'pg';
import { ApiError, notFound } from './errors.js';
import { fanUuid } from './fan-media-domain.js';
import { invalid, objectInput, text } from './validation.js';

export interface Shot {
  assetId: string;
  startMs: number;
  endMs: number | null;
  note: string;
}

export interface Project {
  id: string;
  version: number;
  name: string;
  shots: Shot[];
}

// Match the upload contract's time domain. The declared duration can be missing
// or approximate; the player marks the interval on the decoded media.
const dayMs = 86_400_000;
function integer(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max)
    invalid('版本号或镜头时间无效');
  return value;
}

function projectText(value: unknown, field: 'name' | 'note', min: number, max: number) {
  const result = text(value, field, min, max);
  // Lone surrogates are valid JS strings but invalid in PostgreSQL JSONB.
  if (/[\uD800-\uDFFF]/u.test(result)) invalid('文字包含无效字符');
  return result;
}

export function parseProject(raw: unknown): Project {
  const p = objectInput(raw, ['id', 'version', 'name', 'shots']);
  if (!Array.isArray(p.shots) || p.shots.length > 100) invalid('本片清单最多保存 100 个镜头');
  return {
    id: fanUuid(p.id, 'id'),
    version: integer(p.version, 2_147_483_646),
    name: projectText(p.name, 'name', 1, 60),
    shots: p.shots.map((item) => {
      const shot = objectInput(item, ['assetId', 'startMs', 'endMs', 'note']);
      const startMs = integer(shot.startMs, dayMs - 1);
      const endMs = shot.endMs === null ? null : integer(shot.endMs, dayMs);
      if (endMs !== null && endMs <= startMs) invalid('出点必须晚于入点');
      return {
        assetId: fanUuid(shot.assetId, 'assetId'),
        startMs,
        endMs,
        note: projectText(shot.note, 'note', 0, 80),
      };
    }),
  };
}

// A project stores no object key, URL or grant. Recheck its references under
// the caller's *current* library scope, including direct uploads assigned later.
async function availableAssets(
  c: PoolClient,
  org: string,
  eventIds: string[] | null,
  shots: Shot[],
) {
  const ids = [...new Set(shots.map((s) => s.assetId))];
  const assets = await c.query<{ id: string; kind: string }>(
    `SELECT id, kind FROM fan_media_assets
     WHERE org_id=$1 AND id=ANY($2::uuid[])
       AND ($3::uuid[] IS NULL OR coalesce(event_id,assigned_event_id)=ANY($3::uuid[]))
       AND status IN ('pending_review','needs_changes','accepted','adopted')
       AND purged_at IS NULL AND trashed_at IS NULL AND people_clearance<>'blocked' AND bytes_received=byte_length
       AND cos_key <> '' AND sha256 <> ''
     ORDER BY id FOR SHARE`,
    [org, ids, eventIds],
  );
  return new Map(assets.rows.map((a) => [a.id, a.kind]));
}

export async function readProjects(
  c: PoolClient,
  org: string,
  user: string,
  eventIds: string[] | null,
) {
  const { rows } = await c.query<Project>(
    `SELECT id,version,name,shots FROM fan_media_projects
       WHERE org_id=$1 AND user_id=$2 ORDER BY updated_at DESC,id`,
    [org, user],
  );
  const visible = await availableAssets(
    c,
    org,
    eventIds,
    rows.flatMap((p) => p.shots),
  );
  // Preserve sequence positions until the editor explicitly removes a lost
  // reference. Returning a tombstone must not disclose its ID or annotation.
  return rows.map((p) => ({
    ...p,
    shots: p.shots.map((s) =>
      visible.has(s.assetId) ? s : { assetId: '', startMs: 0, endMs: null, note: '' },
    ),
  }));
}

export async function writeProject(
  c: PoolClient,
  org: string,
  user: string,
  eventIds: string[] | null,
  p: Project,
) {
  const visible = await availableAssets(c, org, eventIds, p.shots);
  for (const shot of p.shots) {
    const kind = visible.get(shot.assetId);
    if (!kind) throw notFound();
    if (kind === 'image' && (shot.startMs !== 0 || shot.endMs !== null))
      invalid('照片不支持入点或出点');
  }

  const args = [org, user, p.id, p.name, JSON.stringify(p.shots)];
  const { rows } =
    p.version === 0
      ? await c.query<Project>(
          `INSERT INTO fan_media_projects(org_id,user_id,id,name,shots) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (org_id,user_id,id) DO NOTHING RETURNING id,version,name,shots`,
          args,
        )
      : await c.query<Project>(
          `UPDATE fan_media_projects SET name=$4,shots=$5,version=version+1,updated_at=clock_timestamp()
      WHERE org_id=$1 AND user_id=$2 AND id=$3 AND version=$6 RETURNING id,version,name,shots`,
          [...args, p.version],
        );
  if (!rows[0]) throw new ApiError(409, 'VERSION_CONFLICT', '项目已变化，请重新加载或另存为新项目');
  return rows[0];
}
