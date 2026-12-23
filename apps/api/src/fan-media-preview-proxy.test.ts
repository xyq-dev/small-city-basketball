import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Pool } from 'pg';
import request from 'supertest';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ApiExceptionFilter } from './errors.js';
import { FanMediaStaffController, SCB_FAN_MEDIA_SERVICE } from './fan-media-controller.js';
import { sha256Hex } from './fan-media-domain.js';
import { FanPreviewProxy, renderPreview } from './fan-media-preview-proxy.js';
import { FanMediaService } from './fan-media-service.js';
import {
  fanObjectKey,
  MemoryFanStore,
  TencentFanObjectStore,
  unavailableFanStore,
} from './fan-media-store.js';

const org = randomUUID();
const id = randomUUID();
const sessionId = randomUUID();
const userId = randomUUID();
const prefix = 'test/v1/fan';
const key = fanObjectKey(prefix, org, id, 'event', 'video/mp4');
const signed = 'https://test-123456.cos.ap-guangzhou.myqcloud.com/' + key + '?q-signature=private';
const source = {
  org,
  id,
  sessionId,
  userId,
  key,
  byteLength: 64,
  sha256: sha256Hex(Buffer.alloc(64)),
  store: {
    ...unavailableFanStore,
    bucket: 'test-123456',
    region: 'ap-guangzhou',
    prefix,
    signedGet: async () => signed,
  },
};
let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'fan-preview-test-'));
  vi.stubEnv('SCB_LIVE_MEDIA_ROOT', root);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  await rm(root, { recursive: true, force: true });
});

test('isolates by session, user and source, bounds the cache and never queues a second job', async () => {
  vi.useFakeTimers();
  const bytes = Buffer.from('preview');
  const render = vi.fn(async () => bytes);
  const proxy = new FanPreviewProxy(render);
  expect(proxy.get(source)).toBe(202);
  expect(proxy.get(source)).toBe(202);
  expect(proxy.get({ ...source, userId: randomUUID() })).toBe(202);
  await vi.advanceTimersByTimeAsync(0);
  expect(render).toHaveBeenCalledTimes(1);
  expect(proxy.get(source)).toBe(bytes);
  for (const change of [
    { userId: randomUUID() },
    { sessionId: randomUUID() },
    { sha256: 'a'.repeat(64) },
    { store: { ...source.store, bucket: 'other-123456' } },
  ]) {
    expect(proxy.get({ ...source, ...change })).toBe(202);
    await vi.advanceTimersByTimeAsync(0);
  }
  expect(proxy.get(source)).toBe(202);
  await vi.advanceTimersByTimeAsync(0);
  expect(proxy.get(source)).toBe(bytes);
  await vi.advanceTimersByTimeAsync(300_001);
  expect(proxy.get(source)).toBe(202);
});

test('cannot start work for a foreign key or an oversized upload', () => {
  const render = vi.fn();
  const proxy = new FanPreviewProxy(render);
  expect(proxy.get({ ...source, org: randomUUID() })).toBe(204);
  expect(proxy.get({ ...source, id: randomUUID() })).toBe(204);
  expect(proxy.get({ ...source, key: key + '/..' })).toBe(204);
  expect(proxy.get({ ...source, byteLength: 129 * 1024 * 1024 })).toBe(204);
  expect(render).not.toHaveBeenCalled();
});

test('only fetches the bound COS object, without forwarding sensitive headers or accepting redirection', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(Error(signed));
  vi.stubGlobal('fetch', fetch);
  for (const bad of [
    signed.replace('https:', 'http:'),
    signed.replace('test-', 'other-'),
    signed.replace('ap-guangzhou', 'ap-shanghai'),
    signed.replace(id, randomUUID()),
    signed.replace('https://', 'https://user@'),
    signed + '#fragment',
  ]) {
    const proxy = new FanPreviewProxy();
    const item = { ...source, store: { ...source.store, signedGet: async () => bad } };
    expect(proxy.get(item)).toBe(202);
    await vi.waitFor(() => expect(proxy.get(item)).toBe(204));
  }
  expect(fetch).not.toHaveBeenCalled();
  const proxy = new FanPreviewProxy();
  expect(proxy.get(source)).toBe(202);
  await vi.waitFor(() => expect(proxy.get(source)).toBe(204));
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledWith(signed, {
    headers: { 'Accept-Encoding': 'identity' },
    credentials: 'omit',
    redirect: 'error',
    signal: expect.any(AbortSignal),
  });
  expect(await readdir(root)).toEqual([]);
});

test.each([
  new Response(Buffer.alloc(64), { status: 302 }),
  new Response(Buffer.alloc(64), { headers: { 'content-encoding': 'gzip' } }),
  new Response(Buffer.alloc(64), { headers: { 'content-length': '65' } }),
  new Response(Buffer.alloc(63)),
  new Response(Buffer.alloc(65)),
  new Response(Buffer.alloc(64, 1)),
  new Response(Buffer.alloc(64)),
])('fails closed on invalid headers, length, digest or media', async (response) => {
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  const proxy = new FanPreviewProxy();
  expect(proxy.get(source)).toBe(202);
  await vi.waitFor(() => expect(proxy.get(source)).toBe(204), { timeout: 5000 });
  expect(fetch).toHaveBeenCalledOnce();
  expect(await readdir(root)).toEqual([]);
});

// Exercise the real controller, role and session checks without opening a DB connection.
async function fixture(bytes: Buffer) {
  const store = new MemoryFanStore();
  const row = {
    id,
    org_id: org,
    kind: 'video',
    filename: 'review.mp4',
    status: 'pending_review',
    people_clearance: 'pending',
    byte_length: bytes.length,
    bytes_received: bytes.length,
    sha256: sha256Hex(bytes),
    cos_bucket: store.bucket,
    cos_region: store.region,
    content_type: 'video/mp4',
    cos_key: fanObjectKey(store.prefix, org, id, 'direct', 'video/mp4'),
    purged_at: null,
  };
  const checks = {
    active: true,
    fresh: true,
    released: false,
    readAfterRelease: false,
    role: 'STREAMER',
  };
  const read = vi.spyOn(store, 'read').mockImplementation(async () => {
    checks.readAfterRelease = checks.released;
    return bytes;
  });
  const query = vi.fn(async (sql: string, values?: string[]) => {
    const rows = (value?: unknown) => ({ rows: value ? [value] : [], rowCount: value ? 1 : 0 });
    if (sql === 'BEGIN') checks.released = false;
    if (sql.startsWith('SELECT id,user_id')) return rows({ id: sessionId, user_id: userId });
    if (sql.includes('FROM users u')) return rows({ id: userId, status: 'ACTIVE' });
    if (sql.includes('FROM organizations')) return rows({ id: org });
    if (sql.includes('FROM organization_memberships'))
      return rows({ role: checks.role, status: checks.active ? 'ACTIVE' : 'DISABLED' });
    if (sql.includes('FROM fan_media_assets')) {
      expect(sql).toContain('WHERE a.id=$1 AND a.org_id=$2');
      return rows(values?.[0] === id && values[1] === org ? row : undefined);
    }
    if (sql.startsWith('SELECT id FROM sessions'))
      return rows(checks.fresh ? { id: sessionId } : undefined);
    if (!['BEGIN', 'ROLLBACK', 'COMMIT'].includes(sql) && !sql.startsWith('INSERT INTO audit_logs'))
      throw Error('unexpected query');
    return rows();
  });
  const client = {
    query,
    release: () => {
      checks.released = true;
    },
  };
  const service = new FanMediaService(
    { connect: async () => client } as unknown as Pool,
    { databaseUrl: 'postgresql://localhost/unused', appOrigin: 'http://localhost' },
    async () => store,
  );
  @Module({
    controllers: [FanMediaStaffController],
    providers: [{ provide: SCB_FAN_MEDIA_SERVICE, useValue: service }],
  })
  class TestModule {}
  const app = await NestFactory.create(TestModule, { logger: false });
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.listen(0, '127.0.0.1');
  const api = request(app.getHttpServer());
  const path = `/v1/orgs/${org}/fan-media/items/${id}/preview-proxy`;
  const preview = () =>
    api.get(path.replace(/-proxy$/, '')).set('Cookie', 'scb.sid=' + 'P'.repeat(43));
  const get = (url = path) =>
    api
      .get(url)
      .set('Cookie', 'scb.sid=' + 'P'.repeat(43))
      .expect('X-Preview-Proxy', '1');
  return { app, api, path, get, preview, row, read, checks, query };
}

test('blocks untrusted origins, inaccessible assets and incomplete or non-video sources before reading bytes', async () => {
  const { app, api, path, get, preview, checks, read, row } = await fixture(Buffer.alloc(64));
  try {
    await api.get(path).expect(401).expect('X-Preview-Proxy', '1');
    await get().set('Origin', 'https://other.invalid').expect(403);
    await get().set('Sec-Fetch-Site', 'cross-site').expect(403);
    await get(path.replace(org, randomUUID())).expect(404);
    await get(path.replace(id, randomUUID())).expect(404);
    checks.role = 'MEMBER';
    await get().expect(404);
    checks.role = 'STREAMER';
    const original = { ...row };
    for (const change of [
      { status: 'withdrawn' },
      { status: 'uploading' },
      { purged_at: new Date() },
      { people_clearance: 'blocked' },
      { bytes_received: 63 },
      { sha256: null },
      { cos_key: '' },
    ]) {
      Object.assign(row, original, change);
      await get().expect(404).expect('Cache-Control', 'private, no-store');
      await preview().expect(404);
    }
    Object.assign(row, original, { kind: 'image' });
    await get().expect(204);
    Object.assign(row, original, { cos_bucket: 'other' });
    await get().expect(204);
    expect(read).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

test('allows rejected material to be reviewed via the original library preview only', async () => {
  const bytes = Buffer.alloc(64);
  const { app, get, preview, checks, read, row } = await fixture(bytes);
  try {
    checks.role = 'REVIEWER';
    row.status = 'rejected';
    await get().expect(404);
    expect(read).not.toHaveBeenCalled();
    const result = await preview().expect(200);
    expect(result.body).toEqual(bytes);
    row.people_clearance = 'blocked';
    await preview().expect(404);
    expect(read).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});

const haveFfmpeg =
  process.platform === 'linux' && existsSync('/usr/bin/ffmpeg') && existsSync('/usr/bin/ffprobe');
test.skipIf(!haveFfmpeg)(
  'serves a fast-start silent H.264 proxy for tail-moov media, reauthorizing on every hit',
  async () => {
    const duration = process.env.SCB_TEST_LARGE_PREVIEW === '1' ? 48.4 : 2;
    const input = join(root, 'input.mp4');
    const output = join(root, 'output.mp4');
    execFileSync(
      '/usr/bin/ffmpeg',
      [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        `testsrc2=s=1080x1920:r=30:d=${duration}`,
        '-an',
        '-c:v',
        'libx264',
        '-threads',
        '3',
        '-preset',
        'ultrafast',
        '-b:v',
        '10700k',
        '-minrate',
        '10700k',
        '-maxrate',
        '10700k',
        '-bufsize',
        '1M',
        '-x264-params',
        'nal-hrd=cbr',
        '-metadata',
        'title=secret-location',
        input,
      ],
      { timeout: 60_000 },
    );
    const bytes = await readFile(input);
    expect(bytes.indexOf('moov')).toBeGreaterThan(bytes.indexOf('mdat'));
    if (duration > 2) expect(bytes.length).toBeGreaterThan(64_000_000);
    const { app, api, path, get, checks, row, read, query } = await fixture(bytes);
    try {
      await get().expect(202).expect('Retry-After', '2');
      const result = await vi.waitFor(
        async () => {
          const response = await get();
          expect(response.status).toBe(200);
          return response;
        },
        { interval: 100, timeout: 85_000 },
      );
      const body = result.body as Buffer;
      expect(result.headers['cache-control']).toBe('private, no-store');
      expect(result.headers['content-length']).toBe(String(body.length));
      expect(result.headers['content-type']).toBe('video/mp4');
      expect(result.headers.location).toBeUndefined();
      expect(body.length).toBeLessThan(Math.min(bytes.length, 16 * 1024 * 1024));
      expect(body.indexOf('moov')).toBeGreaterThan(0);
      expect(body.indexOf('moov')).toBeLessThan(body.indexOf('mdat'));
      expect(body.includes('secret-location')).toBe(false);
      expect(await readdir(root)).toEqual(['input.mp4']);
      await writeFile(output, body);
      const probe = JSON.parse(
        execFileSync(
          '/usr/bin/ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'format=duration:stream=codec_name,width,height',
            '-of',
            'json',
            output,
          ],
          { encoding: 'utf8' },
        ),
      );
      expect(probe.streams).toHaveLength(1);
      expect(probe.streams[0]).toMatchObject({ codec_name: 'h264', height: 720 });
      expect(Number(probe.format.duration)).toBeCloseTo(duration, 1);
      const part = await get().set('Range', 'bytes=0-63').expect(206);
      expect(part.body).toEqual(body.subarray(0, 64));
      await api
        .head(path)
        .set('Cookie', 'scb.sid=' + 'P'.repeat(43))
        .expect(200)
        .expect('Content-Length', String(body.length));
      checks.active = false;
      await get().expect(404);
      checks.active = true;
      checks.fresh = false;
      await get().expect(401);
      checks.fresh = true;
      row.status = 'withdrawn';
      await get().expect(404);
      expect(read).toHaveBeenCalledOnce();
      expect(checks.readAfterRelease).toBe(true);
      expect(JSON.stringify(query.mock.calls)).not.toContain('fan_media_downloads');
    } finally {
      await app.close();
    }
  },
  155_000,
);

test.skipIf(!haveFfmpeg).each([25, 60, 'vfr', 120])(
  'keeps source timestamps or declines excessive rates (%s fps)',
  async (rate) => {
    const input = join(root, 'timing.mp4');
    const output = join(root, 'timing-preview.mp4');
    execFileSync(
      '/usr/bin/ffmpeg',
      [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        `testsrc2=s=160x240:r=${rate === 'vfr' ? 60 : rate}:d=2.07`,
        ...(rate === 'vfr' ? ['-vf', "select='not(eq(mod(n,4),1))'", '-fps_mode', 'vfr'] : []),
        '-an',
        '-threads',
        '2',
        '-c:v',
        'libx264',
        input,
      ],
      { timeout: 10_000 },
    );
    const bytes = await readFile(input);
    // Use the installed SDK's exact signing convention, with a local fetch stub.
    const store = new TencentFanObjectStore({
      bucket: source.store.bucket,
      region: source.store.region,
      prefix,
      secretId: 'synthetic-id',
      secretKey: 'synthetic-key',
    });
    const fetch = vi.fn().mockImplementation(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(bytes.subarray(0, 32));
              controller.enqueue(bytes.subarray(32));
              controller.close();
            },
          }),
        ),
    );
    vi.stubGlobal('fetch', fetch);
    const item = { ...source, store, byteLength: bytes.length, sha256: sha256Hex(bytes) };
    if (rate === 120) {
      await expect(renderPreview(item)).rejects.toThrow('PREVIEW_UNAVAILABLE');
      return;
    }
    const body = await renderPreview(item);
    expect(fetch).toHaveBeenCalledOnce();
    await writeFile(output, body);
    const timing = (path: string) => {
      const result = JSON.parse(
        execFileSync(
          '/usr/bin/ffprobe',
          ['-v', 'error', '-show_entries', 'format=duration:packet=pts_time', '-of', 'json', path],
          { encoding: 'utf8' },
        ),
      );
      return {
        duration: result.format.duration,
        pts: result.packets.map((p: { pts_time: string }) => p.pts_time).sort(),
      };
    };
    expect(timing(output)).toEqual(timing(input));
    await expect(renderPreview({ ...item, sha256: '0'.repeat(64) })).rejects.toThrow(
      'PREVIEW_UNAVAILABLE',
    );
  },
);
