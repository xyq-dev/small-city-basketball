import type { PoolClient } from 'pg';
import { notFound } from './errors.js';
import { fanUuid, type UseRequest } from './fan-media-domain.js';
import { ASSET_COLS, ASSET_FROM, assetDto, canDownloadForEditing } from './fan-media-dto.js';
import { FAN_MEDIA_IN_USE } from './fan-media-trash.js';
import { recordMediaOperation } from './fan-media-operations.js';
import { calendarDate, invalid, objectInput, text } from './validation.js';

type Row = Record<string, any>;
type Usage = (
  asset: Row,
  grant: Row | undefined,
  now: Date,
  request?: UseRequest,
) => { ok: boolean; reason: string };
const queryKeys = [
  'limit',
  'offset',
  'eventId',
  'matchId',
  'team',
  'contributor',
  'day',
  'kind',
  'tab',
  'sort',
  'q',
];

function pagination(input: Record<string, unknown>) {
  const number = (n: unknown, fallback: number, min: number, max: number) => {
    if (n === undefined) return fallback;
    if (typeof n !== 'string' || !/^\d{1,9}$/.test(n) || Number(n) < min || Number(n) > max)
      invalid('分页参数无效');
    return Number(n);
  };
  return { limit: number(input.limit, 24, 1, 100), offset: number(input.offset, 0, 0, 10_000_000) };
}

function parseQuery(raw: unknown) {
  const q = objectInput(raw ?? {}, queryKeys);
  const value = (key: string, max = 120) =>
    q[key] === undefined ? null : text(q[key], key, 1, max);
  const tab = value('tab') ?? 'all',
    sort = value('sort') ?? 'capture',
    kind = value('kind');
  if (
    !['all', 'pending', 'review', 'accepted', 'duplicate'].includes(tab) ||
    !['capture', 'upload', 'oldest'].includes(sort) ||
    (kind && !['video', 'image'].includes(kind))
  )
    invalid('筛选条件无效');
  return {
    ...pagination(q),
    tab,
    sort,
    kind,
    team: value('team'),
    contributor: q.contributor === undefined ? null : fanUuid(q.contributor, 'contributor'),
    q: value('q'),
    event: q.eventId === undefined ? null : fanUuid(q.eventId, 'eventId'),
    match: q.matchId === undefined ? null : fanUuid(q.matchId, 'matchId'),
    day: q.day === undefined ? null : q.day === 'latest' ? 'latest' : calendarDate(q.day, 'day'),
  };
}

// Overlay only: a manual date never grants access to an event or modifies a consent.
// Clock intervals are half-open. Multiple simultaneous games require a human choice.
// Count and page the *entire* authorized library, not the workbench's first 400 rows.
const archiveIndex = `
WITH fixtures AS MATERIALIZED (
  SELECT id,event_id,home_team_name AS home,away_team_name AS away,starts_at,ends_at,
     (starts_at AT TIME ZONE 'Asia/Shanghai')::date AS day
    FROM published_matches WHERE org_id=$1 AND status NOT IN ('CANCELLED','POSTPONED')
),
base AS (
  SELECT a.id, a.kind, a.status, a.contributor_id, a.uploaded_at, a.archive_mode, a.archive_day,
    coalesce(CASE WHEN b.captured_at >= '0001-01-01T00:00Z' AND b.captured_at < '9999-12-31T16:00Z' THEN b.captured_at END,a.media_created_at) AS captured,
    CASE WHEN b.captured_at >= '0001-01-01T00:00Z' AND b.captured_at < '9999-12-31T16:00Z' THEN 'batch' WHEN a.media_created_at IS NOT NULL THEN 'file' END AS time_source,
    CASE a.archive_mode WHEN 'manual' THEN a.archive_event_id WHEN 'auto' THEN coalesce(a.event_id,a.assigned_event_id) END AS event,
    CASE a.archive_mode WHEN 'manual' THEN a.archive_match_id WHEN 'auto' THEN coalesce(a.match_id,a.assigned_match_id) END AS match,
    coalesce(nullif(u.display_name,''),a.credit_name) AS author,
    CASE WHEN $7::text IS NOT NULL THEN concat_ws(' ',a.archive_name,a.filename,a.credit_name,a.caption,
        a.archive_note,b.note,array_to_string(a.archive_tags,' ')) END AS labels,
    ((a.status='rejected' AND a.uploaded_at IS NULL AND EXISTS (SELECT FROM fan_media_reviews fr WHERE fr.asset_id=a.id AND fr.action='duplicate')) OR (a.sha256 IS NOT NULL AND row_number() OVER (PARTITION BY a.sha256
      ORDER BY (a.status IN ('rejected','withdrawn')),a.created_at,a.id)>1)) AS duplicate
  ${ASSET_FROM}
  WHERE a.org_id=$1 AND a.trashed_at IS NULL AND a.purged_at IS NULL AND a.status<>'uploading'
),
resolved AS (
  SELECT b.*, f.home, f.away, f.id AS fixture, coalesce(f.event_id,b.event) AS event_key,
    CASE WHEN b.archive_mode='manual' THEN b.archive_day
         WHEN b.archive_mode='auto' THEN coalesce(f.day,(coalesce(b.captured,b.uploaded_at) AT TIME ZONE 'Asia/Shanghai')::date)
    END AS day,
    CASE WHEN b.archive_mode='manual' THEN 'manual' WHEN b.archive_mode='pending' THEN 'unknown'
         WHEN f.id IS NOT NULL AND b.match IS NOT NULL THEN 'match' WHEN b.captured IS NOT NULL THEN 'capture'
         WHEN b.uploaded_at IS NOT NULL THEN 'upload' ELSE 'unknown' END AS basis,
    CASE WHEN b.archive_mode='manual' THEN b.match IS NOT NULL AND f.id IS NULL ELSE f.id IS NULL END AS pending
  FROM base b
  LEFT JOIN LATERAL (
    SELECT array_agg(m.id) AS ids FROM (
      SELECT id FROM fixtures
      WHERE b.archive_mode='auto' AND b.match IS NULL AND b.captured IS NOT NULL
        AND (b.event IS NULL OR event_id=b.event)
        AND starts_at<=b.captured AND ends_at>b.captured
      LIMIT 2
    ) m
  ) inference ON true
  LEFT JOIN fixtures f ON f.id=coalesce(b.match,CASE WHEN cardinality(inference.ids)=1 THEN inference.ids[1] END)
    AND (b.event IS NULL OR b.event=f.event_id) AND (b.archive_mode<>'manual' OR b.archive_day=f.day)
),
catalog AS (
  SELECT r.*,coalesce(r.event_key,single_event.id) AS effective_event
  FROM resolved r
  LEFT JOIN LATERAL (
    SELECT (array_agg(e.id))[1] AS id FROM events e
      WHERE r.event_key IS NULL AND r.archive_mode='auto' AND e.org_id=$1
       AND e.status NOT IN ('CANCELLED','DRAFT') AND r.day BETWEEN e.start_date AND e.end_date
    HAVING count(*)=1
  ) single_event ON true
),
event_scope AS (SELECT * FROM catalog WHERE $2::uuid IS NULL OR effective_event=$2),
chosen AS (
  SELECT CASE WHEN $3::text='latest' THEN
    (SELECT max(day) FROM event_scope WHERE $4::text IS NULL OR kind=$4)
    ELSE nullif($3::text,'latest')::date END AS target_day
),
day_scope AS (
  SELECT r.* FROM event_scope r CROSS JOIN chosen
  WHERE (target_day IS NULL OR day=target_day) AND ($4::text IS NULL OR kind=$4)
),
filtered AS (
  SELECT * FROM day_scope WHERE ($5::text IS NULL OR $5 IN (home,away))
    AND ($6::uuid IS NULL OR fixture=$6)
    AND ($7::text IS NULL OR strpos(lower(concat_ws(' ',labels,author,home,away)),lower($7))>0)
    AND ($8::uuid IS NULL OR contributor_id=$8)
    AND CASE $9::text WHEN 'pending' THEN pending WHEN 'review' THEN status='pending_review'
          WHEN 'accepted' THEN status IN ('accepted','adopted') WHEN 'duplicate' THEN duplicate ELSE true END
),
page AS (
  SELECT * FROM filtered ORDER BY
    CASE WHEN $10='oldest' THEN uploaded_at END ASC NULLS LAST,
    CASE WHEN $10='upload' THEN uploaded_at ELSE coalesce(captured,uploaded_at) END DESC NULLS LAST,id DESC
  LIMIT $11 OFFSET $12
)
SELECT target_day::text AS day,
  (SELECT count(*)::int FROM filtered) AS total,
  (SELECT count(*)::int FROM catalog WHERE pending) AS "globalPending",
  (SELECT jsonb_build_object('all',count(*),'pending',count(*) FILTER(WHERE pending),
    'review',count(*) FILTER(WHERE status='pending_review'),
    'accepted',count(*) FILTER(WHERE status IN ('accepted','adopted')),
    'duplicate',count(*) FILTER(WHERE duplicate),
    'trash',(SELECT count(*) FROM fan_media_assets WHERE org_id=$1 AND trashed_at IS NOT NULL AND purged_at IS NULL))
    FROM day_scope) AS counts,
  ARRAY(SELECT DISTINCT t FROM day_scope CROSS JOIN LATERAL unnest(ARRAY[home,away]) t WHERE t IS NOT NULL ORDER BY t) AS teams,
  ARRAY(SELECT jsonb_build_object('id',contributor_id,'name',
    CASE WHEN count(*) OVER (PARTITION BY author)>1 THEN author || ' · ' || left(contributor_id::text,6) ELSE author END)
    FROM (SELECT contributor_id, min(author) AS author FROM day_scope GROUP BY contributor_id) names
    ORDER BY author,contributor_id) AS contributors,
  ARRAY(SELECT jsonb_build_object('day',day,'count',count(*),'videos',count(*) FILTER(WHERE kind='video'),
      'matches',count(DISTINCT fixture)) FROM event_scope WHERE day IS NOT NULL GROUP BY day ORDER BY day DESC) AS days,
  ARRAY(SELECT jsonb_build_object('id',id,'name',name) FROM events WHERE org_id=$1 ORDER BY start_date DESC,id) AS events,
  ARRAY(SELECT jsonb_build_object('id',id,'eventId',event_id,'day',day,'home',home,'away',away,'startsAt',starts_at)
      FROM fixtures ORDER BY starts_at DESC,id) AS matches,
  ARRAY(SELECT jsonb_build_object('id',id,'day',day,'archiveEventId',effective_event,'archiveMatchId',fixture,
      'homeTeamName',home,'awayTeamName',away,'basis',basis,'capturedAt',captured,'timeSource',time_source,'pending',pending,
      'eventName',(SELECT name FROM events WHERE org_id=$1 AND id=page.effective_event),
      'duplicate',duplicate) FROM page) AS entries
FROM chosen`;

export async function archiveList(
  c: PoolClient,
  org: string,
  user: string,
  raw: unknown,
  usage: Usage,
) {
  const q = parseQuery(raw);
  const { entries, ...summary } = (
    await c.query(archiveIndex, [
      org,
      q.event,
      q.day,
      q.kind,
      q.team,
      q.match,
      q.q,
      q.contributor,
      q.tab,
      q.sort,
      q.limit,
      q.offset,
    ])
  ).rows[0] as { entries: Row[]; [key: string]: unknown };
  if (!entries.length) return { ...summary, items: [] };
  const ids = entries.map((e) => e.id);
  // Re-check visibility when hydrating a page. Never expose a COS key or another
  // transaction's trashed item, even when the aggregate was computed earlier.
  const page = await c.query<Row>(
    `${ASSET_COLS}, ${FAN_MEDIA_IN_USE} AS in_use ${ASSET_FROM}
     WHERE a.org_id=$1 AND a.id=ANY($2::uuid[]) AND a.trashed_at IS NULL AND a.purged_at IS NULL
      AND a.status<>'uploading' ORDER BY a.id FOR SHARE OF a`,
    [org, ids],
  );
  const grants = await c.query<Row>(
    'SELECT * FROM fan_media_consents WHERE org_id=$1 AND asset_id=ANY($2::uuid[])',
    [org, ids],
  );
  const rows = new Map(page.rows.map((row) => [row.id, row]));
  const now = new Date();
  const items = entries.flatMap((entry) => {
    const row = rows.get(entry.id);
    if (!row) return [];
    const consents = grants.rows.filter((g) => g.asset_id === entry.id);
    const promo = consents.find((g) => g.purpose === 'promo'),
      commercial = consents.find((g) => g.purpose === 'commercial');
    return [
      {
        ...assetDto(row, consents),
        ...entry,
        inUse: row.in_use,
        archiveName: row.archive_name ?? '',
        archiveNote: row.archive_note,
        tags: row.archive_tags,
        canReview: row.contributor_id !== user && row.status !== 'withdrawn',
        canDownloadForEditing: canDownloadForEditing(row, 'admin'),
        promoUse: usage(row, promo, now),
        commercialUse: usage(row, commercial, now, {
          brand: commercial?.brand ?? '',
          channels: commercial?.channels ?? [],
        }),
      },
    ];
  });
  return { ...summary, items };
}

function field(s: unknown, key: string, min: number, max: number) {
  const val = text(s, key, min, max);
  if (/[\uD800-\uDFFF]/u.test(val)) invalid('文字包含无效字符');
  return val;
}
export async function archiveCommand(c: PoolClient, org: string, user: string, raw: unknown) {
  const data = objectInput(raw, [
    'action',
    'ids',
    'name',
    'note',
    'tags',
    'eventId',
    'matchId',
    'day',
  ]);
  const { action, ids } = data;
  if (action !== 'assign' && action !== 'unassign' && action !== 'edit') invalid('归档操作无效');
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) invalid('每次请选择 1 至 100 份素材');
  const selected = ids.map((id) => fanUuid(id, 'ids')).sort();
  if (new Set(selected).size !== ids.length) invalid('请勿重复选择素材');
  const locked = await c.query(
    `SELECT id FROM fan_media_assets WHERE org_id=$1 AND id=ANY($2::uuid[])
   AND trashed_at IS NULL AND purged_at IS NULL AND status<>'uploading' ORDER BY id FOR UPDATE`,
    [org, selected],
  );
  if (locked.rowCount !== selected.length) throw notFound();
  let reason = '';
  if (action === 'edit') {
    objectInput(raw, ['action', 'ids', 'name', 'note', 'tags']);
    if (selected.length !== 1 || !Array.isArray(data.tags) || data.tags.length > 10)
      invalid('请编辑一份素材，最多 10 个标签');
    const tags = [...new Set(data.tags.map((tag) => field(tag, 'tags', 1, 20)))];
    const name = field(data.name, 'name', 1, 120);
    const note = field(data.note, 'note', 0, 200);
    await c.query(
      'UPDATE fan_media_assets SET archive_name=$3,archive_note=$4,archive_tags=$5 WHERE org_id=$1 AND id=$2',
      [org, selected[0], name, note, tags],
    );
  } else if (action === 'assign') {
    objectInput(raw, ['action', 'ids', 'eventId', 'matchId', 'day']);
    const day = calendarDate(data.day, 'day');
    const event = data.eventId === null ? null : fanUuid(data.eventId, 'eventId');
    const match = data.matchId === null ? null : fanUuid(data.matchId, 'matchId');
    if (
      event &&
      !(await c.query('SELECT id FROM events WHERE org_id=$1 AND id=$2 FOR SHARE', [org, event]))
        .rowCount
    )
      throw notFound();
    if (
      match &&
      (!event ||
        !(
          await c.query(
            `SELECT id FROM published_matches
         WHERE org_id=$1 AND event_id=$2 AND id=$3 AND (starts_at AT TIME ZONE 'Asia/Shanghai')::date=$4::date
          AND status NOT IN ('CANCELLED','POSTPONED') FOR SHARE`,
            [org, event, match, day],
          )
        ).rowCount)
    )
      invalid('场次与本机构赛事、比赛日不匹配');
    await c.query(
      `UPDATE fan_media_assets SET archive_mode='manual', archive_day=$3, archive_event_id=$4, archive_match_id=$5
        WHERE org_id=$1 AND id=ANY($2::uuid[])`,
      [org, selected, day, event, match],
    );
    reason = day;
  } else {
    objectInput(raw, ['action', 'ids']);
    await c.query(
      `UPDATE fan_media_assets SET archive_mode='pending',archive_day=NULL,archive_match_id=NULL,archive_event_id=NULL
        WHERE org_id=$1 AND id=ANY($2::uuid[])`,
      [org, selected],
    );
  }
  for (const id of selected)
    await recordMediaOperation(c, org, user, id, 'fan_media.archive_' + action, reason);
  return { action, count: selected.length };
}

const actionLabels: Record<string, string> = {
  'fan_media.archive_edit': '编辑信息',
  'fan_media.archive_assign': '调整归档',
  'fan_media.archive_unassign': '移出归档',
  'fan_media.trashed': '移入回收站',
  'fan_media.restored': '恢复素材',
  'fan_media.purge_requested': '申请永久删除',
  'fan_media.purged': '永久清理',
};
export async function archiveHistory(c: PoolClient, org: string, _user: string, raw: unknown) {
  const { offset, limit } = pagination(objectInput(raw ?? {}, ['limit', 'offset']));
  const total = (
    await c.query('SELECT count(*)::int AS n FROM fan_media_operations WHERE org_id=$1', [org])
  ).rows[0].n;
  const result = await c.query(
    `SELECT o.id, a.filename, u.display_name AS actor, o.action, o.reason, o.created_at AS "createdAt"
    FROM fan_media_operations o JOIN users u ON u.id=o.actor_id
    JOIN fan_media_assets a ON a.org_id=o.org_id AND a.id=o.asset_id
    WHERE o.org_id=$1 ORDER BY o.created_at DESC,o.id DESC LIMIT $2 OFFSET $3`,
    [org, limit, offset],
  );
  return {
    total,
    items: result.rows.map((row) => ({ ...row, action: actionLabels[row.action] ?? row.action })),
  };
}
