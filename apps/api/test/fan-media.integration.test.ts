import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { MemoryFanStore } from '../src/fan-media-store.js';
import { hashPassword } from '../src/security.js';
import { closeHarness, createHarness, type Harness } from './p04-support.js';
import { published } from './p05-support.js';
import { enable, savePublishRules } from './p05b-support.js';
import { PASSWORD, call, data, error, login, type User } from './support.js';

async function person(h: Harness, label: string): Promise<User> {
  const id = randomUUID();
  const email = `fan-${label}-${randomUUID().slice(0, 8)}@example.test`;
  await h.api.pool.query(
    'INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4)',
    [id, email, `合成${label}`, await hashPassword(PASSWORD)],
  );
  const user = { id, orgId: '', email, cookie: '' };
  user.cookie = await login(h.api, user);
  return user;
}

function sha256(body: Buffer) {
  return createHash('sha256').update(body).digest('hex');
}

function playableClip() {
  const dir = mkdtempSync(path.join(tmpdir(), 'scb-clip-'));
  const file = path.join(dir, 'goal.mp4');
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=160x120:rate=15:duration=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      file,
    ],
    { stdio: 'ignore' },
  );
  const duration = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file],
    { encoding: 'utf8' },
  ).trim();
  if (!(Number(duration) > 0)) throw new Error('合成视频不能播放');
  return { body: readFileSync(file), duration: Number(duration) };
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

async function submit(
  h: Harness,
  user: User,
  publicEventId: string,
  kind: 'image' | 'video',
  filename: string,
  body: Buffer,
  ids = { batch: randomUUID(), asset: randomUUID() },
) {
  const created = data<{ id: string }>(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: user.cookie,
      body: {
        clientBatchId: ids.batch,
        clientAssetId: ids.asset,
        publicEventId,
        displayName: kind === 'image' ? '合成进球照片' : '合成进球视频',
        filename,
        kind,
        category: 'goal',
        byteLength: body.length,
        durationMs: kind === 'video' ? 1000 : null,
        creditName: '合成投稿人',
        promoConsent: true,
        commercialConsent: false,
      },
    }),
    201,
  );
  const part = data<{ partNumber: number; replayed: boolean }>(
    await call(h.api, 'put', `/v1/fan-media/assets/${created.id}/parts/1`, {
      cookie: user.cookie,
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-part-sha256': sha256(body),
      },
      body,
    }),
  );
  expect(part).toMatchObject({ partNumber: 1, replayed: false });
  const completed = data<{ id: string; status: string; kind: string; duplicateOf?: string }>(
    await call(h.api, 'post', `/v1/fan-media/assets/${created.id}/complete`, {
      cookie: user.cookie,
    }),
  );
  return { ...completed, clientBatchId: ids.batch, clientAssetId: ids.asset };
}

let h: Harness;
let contributor: User;
let outsider: User;
let publicEventId = '';
let eventId = '';

beforeAll(async () => {
  h = await createHarness(4, { fanStore: new MemoryFanStore() });
  const fixture = await published(h);
  eventId = fixture.event.event.id;
  await savePublishRules(h, eventId);
  const enabled = await enable(h, eventId);
  publicEventId = enabled.publication!.publicEventId;
  contributor = await person(h, '投稿人');
  outsider = await person(h, '旁观者');
}, 180_000);

afterAll(async () => {
  if (h) await closeHarness(h);
});

test('a fan can submit a photo and a video, and only event staff can review them', async () => {
  const jpeg = await sharp({
    create: { width: 16, height: 12, channels: 3, background: { r: 18, g: 72, b: 140 } },
  })
    .jpeg()
    .toBuffer();
  expect(jpeg.length).toBeGreaterThanOrEqual(32);

  const photo = await submit(h, contributor, publicEventId, 'image', 'goal.jpg', jpeg);
  expect(photo).toMatchObject({ status: 'pending_review', kind: 'image' });

  const denied = await call(
    h.api,
    'post',
    `/v1/orgs/${h.owner.orgId}/events/${eventId}/fan-media/${photo.id}/review`,
    { cookie: outsider.cookie, body: { command: 'approve', reason: '越权' } },
  );
  error(denied, 404);
  const selfReview = await call(
    h.api,
    'post',
    `/v1/orgs/${h.owner.orgId}/events/${eventId}/fan-media/${photo.id}/review`,
    { cookie: contributor.cookie, body: { command: 'approve', reason: '自己审自己' } },
  );
  error(selfReview, 404);

  const accepted = data<{ id: string; status: string }>(
    await call(
      h.api,
      'post',
      `/v1/orgs/${h.owner.orgId}/events/${eventId}/fan-media/${photo.id}/review`,
      { cookie: h.owner.cookie, body: { command: 'approve', reason: '合成审核通过' } },
    ),
  );
  expect(accepted).toMatchObject({ id: photo.id, status: 'accepted' });

  const duplicate = await submit(h, contributor, publicEventId, 'image', 'goal-again.jpg', jpeg);
  expect(duplicate.status).toBe('rejected');
  expect(duplicate.duplicateOf).toBe(photo.id);
  const forEditing = (id: string) =>
    `/v1/orgs/${h.owner.orgId}/fan-media/items/${id}/original?purpose=internal_edit`;
  error(await binaryGet(h, forEditing(duplicate.id), h.owner.cookie), 403);

  const clipFile = playableClip();
  const clip = clipFile.body;
  expect(clipFile.duration).toBeGreaterThan(0);
  expect(clip.length).toBeGreaterThan(32);
  const video = await submit(h, contributor, publicEventId, 'video', 'goal.mp4', clip);
  expect(video).toMatchObject({ status: 'pending_review', kind: 'video' });

  const previewPath = `/v1/orgs/${h.owner.orgId}/events/${eventId}/fan-media/${video.id}/preview`;
  const originalPath = `/v1/orgs/${h.owner.orgId}/events/${eventId}/fan-media/${video.id}/original?purpose=promo`;
  const editing = await binaryGet(h, forEditing(video.id), h.owner.cookie);
  expect(editing.status).toBe(200);
  expect(sha256(editing.body)).toBe(sha256(clip));
  error(
    await binaryGet(
      h,
      originalPath.replace('purpose=promo', 'purpose=internal_edit'),
      h.owner.cookie,
    ),
    422,
  );
  const preview = await binaryGet(h, previewPath, h.owner.cookie);
  expect(preview.status).toBe(200);
  expect(preview.headers['content-type']).toMatch(/video\/mp4/);
  expect(sha256(preview.body)).toBe(sha256(clip));
  error(await binaryGet(h, previewPath, outsider.cookie), 404);
  error(await binaryGet(h, previewPath, contributor.cookie), 404);

  const reviewed = data<{ id: string; status: string }>(
    await call(
      h.api,
      'post',
      `/v1/orgs/${h.owner.orgId}/events/${eventId}/fan-media/${video.id}/review`,
      {
        cookie: h.owner.cookie,
        body: { command: 'approve', reason: '合成视频入库' },
      },
    ),
  );
  expect(reviewed).toMatchObject({ id: video.id, status: 'accepted' });
  const downloaded = await binaryGet(h, originalPath, h.owner.cookie);
  expect(downloaded.status).toBe(200);
  expect(sha256(downloaded.body)).toBe(sha256(clip));
  error(await binaryGet(h, originalPath, outsider.cookie), 404);
  error(await binaryGet(h, originalPath, contributor.cookie), 404);

  const replay = data<{ id: string }>(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: contributor.cookie,
      body: {
        clientBatchId: video.clientBatchId,
        clientAssetId: video.clientAssetId,
        publicEventId,
        displayName: '合成进球视频',
        filename: 'goal.mp4',
        kind: 'video',
        category: 'goal',
        byteLength: clip.length,
        durationMs: 1000,
        creditName: '合成投稿人',
        promoConsent: true,
        commercialConsent: false,
      },
    }),
    200,
  );
  expect(replay.id).toBe(video.id);
  const rows = await h.api.pool.query(
    'SELECT count(*)::int AS count FROM fan_media_assets WHERE client_asset_id=$1',
    [video.clientAssetId],
  );
  expect(rows.rows[0].count).toBe(1);

  const stolen = await call(h.api, 'put', `/v1/fan-media/assets/${video.id}/parts/1`, {
    cookie: outsider.cookie,
    headers: { 'Content-Type': 'application/octet-stream', 'x-part-sha256': sha256(clip) },
    body: clip,
  });
  error(stolen, 404);

  const junk = Buffer.alloc(40, 7);
  const bad = data<{ id: string }>(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: contributor.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        publicEventId,
        displayName: '无效图片',
        filename: 'bad.jpg',
        kind: 'image',
        category: 'other',
        byteLength: junk.length,
        creditName: '合成投稿人',
        promoConsent: false,
        commercialConsent: false,
      },
    }),
    201,
  );
  const rejectedPart = await call(h.api, 'put', `/v1/fan-media/assets/${bad.id}/parts/1`, {
    cookie: contributor.cookie,
    headers: { 'Content-Type': 'application/octet-stream', 'x-part-sha256': sha256(junk) },
    body: junk,
  });
  error(rejectedPart, 422);
}, 120_000);

test('commercial submission without people declarations goes to staff clearance', async () => {
  const created = data<{
    peopleClearance: string;
    commercial: { grantedAt: string; expiresAt: string };
  }>(
    await call(h.api, 'post', '/v1/fan-media/assets', {
      cookie: contributor.cookie,
      body: {
        clientBatchId: randomUUID(),
        clientAssetId: randomUUID(),
        publicEventId,
        displayName: '现场球迷',
        filename: 'venue.jpg',
        kind: 'image',
        category: 'other',
        byteLength: 128,
        commercialConsent: true,
        commercialDays: 7,
        brand: '合成品牌',
        channels: ['合成频道'],
      },
    }),
    201,
  );
  expect(created.peopleClearance).toBe('pending');
  expect(Date.parse(created.commercial.expiresAt) - Date.parse(created.commercial.grantedAt)).toBe(
    7 * 86400000,
  );
});
