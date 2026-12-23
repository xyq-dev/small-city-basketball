import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { migrate } from '../src/database/migrate.js';
import { ApiError } from '../src/errors.js';
import { MemoryFanStore } from '../src/fan-media-store.js';
import { hashPassword } from '../src/security.js';
import { closeHarness, createHarness, type Harness } from './p04-support.js';
import { PASSWORD, call, createEvent, data, error, login, type User } from './support.js';

function sha256(body: Buffer) {
  return createHash('sha256').update(body).digest('hex');
}

class FlakyHashStore extends MemoryFanStore {
  readonly types = new Map<string, string>();
  failures = 0;
  blockInitiate = false;
  override async initiate(key: string, contentType: string) {
    if (this.blockInitiate)
      throw new ApiError(503, 'MEDIA_STORAGE_UNAVAILABLE', '素材云存储暂不可用，请稍后重试');
    this.types.set(key, contentType);
    return super.initiate(key, contentType);
  }
  override async hash(key: string, maxBytes: number) {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error('synthetic database write failed after the object was stored');
    }
    return super.hash(key, maxBytes);
  }
}

async function person(h: Harness, label: string): Promise<User> {
  const id = randomUUID();
  const email = `direct-${label}-${randomUUID().slice(0, 8)}@example.test`;
  await h.api.pool.query(
    'INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)',
    [id, email, `村民${label}`, await hashPassword(PASSWORD)],
  );
  const user = { id, orgId: '', email, cookie: '' };
  user.cookie = await login(h.api, user);
  return user;
}

async function jpeg(red: number) {
  return sharp({
    create: { width: 24, height: 16, channels: 3, background: { r: red, g: 40, b: 90 } },
  })
    .jpeg()
    .toBuffer();
}

async function upload(
  h: Harness,
  user: User,
  filename: string,
  body: Buffer,
  kind: 'image' | 'video' = 'image',
  extra: Record<string, unknown> = {},
) {
  const created = data<{ id: string; source: string; eventId: string | null; status: string }>(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: user.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        filename,
        kind,
        byteLength: body.length,
        durationMs: kind === 'video' ? 1000 : null,
        ...extra,
      },
    }),
    201,
  );
  await call(h.api, 'put', `/v1/fan-media/assets/${created.id}/parts/1`, {
    cookie: user.cookie,
    headers: { 'Content-Type': 'application/octet-stream', 'x-part-sha256': sha256(body) },
    body,
  });
  return created;
}

async function binaryGet(h: Harness, url: string, cookie: string) {
  const response = await request(h.api.app.getHttpServer())
    .get(url)
    .set('Cookie', cookie)
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    });
  if (response.status >= 400 && Buffer.isBuffer(response.body)) {
    response.body = JSON.parse(response.body.toString('utf8'));
  }
  return response;
}

let h: Harness;
let villager: User;
let stranger: User;
const flaky = new FlakyHashStore();

beforeAll(async () => {
  h = await createHarness(0, { fanStore: flaky });
  villager = await person(h, '投稿');
  stranger = await person(h, '旁观');
}, 180_000);

afterAll(async () => {
  if (h) await closeHarness(h);
});

test('a villager uploads without any event and the library can review the original', async () => {
  const events = await h.api.pool.query<{ n: string }>(
    'SELECT count(*)::text AS n FROM events WHERE org_id=$1',
    [h.owner.orgId],
  );
  expect(events.rows[0]?.n).toBe('0');
  const migration = await h.api.pool.query(
    `SELECT name FROM schema_migrations WHERE name LIKE '064_%'`,
  );
  expect(migration.rows.map((row) => row.name)).toEqual(['064_fan_direct_upload.sql']);
  expect(await migrate(h.api.pool)).toEqual([]);
  await h.api.pool.query(
    'UPDATE fan_media_intake SET org_id=NULL, auto_when_single_org=false WHERE singleton=true',
  );

  error(await call(h.api, 'get', '/v1/fan-media/limits', { cookie: villager.cookie }), 409);
  error(
    await call(h.api, 'put', `/v1/orgs/${h.owner.orgId}/fan-media/intake`, {
      cookie: h.owner.cookie,
      body: { orgId: h.owner.orgId },
    }),
    403,
  );
  await h.api.pool.query(
    `INSERT INTO platform_operators(user_id,status,maintenance_actor_id,reason)
     VALUES($1,'ACTIVE',$1,'合成素材接收配置')`,
    [h.owner.id],
  );
  const saved = data<{ orgId: string; autoWhenSingleOrg: boolean }>(
    await call(h.api, 'put', `/v1/orgs/${h.owner.orgId}/fan-media/intake`, {
      cookie: h.owner.cookie,
      body: { orgId: h.owner.orgId, autoWhenSingleOrg: false },
    }),
  );
  expect(saved).toEqual({ orgId: h.owner.orgId, autoWhenSingleOrg: false });
  const limits = data<{ direct: boolean; eventId: null }>(
    await call(h.api, 'get', '/v1/fan-media/limits', { cookie: villager.cookie }),
  );
  expect(limits.direct).toBe(true);
  expect(limits.eventId).toBeNull();
  error(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: villager.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        filename: '太大.jpg',
        kind: 'image',
        byteLength: 11 * 1024 * 1024,
      },
    }),
    422,
  );
  error(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: villager.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        filename: '坏.jpg',
        kind: 'image',
        byteLength: 32,
      },
    }).then(async (created) => {
      const id = data<{ id: string }>(created, 201).id;
      return call(h.api, 'put', `/v1/fan-media/assets/${id}/parts/1`, {
        cookie: villager.cookie,
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-part-sha256': sha256(Buffer.alloc(32, 1)),
        },
        body: Buffer.alloc(32, 1),
      });
    }),
    422,
  );

  const photoBody = await jpeg(20);
  const otherBody = await jpeg(180);
  const photo = await upload(h, villager, '现场.jpg', photoBody, 'image', { promoConsent: true });
  expect(photo).toMatchObject({ source: 'DIRECT', eventId: null, status: 'uploading' });
  const again = await call(h.api, 'post', '/v1/fan-media/assets', {
    cookie: villager.cookie,
    body: {
      clientBatchId: randomUUID(),
      clientAssetId: (
        await h.api.pool.query<{ client_asset_id: string }>(
          'SELECT client_asset_id FROM fan_media_assets WHERE id=$1',
          [photo.id],
        )
      ).rows[0]?.client_asset_id,
      filename: '现场.jpg',
      kind: 'image',
      byteLength: photoBody.length,
    },
  });
  expect(data<{ id: string }>(again).id).toBe(photo.id);

  const completed = data<{ status: string; uploadedAt: string; capturedAt: null; sha256: string }>(
    await call(h.api, 'post', `/v1/fan-media/assets/${photo.id}/complete`, {
      cookie: villager.cookie,
    }),
  );
  expect(completed.status).toBe('pending_review');
  expect(completed.capturedAt).toBeNull();
  expect(completed.sha256).toBe(sha256(photoBody));
  expect(completed.uploadedAt).toEqual(expect.any(String));

  const sameName = await upload(h, villager, '现场.jpg', otherBody);
  const second = data<{ id: string; status: string; sha256: string }>(
    await call(h.api, 'post', `/v1/fan-media/assets/${sameName.id}/complete`, {
      cookie: villager.cookie,
    }),
  );
  expect(second.status).toBe('pending_review');
  expect(second.sha256).not.toBe(completed.sha256);

  const pending = await upload(h, villager, '未完成.jpg', await jpeg(9));
  const library = data<{ items: { id: string; uploadedAt: string; source: string }[] }>(
    await call(h.api, 'get', `/v1/orgs/${h.owner.orgId}/fan-media/library?source=DIRECT`, {
      cookie: h.owner.cookie,
    }),
  );
  expect(library.items.some((item) => item.id === pending.id)).toBe(false);
  expect(library.items.length).toBeGreaterThan(1);
  const newest = library.items[0]?.uploadedAt ?? '';
  const older = library.items[1]?.uploadedAt ?? '';
  expect(newest >= older).toBe(true);
  expect(library.items.every((item) => item.source === 'DIRECT')).toBe(true);

  const mine = data<{ items: { id: string; uploadedAt: string }[] }>(
    await call(h.api, 'get', '/v1/fan-media/mine', { cookie: villager.cookie }),
  );
  expect(mine.items.some((item) => item.id === photo.id)).toBe(true);
  error(await call(h.api, 'get', '/v1/fan-media/mine'), 401);
  error(
    await call(h.api, 'get', `/v1/orgs/${h.owner.orgId}/fan-media/library`, {
      cookie: stranger.cookie,
    }),
    404,
  );
  error(
    await call(h.api, 'get', `/v1/orgs/${h.otherOwner.orgId}/fan-media/library`, {
      cookie: h.owner.cookie,
    }),
    404,
  );

  const preview = await binaryGet(
    h,
    `/v1/orgs/${h.owner.orgId}/fan-media/items/${photo.id}/preview`,
    h.owner.cookie,
  );
  expect(preview.status).toBe(200);
  expect(sha256(preview.body)).toBe(sha256(photoBody));
  error(
    await binaryGet(
      h,
      `/v1/orgs/${h.owner.orgId}/fan-media/items/${photo.id}/preview`,
      stranger.cookie,
    ),
    404,
  );

  const accepted = data<{ status: string }>(
    await call(h.api, 'post', `/v1/orgs/${h.owner.orgId}/fan-media/items/${photo.id}/review`, {
      cookie: h.owner.cookie,
      body: { command: 'approve', reason: '审核入库' },
    }),
  );
  expect(accepted.status).toBe('accepted');
  error(
    await call(h.api, 'post', `/v1/orgs/${h.owner.orgId}/fan-media/items/${photo.id}/review`, {
      cookie: villager.cookie,
      body: { command: 'approve', reason: '自己审' },
    }),
    404,
  );

  const original = await binaryGet(
    h,
    `/v1/orgs/${h.owner.orgId}/fan-media/items/${photo.id}/original?purpose=promo`,
    h.owner.cookie,
  );
  expect(original.status).toBe(200);
  expect(sha256(original.body)).toBe(sha256(photoBody));
  error(
    await binaryGet(
      h,
      `/v1/orgs/${h.owner.orgId}/fan-media/items/${photo.id}/original?purpose=commercial&brand=品牌&channel=短视频`,
      h.owner.cookie,
    ),
    403,
  );

  const packed = data<{ included: string[]; excluded: { id: string }[] }>(
    await call(h.api, 'post', `/v1/orgs/${h.owner.orgId}/fan-media/packs`, {
      cookie: h.owner.cookie,
      body: { name: '首页直传剪辑包', purpose: 'promo', assetIds: [photo.id, second.id] },
    }),
    201,
  );
  expect(packed.included).toEqual([photo.id]);
  expect(packed.excluded.map((item) => item.id)).toEqual([second.id]);

  const root = `/v1/orgs/${h.owner.orgId}/fan-media`;
  const getState = async (cookie: string) => call(h.api, 'get', root + '/workbench', { cookie });
  error(await getState(stranger.cookie), 404);
  expect(data(await getState(h.otherOwner.cookie))).toMatchObject({ packs: [], downloads: [] });
  error(
    await call(h.api, 'get', `/v1/orgs/${h.otherOwner.orgId}/fan-media/workbench`, {
      cookie: h.owner.cookie,
    }),
    404,
  );
  const state = data<{
    packs: { id: string; assetIds: string[] }[];
    downloads: { assetId: string }[];
    events: unknown[];
  }>(await getState(h.owner.cookie));
  expect(state.events).toHaveLength(0);
  expect(state.packs[0]?.assetIds).toEqual([photo.id]);
  expect(state.downloads.map((d) => d.assetId)).toEqual([photo.id]);
  const append = {
    packId: state.packs[0]?.id,
    name: '首页直传剪辑包',
    purpose: 'promo',
    assetIds: [photo.id, photo.id, second.id],
  };
  const added = data<{ included: string[]; excluded: { id: string }[] }>(
    await call(h.api, 'post', root + '/packs', { cookie: h.owner.cookie, body: append }),
    201,
  );
  expect(added.included).toEqual([photo.id]);
  expect(added.excluded.map((x) => x.id)).toEqual([second.id]);
  error(
    await call(h.api, 'post', root + '/packs', {
      cookie: h.owner.cookie,
      body: { ...append, packId: randomUUID() },
    }),
    404,
  );
  error(
    await call(h.api, 'post', root + '/packs', {
      cookie: h.owner.cookie,
      body: { ...append, purpose: 'commercial', brand: '测试', channels: ['视频号'] },
    }),
    422,
  );
  const olderPage = data<{ items: { id: string; promoUse: { ok: boolean } }[] }>(
    await call(h.api, 'get', root + '/library?before=' + second.id, { cookie: h.owner.cookie }),
  );
  expect(olderPage.items.find((i) => i.id === photo.id)?.promoUse.ok).toBe(true);
  expect(olderPage.items.some((i) => i.id === second.id)).toBe(false);
  const range = await request(h.api.app.getHttpServer())
    .get(root + '/items/' + photo.id + '/original?purpose=promo')
    .set('Cookie', h.owner.cookie)
    .set('Range', 'bytes=2-9');
  expect(range.status).toBe(206);
  expect(range.body).toEqual(photoBody.subarray(2, 10));
  const denied = await request(h.api.app.getHttpServer())
    .get(root + '/items/' + second.id + '/original?purpose=promo')
    .set('Cookie', h.owner.cookie)
    .set('Range', 'bytes=2-9');
  expect(denied.status).toBe(403);
  const stillNone = await h.api.pool.query<{ n: string }>(
    'SELECT count(*)::text AS n FROM events WHERE org_id=$1',
    [h.owner.orgId],
  );
  expect(stillNone.rows[0]?.n).toBe('0');
  const stored = await h.api.pool.query<{
    cos_key: string;
    uploaded_at: Date;
    captured_at: Date | null;
  }>(
    'SELECT cos_key, uploaded_at, b.captured_at FROM fan_media_assets a JOIN fan_media_batches b ON b.id=a.batch_id WHERE a.id=$1',
    [photo.id],
  );
  expect(stored.rows[0]?.cos_key).toMatch(
    new RegExp(`/direct/${h.owner.orgId}/\\d{4}/\\d{2}/\\d{2}/${photo.id}\\.jpg$`),
  );
  expect(stored.rows[0]?.uploaded_at).toBeInstanceOf(Date);
  expect(stored.rows[0]?.captured_at).toBeNull();

  await expect(
    h.api.pool.query(
      `INSERT INTO fan_media_batches(id,org_id,event_id,contributor_id,client_batch_id,display_name,source,public_event_id)
       VALUES($1,$2,NULL,$3,$4,'现场球迷','DIRECT','not-an-event')`,
      [randomUUID(), h.owner.orgId, villager.id, randomUUID()],
    ),
  ).rejects.toThrow();
});

test('a failed checksum does not report success and a later retry can finish', async () => {
  const body = await jpeg(70);
  const created = await upload(h, villager, '重试.jpg', body);
  flaky.failures = 1;
  const failed = await call(h.api, 'post', `/v1/fan-media/assets/${created.id}/complete`, {
    cookie: villager.cookie,
  });
  expect(failed.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(failed.body)).not.toContain('pending_review');
  const hidden = data<{ items: { id: string }[] }>(
    await call(h.api, 'get', `/v1/orgs/${h.owner.orgId}/fan-media/library`, {
      cookie: h.owner.cookie,
    }),
  );
  expect(hidden.items.some((item) => item.id === created.id)).toBe(false);
  const done = data<{ status: string; sha256: string }>(
    await call(h.api, 'post', `/v1/fan-media/assets/${created.id}/complete`, {
      cookie: villager.cookie,
    }),
  );
  expect(done).toMatchObject({ status: 'pending_review', sha256: sha256(body) });
});

test('storage that cannot accept an object does not report a successful upload', async () => {
  const body = await jpeg(3);
  const created = data<{ id: string; status: string }>(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: villager.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        filename: '云.jpg',
        kind: 'image',
        byteLength: body.length,
      },
    }),
    201,
  );
  expect(created.status).toBe('uploading');
  flaky.blockInitiate = true;
  try {
    error(
      await call(h.api, 'put', `/v1/fan-media/assets/${created.id}/parts/1`, {
        cookie: villager.cookie,
        headers: { 'Content-Type': 'application/octet-stream', 'x-part-sha256': sha256(body) },
        body,
      }),
      503,
    );
  } finally {
    flaky.blockInitiate = false;
  }
  const row = await h.api.pool.query<{ status: string }>(
    'SELECT status FROM fan_media_assets WHERE id=$1',
    [created.id],
  );
  expect(row.rows[0]?.status).toBe('uploading');
  const library = data<{ items: { id: string }[] }>(
    await call(h.api, 'get', `/v1/orgs/${h.owner.orgId}/fan-media/library`, {
      cookie: h.owner.cookie,
    }),
  );
  expect(library.items.some((item) => item.id === created.id)).toBe(false);
});

test('uses detected PNG and QuickTime formats for COS, even with misleading filenames', async () => {
  const png = await sharp(await jpeg(44))
    .png()
    .toBuffer();
  const mov = Buffer.concat([
    Buffer.from([0, 0, 0, 20]),
    Buffer.from('ftypqt  '),
    Buffer.alloc(48),
  ]);
  for (const [body, filename, kind, type, ext] of [
    [png, 'photo.jpg', 'image', 'image/png', 'png'],
    [mov, 'clip.mp4', 'video', 'video/quicktime', 'mov'],
  ] as const) {
    const created = await upload(h, villager, filename, body, kind);
    const {
      rows: [row],
    } = await h.api.pool.query('SELECT cos_key, content_type FROM fan_media_assets WHERE id=$1', [
      created.id,
    ]);
    expect(row.content_type).toBe(type);
    expect(row.cos_key.endsWith('/' + created.id + '.' + ext)).toBe(true);
    expect(flaky.types.get(row.cos_key)).toBe(type);
    const done = data<{ status: string; sha256: string; contentType: string }>(
      await call(h.api, 'post', `/v1/fan-media/assets/${created.id}/complete`, {
        cookie: villager.cookie,
      }),
    );
    expect(done).toMatchObject({
      status: 'pending_review',
      contentType: type,
      sha256: sha256(body),
    });
    const preview = await binaryGet(
      h,
      `/v1/orgs/${h.owner.orgId}/fan-media/items/${created.id}/preview`,
      h.owner.cookie,
    );
    expect(preview.status).toBe(200);
    expect(preview.headers['content-type']).toContain(type);
    expect(preview.body).toEqual(body);
    const original = await binaryGet(
      h,
      `/v1/orgs/${h.owner.orgId}/fan-media/items/${created.id}/original?purpose=internal_edit`,
      h.owner.cookie,
    );
    expect(original.status).toBe(200);
    expect(original.headers['content-type']).toContain(type);
    expect(original.headers['content-disposition']).toMatch(/^attachment;/);
    expect(original.body).toEqual(body);
  }
});

test('new uploads require the first part before initialization and keep its format through retries', async () => {
  const first = Buffer.alloc(5 * 1024 * 1024);
  first.write('ftypqt  ', 4);
  const last = Buffer.alloc(64, 5);
  const created = data<{ id: string }>(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: villager.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        filename: 'clip.mp4',
        kind: 'video',
        byteLength: first.length + last.length,
      },
    }),
    201,
  );
  const part = (index: number, body: Buffer) =>
    call(h.api, 'put', `/v1/fan-media/assets/${created.id}/parts/${index}`, {
      cookie: villager.cookie,
      headers: { 'Content-Type': 'application/octet-stream', 'x-part-sha256': sha256(body) },
      body,
    });
  const count = flaky.types.size;
  error(await part(2, last), 422);
  expect(flaky.types.size).toBe(count);
  expect(data(await part(1, first))).toMatchObject({ replayed: false });
  expect(data(await part(1, first))).toMatchObject({ replayed: true });
  expect(data(await part(2, last))).toMatchObject({ replayed: false });
  expect(flaky.types.size).toBe(count + 1);
  const done = data(
    await call(h.api, 'post', `/v1/fan-media/assets/${created.id}/complete`, {
      cookie: villager.cookie,
    }),
  );
  expect(done).toMatchObject({
    status: 'pending_review',
    contentType: 'video/quicktime',
    sha256: sha256(Buffer.concat([first, last])),
  });
});

test('workbench respects per-event permissions, active membership, self-review and withdrawal', async () => {
  const { api, owner, otherOwner } = h;
  const org = owner.orgId;
  const root = '/v1/orgs/' + org + '/fan-media';
  const a = await createEvent(api, owner, '选片权限甲');
  const b = await createEvent(api, owner, '选片权限乙');
  const foreign = await createEvent(api, otherOwner, '其他机构的比赛');
  await api.pool.query(
    "INSERT INTO organization_memberships(org_id,user_id,role) VALUES($1,$2,'REVIEWER'),($1,$3,'SCORER')",
    [org, villager.id, stranger.id],
  );
  await api.pool.query(
    "INSERT INTO event_staff(org_id,event_id,user_id,role) VALUES($1,$2,$3,'STREAMER'),($1,$4,$3,'REVIEWER')",
    [org, a.id, stranger.id, b.id],
  );
  const create = async (red: number) => {
    const { id } = await upload(h, villager, '新素材.jpg', await jpeg(red), 'image', {
      promoConsent: true,
    });
    data(
      await call(api, 'post', '/v1/fan-media/assets/' + id + '/complete', {
        cookie: villager.cookie,
      }),
    );
    return id;
  };
  const first = await create(118);
  const second = await create(212);
  const path = (id: string) => root + '/items/' + id;
  const assign = (id: string, eventId: string, user: User) =>
    call(api, 'post', path(id) + '/assign', { cookie: user.cookie, body: { eventId } });
  const approve = (id: string, user: User) =>
    call(api, 'post', path(id) + '/review', { cookie: user.cookie, body: { command: 'approve' } });
  const library = async (user: User) =>
    data<{ items: { id: string; canReview: boolean }[] }>(
      await call(api, 'get', root + '/library', { cookie: user.cookie }),
    ).items;
  const events = async (user: User) =>
    data<{ events: { id: string; canAssign: boolean }[] }>(
      await call(api, 'get', root + '/workbench', { cookie: user.cookie }),
    ).events;
  expect(await events(villager)).toEqual([]);
  error(await assign(first, a.id, villager), 404);
  expect((await events(owner)).find((row) => row.id === b.id)?.canAssign).toBe(true);
  await api.pool.query(
    "INSERT INTO event_staff(org_id,event_id,user_id,role) VALUES($1,$2,$3,'REVIEWER'),($1,$4,$3,'STREAMER')",
    [org, a.id, villager.id, b.id],
  );
  const assigned = await events(villager);
  expect(assigned.find((row) => row.id === a.id)?.canAssign).toBe(true);
  expect(assigned.find((row) => row.id === b.id)?.canAssign).toBe(false);
  error(await assign(first, b.id, villager), 404);
  expect(await library(stranger)).toEqual([]);
  error(await assign(first, foreign.id, owner), 404);
  data(await assign(first, a.id, owner));
  data(await assign(second, b.id, owner));
  error(await assign(second, a.id, villager), 404);
  const items = await library(stranger);
  expect(items).toHaveLength(2);
  expect(items.find((x) => x.id === first)?.canReview).toBe(false);
  expect(items.find((x) => x.id === second)?.canReview).toBe(true);
  expect((await library(villager)).find((x) => x.id === first)?.canReview).toBe(false);
  error(await approve(first, villager), 404);
  const internal = (id: string) => path(id) + '/original?purpose=internal_edit';
  const eventCapability = async (user: User) =>
    data<{ items: { id: string; canDownloadForEditing: boolean }[] }>(
      await call(api, 'get', `/v1/orgs/${org}/events/${a.id}/fan-media`, { cookie: user.cookie }),
    ).items.find((item) => item.id === first)?.canDownloadForEditing;
  expect(await eventCapability(owner)).toBe(true);
  expect(await eventCapability(stranger)).toBe(false);
  error(await binaryGet(h, internal(first), stranger.cookie), 404);
  error(await binaryGet(h, internal(second), stranger.cookie), 404);
  const legacy = '/v1/orgs/' + org + '/events/' + a.id + '/fan-media/' + first;
  error(
    await call(api, 'post', legacy + '/review', {
      cookie: villager.cookie,
      body: { command: 'approve' },
    }),
    404,
  );
  error(await approve(first, stranger), 403);
  error(await assign(second, a.id, stranger), 404);
  expect((await binaryGet(h, path(first) + '/preview', stranger.cookie)).status).toBe(200);
  data(await approve(second, stranger));
  data(await approve(first, owner));
  expect(
    (await binaryGet(h, path(first) + '/original?purpose=promo', stranger.cookie)).status,
  ).toBe(200);
  await api.pool.query(
    "UPDATE organization_memberships SET status='DISABLED' WHERE org_id=$1 AND user_id=$2",
    [org, stranger.id],
  );
  error(await call(api, 'get', root + '/library', { cookie: stranger.cookie }), 404);
  error(await call(api, 'get', root + '/workbench', { cookie: stranger.cookie }), 404);
  error(await binaryGet(h, path(first) + '/preview', stranger.cookie), 404);
  data(
    await call(api, 'post', '/v1/fan-media/assets/' + first + '/commands', {
      cookie: villager.cookie,
      body: { command: 'withdraw', purpose: 'submission' },
    }),
  );
  error(await binaryGet(h, path(first) + '/preview', owner.cookie), 404);
  error(await binaryGet(h, legacy + '/preview', owner.cookie), 404);
  error(await binaryGet(h, internal(first), owner.cookie), 404);
  await api.pool.query("UPDATE organizations SET status='DISABLED' WHERE id=$1", [org]);
  try {
    error(await call(api, 'get', root + '/workbench', { cookie: owner.cookie }), 404);
    error(await call(api, 'get', root + '/library', { cookie: owner.cookie }), 404);
    error(await binaryGet(h, path(second) + '/preview', owner.cookie), 404);
    error(await binaryGet(h, path(second) + '/original?purpose=promo', owner.cookie), 404);
    error(await binaryGet(h, internal(second), owner.cookie), 404);
    error(
      await call(api, 'post', root + '/packs', {
        cookie: owner.cookie,
        body: { name: '停用机构', purpose: 'promo', assetIds: [second] },
      }),
      404,
    );
  } finally {
    await api.pool.query("UPDATE organizations SET status='ACTIVE' WHERE id=$1", [org]);
  }
}, 60000);

test('administrator internal editing downloads are scoped, audited and independent from licenses', async () => {
  const { api, owner, otherOwner, leader: admin } = h;
  const org = owner.orgId;
  await api.pool.query(
    'UPDATE fan_media_intake SET org_id=$1,auto_when_single_org=false WHERE singleton=true',
    [org],
  );
  await api.pool.query(
    "INSERT INTO organization_memberships(org_id,user_id,role) VALUES ($1,$2,'ORG_ADMIN')",
    [org, admin.id],
  );
  const bytes = await jpeg(157);
  const { id } = await upload(h, villager, '无授权原片.jpg', bytes);
  const root = `/v1/orgs/${org}/fan-media`;
  const asset = root + '/items/' + id;
  const path = asset + '/original?purpose=internal_edit';
  const row = async (user: User) =>
    data<{ items: { id: string; canDownloadForEditing: boolean }[] }>(
      await call(api, 'get', root + '/library', { cookie: user.cookie }),
    ).items.find((item) => item.id === id);
  const resume = () =>
    request(api.app.getHttpServer())
      .get(path)
      .set('Cookie', admin.cookie)
      .set('Range', 'bytes=2-9');
  error(await binaryGet(h, path, owner.cookie), 404);
  data(await call(api, 'post', `/v1/fan-media/assets/${id}/complete`, { cookie: villager.cookie }));
  expect(await row(admin)).toMatchObject({
    canDownloadForEditing: true,
    status: 'pending_review',
    promo: null,
    commercial: null,
  });
  // Other organization's owner is an event manager here, not a local administrator.
  expect((await row(otherOwner))?.canDownloadForEditing).toBe(false);
  error(await call(api, 'get', path), 401);
  error(await binaryGet(h, path, otherOwner.cookie), 404);
  error(await binaryGet(h, path.replace(org, otherOwner.orgId), otherOwner.cookie), 404);
  for (const suffix of ['&brand=brand', '&channel=video', '&purpose=promo']) {
    error(await binaryGet(h, path + suffix, owner.cookie), 422);
  }
  error(await binaryGet(h, asset + '/original?purpose=owner', owner.cookie), 422);
  const part = await resume();
  expect(part.status).toBe(206);
  expect(part.headers['content-range']).toBe(`bytes 2-9/${bytes.length}`);
  expect(part.body).toEqual(bytes.subarray(2, 10));
  expect(
    (
      await api.pool.query(
        'SELECT actor_id, purpose FROM fan_media_downloads WHERE org_id=$1 AND asset_id=$2',
        [org, id],
      )
    ).rows,
  ).toEqual([{ actor_id: admin.id, purpose: 'owner' }]);
  expect(
    (
      await api.pool.query(
        "SELECT actor_id,metadata->>'purpose' AS purpose FROM audit_logs WHERE org_id=$1 AND resource_id=$2 AND action='fan_media.downloaded'",
        [org, id],
      )
    ).rows,
  ).toEqual([{ actor_id: admin.id, purpose: 'internal_edit' }]);
  // Recheck membership even for partial requests after a successful download.
  await api.pool.query(
    "UPDATE organization_memberships SET status='DISABLED' WHERE org_id=$1 AND user_id=$2",
    [org, admin.id],
  );
  expect((await resume()).status).toBe(404);
  const review = async (command: string) =>
    data(
      await call(api, 'post', asset + '/review', {
        cookie: owner.cookie,
        body: { command, reason: '合成审核' },
      }),
    );
  for (const command of ['return', 'approve', 'adopt']) {
    await review(command);
    expect((await binaryGet(h, path, owner.cookie)).body).toEqual(bytes);
  }
  expect(await row(owner)).toMatchObject({
    status: 'adopted',
    promo: null,
    commercial: null,
    canDownloadForEditing: true,
  });
  for (const purpose of ['promo', 'commercial&brand=brand&channel=video']) {
    error(await binaryGet(h, asset + '/original?purpose=' + purpose, owner.cookie), 403);
  }
  error(
    await call(api, 'post', root + '/packs', {
      cookie: owner.cookie,
      body: { assetIds: [id], purpose: 'internal_edit', name: '内部' },
    }),
    422,
  );
  const pack = data<{ included: string[] }>(
    await call(api, 'post', root + '/packs', {
      cookie: owner.cookie,
      body: { assetIds: [id], purpose: 'promo', name: '宣传' },
    }),
    201,
  );
  expect(pack.included).toEqual([]);
  expect(
    (await api.pool.query('SELECT 1 FROM fan_media_consents WHERE asset_id=$1', [id])).rowCount,
  ).toBe(0);
  await review('block_people');
  expect((await row(owner))?.canDownloadForEditing).toBe(false);
  error(await binaryGet(h, path, owner.cookie), 403);
  await review('clear_people');
  const rejected = await upload(h, villager, '退稿.jpg', await jpeg(232));
  data(
    await call(api, 'post', '/v1/fan-media/assets/' + rejected.id + '/complete', {
      cookie: villager.cookie,
    }),
  );
  data(
    await call(api, 'post', root + '/items/' + rejected.id + '/review', {
      cookie: owner.cookie,
      body: { command: 'reject', reason: '合成退稿' },
    }),
  );
  error(await binaryGet(h, path.replace(id, rejected.id), owner.cookie), 403);
  await api.pool.query('UPDATE fan_media_assets SET purged_at=clock_timestamp() WHERE id=$1', [id]);
  error(await binaryGet(h, path, owner.cookie), 404);
});

const lostShot = { assetId: '', startMs: 0, endMs: null, note: '' };

test('private shot lists support repeated cuts, optimistic revisions and reference withdrawal without grants', async () => {
  const { api, owner, otherOwner } = h;
  const path = '/v1/orgs/' + owner.orgId + '/fan-media/projects';
  await api.pool.query(
    'UPDATE fan_media_intake SET org_id=$1,auto_when_single_org=false WHERE singleton=true',
    [owner.orgId],
  );
  const photo = await upload(h, villager, '合成合照.jpg', await jpeg(242));
  const movie = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypmp42'), Buffer.alloc(128, 77)]);
  const video = await upload(h, villager, '合成进球.mp4', movie, 'video');
  const complete = (id: string) =>
    call(api, 'post', '/v1/fan-media/assets/' + id + '/complete', { cookie: villager.cookie });
  const save = (body: object, user = owner) =>
    call(api, 'post', path, { cookie: user.cookie, headers: { 'X-Project-User': user.id }, body });
  const list = async (user = owner) =>
    data(
      await call(api, 'get', path, { cookie: user.cookie, headers: { 'X-Project-User': user.id } }),
    );
  const still = { assetId: photo.id, startMs: 0, endMs: null, note: '合照' };
  const cut = { assetId: video.id, startMs: 1300, endMs: 2200, note: '进球' };
  const shots = [still, cut, { ...cut, startMs: 2500, endMs: null, note: '反应' }];
  const draft = { id: randomUUID(), name: '渔网杯素材', version: 0, shots };
  error(await call(api, 'get', path), 401);
  error(await call(api, 'post', path, { body: draft }), 401);
  error(await call(api, 'get', path, { cookie: owner.cookie }), 403);
  const switched = { cookie: otherOwner.cookie, headers: { 'X-Project-User': owner.id } };
  error(await call(api, 'get', path, switched), 403);
  error(await call(api, 'post', path, { ...switched, body: { ...draft, shots: [] } }), 403);
  error(await save(draft), 404);
  data(await complete(photo.id));
  data(await complete(video.id));
  error(await save({ ...draft, shots: [{ ...still, startMs: 50 }] }), 422);
  error(await save({ ...draft, shots: [{ ...still, endMs: 50 }] }), 422);
  error(
    await call(api, 'post', path.replace(owner.orgId, otherOwner.orgId), {
      headers: { 'X-Project-User': otherOwner.id },
      cookie: otherOwner.cookie,
      body: draft,
    }),
    404,
  );

  const created = { ...draft, version: 1 };
  expect(data(await save(draft))).toEqual(created);
  expect(await list()).toEqual({ projects: [created] });
  expect(await list(otherOwner)).toEqual({ projects: [] });
  error(await save(created, otherOwner), 409);
  error(await save(draft), 409);
  // An independent editor can use the same client-generated ID without touching this list.
  const independent = { ...draft, name: '另一位编辑', shots: [] };
  expect(data(await save(independent, otherOwner))).toEqual({ ...independent, version: 1 });
  const second = { ...draft, id: randomUUID(), name: '另一份', shots: [] };
  data(await save(second));
  const edits = ['甲', '乙'].map((name) => ({ ...created, name, shots: [...shots].reverse() }));
  const attempts = await Promise.all(edits.map((edit) => save(edit)));
  expect(attempts.map((a) => a.status).sort()).toEqual([200, 409]);
  const winner = { ...edits[attempts.findIndex((a) => a.status === 200)], version: 2 };
  expect(await list()).toEqual({ projects: [winner, { ...second, version: 1 }] });
  expect(await list(otherOwner)).toEqual({ projects: [{ ...independent, version: 1 }] });

  data(
    await call(api, 'post', '/v1/fan-media/assets/' + video.id + '/commands', {
      cookie: villager.cookie,
      body: { command: 'withdraw', purpose: 'submission' },
    }),
  );
  expect(await list()).toEqual({
    projects: [
      { ...winner, shots: [lostShot, lostShot, still] },
      { ...second, version: 1 },
    ],
  });
  error(await save(winner), 404);
  expect(data(await save({ ...winner, shots: [still] }))).toEqual({
    ...winner,
    shots: [still],
    version: 3,
  });
  const ids = [photo.id, video.id];
  expect(
    (await api.pool.query('SELECT 1 FROM fan_media_consents WHERE asset_id=ANY($1::uuid[])', [ids]))
      .rowCount,
  ).toBe(0);
  expect(
    (
      await api.pool.query('SELECT 1 FROM fan_media_downloads WHERE asset_id=ANY($1::uuid[])', [
        ids,
      ])
    ).rowCount,
  ).toBe(0);
}, 60000);

test('project visibility follows active event assignments and never confers download rights', async () => {
  const { api, owner } = h;
  const org = owner.orgId;
  const root = '/v1/orgs/' + org + '/fan-media';
  const staff = await person(h, '选片员');
  const a = await createEvent(api, owner, '选片草稿甲');
  const b = await createEvent(api, owner, '选片草稿乙');
  await api.pool.query(
    'UPDATE fan_media_intake SET org_id=$1,auto_when_single_org=false WHERE singleton=true',
    [org],
  );
  const photo = await upload(h, villager, '合成开场.jpg', await jpeg(193));
  data(
    await call(api, 'post', '/v1/fan-media/assets/' + photo.id + '/complete', {
      cookie: villager.cookie,
    }),
  );
  const shot = { assetId: photo.id, startMs: 0, endMs: null, note: '开场' };
  const draft = { id: randomUUID(), version: 0, name: '开场草稿', shots: [shot] };
  const save = () =>
    call(api, 'post', root + '/projects', {
      headers: { 'X-Project-User': staff.id },
      cookie: staff.cookie,
      body: draft,
    });
  const list = () =>
    call(api, 'get', root + '/projects', {
      headers: { 'X-Project-User': staff.id },
      cookie: staff.cookie,
    });
  error(await list(), 404);
  await api.pool.query(
    "INSERT INTO organization_memberships(org_id,user_id,role) VALUES($1,$2,'SCORER')",
    [org, staff.id],
  );
  error(await list(), 404);
  error(await save(), 404);
  await api.pool.query(
    "INSERT INTO event_staff(org_id,event_id,user_id,role) VALUES($1,$2,$3,'STREAMER'),($1,$4,$3,'REVIEWER')",
    [org, a.id, staff.id, b.id],
  );
  error(await save(), 404);
  const item = root + '/items/' + photo.id;
  data(
    await call(api, 'post', item + '/assign', { cookie: owner.cookie, body: { eventId: a.id } }),
  );
  const created = { ...draft, version: 1 };
  expect(data(await save())).toEqual(created);
  expect(data(await list())).toEqual({ projects: [created] });
  error(await binaryGet(h, item + '/original?purpose=internal_edit', staff.cookie), 404);
  const hidden = { projects: [{ ...created, shots: [lostShot] }] };
  const review = (command: string) =>
    call(api, 'post', item + '/review', {
      cookie: owner.cookie,
      body: { command, reason: '合成审核' },
    });
  data(await review('block_people'));
  expect(data(await list())).toEqual(hidden);
  error(await save(), 404);
  data(await review('clear_people'));
  expect(data(await list())).toEqual({ projects: [created] });
  await api.pool.query(
    "UPDATE event_staff SET status='DISABLED' WHERE event_id=$1 AND user_id=$2",
    [a.id, staff.id],
  );
  expect(data(await list())).toEqual(hidden);
  error(await save(), 404);
  await api.pool.query(
    "UPDATE organization_memberships SET status='DISABLED' WHERE org_id=$1 AND user_id=$2",
    [org, staff.id],
  );
  error(await list(), 404);
  error(await save(), 404);
}, 60000);
