import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { SCB_FAN_MEDIA_SERVICE } from '../src/fan-media-controller.js';
import type { FanMediaService } from '../src/fan-media-service.js';
import { MemoryFanStore } from '../src/fan-media-store.js';
import { closeHarness, createHarness, type Harness } from './p04-support.js';
import { call, createEvent, data, error } from './support.js';

class LostAckStore extends MemoryFanStore {
  failAfterDelete = false;
  calls: string[] = [];
  override async delete(key: string) {
    this.calls.push(key);
    await super.delete(key);
    if (this.failAfterDelete) {
      this.failAfterDelete = false;
      throw Error('simulated lost acknowledgement');
    }
  }
}

const store = new LostAckStore();
let h: Harness;
let root: string;
let service: FanMediaService;
let intake: { org_id: string | null; auto_when_single_org: boolean };
beforeAll(async () => {
  h = await createHarness(0, { fanStore: store });
  root = '/v1/orgs/' + h.owner.orgId + '/fan-media';
  service = h.api.app.get(SCB_FAN_MEDIA_SERVICE);
  intake = (
    await h.api.pool.query(
      'SELECT org_id,auto_when_single_org FROM fan_media_intake WHERE singleton=true',
    )
  ).rows[0];
  await h.api.pool.query(
    'UPDATE fan_media_intake SET org_id=$1, auto_when_single_org=false WHERE singleton=true',
    [h.owner.orgId],
  );
}, 180_000);
afterAll(async () => {
  if (h) {
    if (intake)
      await h.api.pool.query(
        'UPDATE fan_media_intake SET org_id=$1,auto_when_single_org=$2 WHERE singleton=true',
        [intake.org_id, intake.auto_when_single_org],
      );
    await closeHarness(h);
  }
});

async function submit(red: number) {
  const { leader, api } = h;
  const raw = await sharp({
    create: { width: 30, height: 20, channels: 3, background: { r: red, g: 50, b: 90 } },
  })
    .jpeg({ quality: 100 })
    .toBuffer();
  const { id } = data<{ id: string }>(
    await call(api, 'post', '/v1/fan-media/assets', {
      cookie: leader.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        filename: '篮球.jpg',
        kind: 'image',
        byteLength: raw.length,
        promoConsent: true,
      },
    }),
    201,
  );
  const path = '/v1/fan-media/assets/' + id;
  data(
    await call(api, 'put', path + '/parts/1', {
      cookie: leader.cookie,
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-part-sha256': createHash('sha256').update(raw).digest('hex'),
      },
      body: raw,
    }),
  );
  const done = data<{ status: string }>(
    await call(api, 'post', path + '/complete', { cookie: leader.cookie }),
  );
  return { id, path, raw, status: done.status };
}
const get = (path: string, user = h.owner) =>
  call(h.api, 'get', root + path, { cookie: user.cookie });
const command = (action: string, ids: string[], extra = {}, user = h.owner) =>
  call(h.api, 'post', root + '/trash', { cookie: user.cookie, body: { action, ids, ...extra } });
const state = async (id: string) =>
  (await h.api.pool.query('SELECT * FROM fan_media_assets WHERE id=$1', [id])).rows[0];
const project = (assetId: string) =>
  call(h.api, 'post', root + '/projects', {
    cookie: h.owner.cookie,
    headers: { 'x-project-user': h.owner.id },
    body: {
      id: randomUUID(),
      name: '比赛集锦',
      version: 0,
      shots: [{ assetId, startMs: 0, endMs: null, note: '' }],
    },
  });
const list = async () =>
  data<{
    total: number;
    items: { id: string; trashedAt: string; expiresAt: string; purgeRequested: boolean }[];
  }>(await get('/trash'));
const library = async () =>
  data<{ items: { id: string }[] }>(await get('/library')).items.map((a) => a.id);

test('admin-only, tenant-scoped trash, blocked access, 30-day restore and contributor withdrawal', async () => {
  const { id, path, raw } = await submit(20);
  error(await get('/trash', h.otherOwner), 403);
  error(await command('trash', [id], {}, h.otherOwner), 403);
  error(await get('/trash', h.leader), 404);
  error(
    await call(h.api, 'post', '/v1/orgs/' + h.otherOwner.orgId + '/fan-media/trash', {
      cookie: h.otherOwner.cookie,
      body: { action: 'trash', ids: [id] },
    }),
    404,
  );
  error(await command('trash', [id, randomUUID()]), 404);
  error(
    await command('purge', [id], { confirm: '永久删除', trashedAt: new Date().toISOString() }),
    409,
  );
  expect(await library()).toContain(id);
  data(await command('trash', [id], { reason: '重复投稿' }));
  error(await command('trash', [id]), 409);
  expect(await library()).not.toContain(id);
  const row = (await list()).items.find((a) => a.id === id)!;
  expect(row).toMatchObject({ id, reason: '重复投稿', purgeRequested: false });
  expect(Date.parse(row.expiresAt) - Date.parse(row.trashedAt)).toBe(30 * 86400000);
  expect(row).not.toHaveProperty('cos_key');
  for (const suffix of ['preview', 'original?purpose=internal_edit']) {
    error(await get('/items/' + id + '/' + suffix), 404);
  }
  error(await call(h.api, 'get', path + '/content', { cookie: h.leader.cookie }), 404);
  error(
    await call(h.api, 'post', root + '/items/' + id + '/review', {
      cookie: h.owner.cookie,
      body: { command: 'approve' },
    }),
    404,
  );
  error(await project(id), 404);
  await service.sweepTrash();
  expect((await state(id)).purged_at).toBeNull();
  data(await command('restore', [id]));
  expect((await get('/items/' + id + '/preview')).body).toEqual(raw);
  expect(await library()).toContain(id);
  expect((await state(id)).status).toBe('pending_review');
  data(await command('trash', [id]));
  error(await command('purge', [id], { confirm: '永久删除', trashedAt: row.trashedAt }), 409);
  data(
    await call(h.api, 'post', path + '/commands', {
      cookie: h.leader.cookie,
      body: { command: 'withdraw', purpose: 'submission' },
    }),
  );
  data(await command('restore', [id]));
  expect((await state(id)).status).toBe('withdrawn');
  error(await get('/items/' + id + '/preview'), 404);
});

test('all-or-nothing protection for project and granted pack references, including concurrent addition', async () => {
  const a = await submit(35);
  const b = await submit(52);
  const packItem = await submit(68);
  data(await project(a.id));
  error(await command('trash', [b.id, a.id]), 409);
  expect((await state(b.id)).trashed_at).toBeNull();
  data(
    await call(h.api, 'post', root + '/items/' + packItem.id + '/review', {
      cookie: h.owner.cookie,
      body: { command: 'approve' },
    }),
  );
  const pack = data<{ included: string[] }>(
    await call(h.api, 'post', root + '/packs', {
      cookie: h.owner.cookie,
      body: { assetIds: [packItem.id], purpose: 'promo', name: '宣传' },
    }),
    201,
  );
  expect(pack.included).toEqual([packItem.id]);
  error(await command('trash', [packItem.id]), 409);
  const [saved, trashed] = await Promise.all([project(b.id), command('trash', [b.id])]);
  expect([
    [200, 409],
    [404, 200],
  ]).toContainEqual([saved.status, trashed.status]);
  if (trashed.status === 200) data(await command('restore', [b.id]));
});

test('pending disposal is irreversible, retries a lost COS acknowledgement and finally frees digest', async () => {
  const { id } = await submit(100);
  const key = (await state(id)).cos_key;
  data(await command('trash', [id]));
  error(await command('purge', [id]), 422);
  error(await command('purge', [id], { confirm: '删除' }), 422);
  error(await command('purge', [id], { confirm: '永久删除' }), 422);
  const { trashedAt } = (await list()).items.find((a) => a.id === id)!;
  data(await command('purge', [id], { confirm: '永久删除', trashedAt }));
  expect(store.calls).not.toContain(key);
  error(await command('restore', [id]), 409);
  store.failAfterDelete = true;
  await service.sweepTrash();
  const afterLost = await state(id);
  expect(afterLost.purged_at).toBeNull();
  expect(afterLost.purge_requested_at).toBeTruthy();
  expect(afterLost.purge_retry_at).toBeTruthy();
  error(await command('restore', [id]), 409);
  await service.sweepTrash();
  expect(store.calls.filter((k) => k === key)).toHaveLength(1);
  await h.api.pool.query(
    "UPDATE fan_media_assets SET purge_retry_at=clock_timestamp()-interval '1 minute' WHERE id=$1",
    [id],
  );
  await Promise.all([service.sweepTrash(), service.sweepTrash()]);
  expect(store.calls.filter((k) => k === key)).toHaveLength(2);
  expect((await state(id)).purged_at).toBeTruthy();
  expect((await list()).items.find((a) => a.id === id)).toBeUndefined();
  error(await command('restore', [id]), 404);
  expect((await submit(100)).status).toBe('pending_review');
  const actions = await h.api.pool.query(
    "SELECT action FROM audit_logs WHERE resource_id=$1 AND action IN ('fan_media.trashed','fan_media.purge_requested','fan_media.purged') ORDER BY created_at",
    [id],
  );
  expect(actions.rows.map((a) => a.action)).toEqual([
    'fan_media.trashed',
    'fan_media.purge_requested',
    'fan_media.purged',
  ]);
});

test('deadline measured by database time and independent of uploads, no wrong object deletion', async () => {
  const { id } = await submit(134);
  const other = await submit(173);
  const key = (await state(id)).cos_key;
  const otherKey = (await state(other.id)).cos_key;
  data(await command('trash', [id]));
  await h.api.pool.query(
    "UPDATE fan_media_assets SET trashed_at=clock_timestamp()-interval '719 hours' WHERE id=$1",
    [id],
  );
  await service.sweepTrash();
  expect(store.calls).not.toContain(key);
  await h.api.pool.query(
    "UPDATE fan_media_assets SET trashed_at=clock_timestamp()-interval '720 hours',cos_key=$2 WHERE id=$1",
    [id, otherKey],
  );
  error(await command('restore', [id]), 409);
  await service.sweepTrash();
  expect(store.calls).not.toContain(otherKey);
  expect((await state(id)).purged_at).toBeNull();
  await h.api.pool.query('UPDATE fan_media_assets SET cos_key=$2,purge_retry_at=NULL WHERE id=$1', [
    id,
    key,
  ]);
  await service.sweepTrash();
  expect(store.calls).toContain(key);
  expect((await state(id)).purged_at).toBeTruthy();
  expect((await get('/items/' + other.id + '/preview')).body).toEqual(other.raw);
});

test('export only uses the current event and protects assets newly eligible for the pack', async () => {
  const { api, owner } = h;
  const { id } = await submit(208);
  const cookie = owner.cookie;
  const first = await createEvent(api, owner, '原赛区');
  const other = await createEvent(api, owner, '新赛区');
  const assign = async (eventId: string) =>
    data(await call(api, 'post', root + '/items/' + id + '/assign', { cookie, body: { eventId } }));
  await assign(first.id);
  const path = '/v1/orgs/' + owner.orgId + '/events/' + first.id + '/fan-media/packs';
  const pack = data<{ id: string; excluded: string[] }>(
    await call(api, 'post', path, {
      cookie,
      body: { name: '赛后集锦', purpose: 'promo', assetIds: [id] },
    }),
    201,
  );
  expect(pack.excluded).toEqual([id]);
  data(
    await call(api, 'post', root + '/items/' + id + '/review', {
      cookie,
      body: { command: 'approve' },
    }),
  );
  const exportNow = () => service.exportPack(cookie, owner.orgId, first.id, pack.id);
  expect((await exportNow()).manifest.files.map((f) => f.assetId)).toEqual([id]);
  error(await command('trash', [id]), 409);
  await assign(other.id);
  expect((await exportNow()).manifest.files).toEqual([]);
});
