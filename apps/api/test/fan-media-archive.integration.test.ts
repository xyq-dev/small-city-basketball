import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, test, expect } from 'vitest';
import { closeHarness, createHarness, type Harness } from './p04-support.js';
import { published } from './p05-support.js';
import { call, data, error } from './support.js';

let h: Harness, root: string, eventId: string, matchId: string, start: string, day: string;
let seq = 0;
async function insert(
  captured: string | null,
  count = 1,
  extra: {
    media?: string;
    eventId?: string;
    matchId?: string;
    digest?: string;
    rejected?: boolean;
  } = {},
) {
  const batch = randomUUID(),
    label = '投稿' + ++seq;
  await h.api.pool.query(
    `INSERT INTO fan_media_batches (id,org_id,event_id,contributor_id,client_batch_id,display_name,captured_at,source)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      batch,
      h.owner.orgId,
      extra.eventId ?? null,
      h.leader.id,
      randomUUID(),
      label,
      captured,
      extra.eventId ? 'EVENT' : 'DIRECT',
    ],
  );
  const result = await h.api.pool.query<{ id: string }>(
    `INSERT INTO fan_media_assets
 (id,batch_id,org_id,event_id,match_id,contributor_id,client_asset_id,kind,category,filename,
 byte_length,credit_name,people_clearance,status,bytes_received,uploaded_at,source,media_created_at,sha256)
 SELECT gen_random_uuid(),$1,$2,$3,$4,$5,gen_random_uuid(),'video','drive',$6::text||n||'.mp4',
  256,'合成投稿','not_required',$7,256,'2026-01-01T00:00:00+08:00',$8,$9,$10 FROM generate_series(1,$11::int) n RETURNING id`,
    [
      batch,
      h.owner.orgId,
      extra.eventId ?? null,
      extra.matchId ?? null,
      h.leader.id,
      label,
      extra.rejected ? 'rejected' : 'accepted',
      extra.eventId ? 'EVENT' : 'DIRECT',
      extra.media ?? null,
      extra.digest ?? null,
      count,
    ],
  );
  return result.rows[0]!.id;
}
async function list(q = '') {
  const res = await call(h.api, 'get', root + '/archive' + q, { cookie: h.owner.cookie });
  return data<{
    items: Record<string, any>[];
    day: string;
    total: number;
    globalPending: number;
    counts: { all: number; pending: number };
    teams: string[];
    contributors: { id: string; name: string }[];
    days: { day: string; videos: number }[];
  }>(res);
}
function post(body: object) {
  return call(h.api, 'post', root + '/archive', { cookie: h.owner.cookie, body });
}
beforeAll(async () => {
  h = await createHarness(4);
  const fixture = await published(h, h.teams.slice(0, 2));
  root = '/v1/orgs/' + h.owner.orgId + '/fan-media';
  eventId = fixture.event.event.id;
  const match = fixture.matches[0]!;
  matchId = match.id;
  start = match.startsAt;
  day = new Date(Date.parse(start) + 8 * 3600_000).toISOString().slice(0, 10);
}, 180_000);
afterAll(async () => {
  if (h) await closeHarness(h);
});

test('full-library paging, Beijing day rollover and late uploads use valid capture metadata', async () => {
  const old = await insert('2025-12-31T15:59:59Z', 1, { media: '2026-01-01T13:15:00Z' });
  await insert(null, 1, { media: '2025-12-31T16:00:00Z' });
  await insert(null, 401);
  const first = await list('?day=latest&kind=video&limit=6');
  expect(first.day).toBe('2026-01-01');
  expect(first.total).toBe(402);
  expect(first.globalPending).toBe(403);
  expect(first.days).toContainEqual(expect.objectContaining({ day: '2025-12-31', videos: 1 }));
  expect(first.items.find((a) => a.basis === 'upload')).toMatchObject({ pending: true });
  const late = await list('?day=2025-12-31');
  expect(late.items).toMatchObject([{ id: old, basis: 'capture', day: '2025-12-31' }]);
  expect((await list('?day=2026-01-01&limit=6&offset=400')).items).toHaveLength(2);
});
test('direct upload matches one published game by time, without expanding event access', async () => {
  const id = await insert(start);
  const linked = await insert(null, 1, { eventId, matchId });
  const rows = await list('?day=' + day + '&eventId=' + eventId);
  expect(rows.items.find((a) => a.id === linked)).toMatchObject({ basis: 'match', pending: false });
  expect(rows.items.find((a) => a.id === id)).toMatchObject({
    archiveMatchId: matchId,
    pending: false,
    assignedEventId: null,
    eventId: null,
  });
  expect(rows.teams).toHaveLength(2);
  const q = new URLSearchParams({
    team: rows.teams[0]!,
    matchId,
    contributor: rows.contributors[0]!.id,
    kind: 'video',
  });
  expect((await list('?' + q)).total).toBe(2);
  expect((await list('?' + q + '&q=其他文件')).total).toBe(0);
  expect((await list('?matchId=' + randomUUID())).total).toBe(0);
});
test('scoped correction, removal and metadata editing preserve original identity, history is org-only', async () => {
  const id = await insert(null),
    ids = [id];
  const command = { action: 'assign', ids, day, eventId, matchId };
  error(await post({ ...command, ids: [id, randomUUID()] }), 404);
  error(await post({ ...command, day: '2025-01-01' }), 422);
  error(await post({ ...command, eventId: randomUUID() }), 404);
  error(await post({ ...command, ids: [id, id] }), 422);
  data(await post(command));
  const edited = {
    action: 'edit',
    ids,
    name: '终场得分',
    note: '替补席',
    tags: ['绝杀', '绝杀', '黄坡'],
  };
  data(await post(edited));
  const rows = await list('?q=' + encodeURIComponent('绝杀'));
  expect(rows.items).toMatchObject([
    {
      id,
      basis: 'manual',
      archiveName: edited.name,
      archiveNote: edited.note,
      tags: ['绝杀', '黄坡'],
      eventId: null,
      assignedEventId: null,
      pending: false,
    },
  ]);
  data(await post({ action: 'unassign', ids }));
  expect((await list('?q=' + encodeURIComponent('终场得分') + '&tab=pending')).items).toMatchObject(
    [{ id, day: null, basis: 'unknown', pending: true }],
  );
  const records = data<{ items: { action: string }[] }>(
    await call(h.api, 'get', root + '/archive/history', { cookie: h.owner.cookie }),
  );
  expect(records.items.slice(0, 3).map((r) => r.action)).toEqual([
    '移出归档',
    '编辑信息',
    '调整归档',
  ]);
  for (const suffix of ['/archive', '/archive/history']) {
    error(await call(h.api, 'get', root + suffix, { cookie: h.otherOwner.cookie }), 403);
  }
  error(
    await call(h.api, 'post', root + '/archive', { cookie: h.otherOwner.cookie, body: edited }),
    403,
  );
  error(await post({ ...edited, name: 'x'.repeat(121) }), 422);
  error(
    await call(h.api, 'get', root + '/archive?day=2026-02-30', { cookie: h.owner.cookie }),
    422,
  );
});
test('only a matching digest marks a duplicate and trashed records leave the index', async () => {
  const digest = '1'.repeat(64);
  const first = await insert(null, 1, { digest });
  const second = await insert(null, 1, { digest, rejected: true });
  const page = await list('?tab=duplicate');
  expect(page.items.map((a) => a.id)).toEqual([second]);
  data(
    await call(h.api, 'post', root + '/trash', {
      cookie: h.owner.cookie,
      body: { action: 'trash', ids: [first] },
    }),
  );
  const active = await list('?tab=duplicate');
  expect(active.total).toBe(0);
  error(await post({ action: 'unassign', ids: [first] }), 404);
});
test('overlapping fixtures leave direct files pending, explicit fixture wins, and end times are exclusive', async () => {
  // Two distinct competitions on separate courts at the same instant.
  h.nextDate--;
  const other = await published(h, h.teams.slice(2));
  expect(other.matches[0]!.startsAt).toBe(start);
  const unknown = await insert(null, 1, { media: start });
  const known = await insert(start, 1, { eventId, matchId });
  const rows = await list('?day=' + day);
  expect(rows.items.find((a) => a.id === unknown)).toMatchObject({
    archiveMatchId: null,
    pending: true,
    timeSource: 'file',
  });
  expect(rows.items.find((a) => a.id === known)).toMatchObject({
    archiveMatchId: matchId,
    pending: false,
    basis: 'match',
    timeSource: 'batch',
  });
  const end = (
    await h.api.pool.query('SELECT max(ends_at) AS finish FROM published_matches WHERE org_id=$1', [
      h.owner.orgId,
    ])
  ).rows[0].finish;
  const after = await insert(new Date(end).toISOString());
  expect((await list('?day=' + day)).items.find((a) => a.id === after)).toMatchObject({
    archiveMatchId: null,
    pending: true,
  });
});

test('queue refresh filters exact IDs with fresh organization, trash and grant checks', async () => {
  const a = await insert(null),
    b = await insert(null);
  const lookup = async (ids: string, cookie = h.owner.cookie) =>
    call(h.api, 'get', root + '/library?ids=' + ids, { cookie });
  const outside = randomUUID();
  const expected = data<{ items: { id: string; canDownloadForEditing: boolean }[] }>(
    await lookup([a, b, outside].join(',')),
  );
  expect(expected.items.map((row) => row.id).sort()).toEqual([a, b].sort());
  expect(expected.items.every((row) => !row.canDownloadForEditing)).toBe(true);
  data(
    await call(h.api, 'post', root + '/trash', {
      cookie: h.owner.cookie,
      body: { action: 'trash', ids: [b] },
    }),
  );
  expect(data(await lookup(a + ',' + b))).toMatchObject({ items: [{ id: a }] });
  error(await lookup(a, h.otherOwner.cookie), 403);
  error(await lookup(Array(81).fill(a).join(',')), 422);
  error(await lookup(''), 422);
});
