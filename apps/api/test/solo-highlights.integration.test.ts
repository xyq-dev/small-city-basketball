import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { call, data, error, eventually } from './support.js';
import { closeHarness, createScoringHarness, published, type Harness } from './p05-support.js';

type Video = {
  id: string;
  status: 'UPLOADING' | 'PROCESSING' | 'READY' | 'FAILED';
  received: number;
  method: 'AI' | 'LOCAL' | null;
  clipCount: number;
  durationMs: number;
  error: string | null;
};
const hasTools = ['ffmpeg', 'ffprobe'].every(
  (tool) => spawnSync(tool, ['-version'], { stdio: 'ignore' }).status === 0,
);
const chunkSize = 4 * 1024 * 1024;

describe('SOLOLIVE01 private match video', () => {
  let h: Harness;
  let base: string, other: string, root: string;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'scb-solo-match-'));
    vi.stubEnv('SCB_LIVE_MEDIA_ROOT', root);
    h = await createScoringHarness();
    async function matchPath(offset: number) {
      const game = await published(h, h.teams.slice(offset, offset + 2));
      return `/v1/orgs/${h.owner.orgId}/events/${game.event.event.id}/organizer/solo/${game.matches[0]!.id}`;
    }
    base = await matchPath(0);
    other = await matchPath(2);
  }, 90000);
  afterAll(async () => {
    if (h) await closeHarness(h);
    vi.unstubAllEnvs();
    if (root) await rm(root, { recursive: true, force: true });
  });

  const post = (body: object, path = base, cookie = h.owner.cookie) =>
    call(h.api, 'post', path + '/video', { body, cookie });
  const read = async (path = base) =>
    data<{ video: Video | null }>(await call(h.api, 'get', path, { cookie: h.owner.cookie })).video;
  const start = async (size: number) => {
    const video = data<Video>(await post({ action: 'START', size }));
    expect(video).toMatchObject({ id: expect.any(String), status: 'UPLOADING', size, received: 0 });
    return video.id;
  };
  const chunk = (id: string, offset: number, bytes: Buffer) =>
    post({ action: 'CHUNK', id, offset, base64: bytes.toString('base64') });
  const finish = async (id: string) => {
    expect(data<Video>(await post({ action: 'FINISH', id }))).toMatchObject({
      id,
      status: 'PROCESSING',
    });
    return eventually(
      () => read(),
      (v) => v?.id === id && (v.status === 'READY' || v.status === 'FAILED'),
      'video processing did not settle',
      20000,
    );
  };

  test('only an authorized organizer can start or cancel an upload for this match', async () => {
    const begin = { action: 'START', size: 4096 };
    error(await post(begin, base, ''), 401);
    error(await post(begin, base, h.otherOwner.cookie), 404);
    error(await post({ ...begin, size: 0 }), 422);
    const id = await start(begin.size);
    const cancel = { action: 'CANCEL', id };
    error(await post(cancel, other), 404);
    error(await post({ action: 'FINISH', id }), 409);
    expect(await read()).toMatchObject({ id, received: 0, status: 'UPLOADING' });
    expect(await read(other)).toBeNull();
    expect(data(await post(cancel))).toBeNull();
    expect(await read()).toBeNull();
  });

  test('enforces chunk ordering and rejects a broken recording without serving bytes', async () => {
    const id = await start(chunkSize + 64);
    const tail = Buffer.alloc(64);
    error(await chunk(id, chunkSize, tail), 409);
    expect(data<Video>(await chunk(id, 0, Buffer.alloc(chunkSize))).received).toBe(chunkSize);
    expect(data<Video>(await chunk(id, chunkSize, tail)).received).toBe(chunkSize + 64);
    expect(await finish(id)).toMatchObject({ id, status: 'FAILED', error: expect.any(String) });
    expect(await read(other)).toBeNull();
    error(await call(h.api, 'get', `${base}/video/${id}`, { cookie: h.owner.cookie }), 404);
  }, 30000);

  test.skipIf(!hasTools)(
    'makes and downloads a real MP4 reel, private to the selected match',
    async () => {
      const source = join(root, 'recording.mp4');
      execFileSync(
        'ffmpeg',
        [
          '-v',
          'error',
          '-nostdin',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=s=90x160:r=10',
          '-t',
          '4',
          '-c:v',
          'libx264',
          '-threads',
          '1',
          '-pix_fmt',
          'yuv420p',
          '-preset',
          'ultrafast',
          source,
        ],
        { timeout: 10000 },
      );
      const bytes = await readFile(source);
      const id = await start(bytes.length);
      expect(data<Video>(await chunk(id, 0, bytes)).received).toBe(bytes.length);
      expect(await finish(id)).toMatchObject({
        id,
        status: 'READY',
        method: 'LOCAL',
        clipCount: 1,
        error: null,
      });
      const url = `${base}/video/${id}`;
      error(await call(h.api, 'get', url), 401);
      error(await call(h.api, 'get', url, { cookie: h.otherOwner.cookie }), 404);
      error(await call(h.api, 'get', `${other}/video/${id}`, { cookie: h.owner.cookie }), 404);
      const download = await request(h.api.app.getHttpServer())
        .get(url)
        .set('Cookie', h.owner.cookie)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (buf: Buffer) => chunks.push(buf));
          res.once('end', () => callback(null, Buffer.concat(chunks)));
          res.once('error', callback);
        });
      expect(download.status).toBe(200);
      expect(download.headers['content-type']).toMatch(/^video\/mp4/);
      expect(download.headers['cache-control']).toMatch(/no-store/);
      expect(download.body.toString('ascii', 4, 8)).toBe('ftyp');
      expect(download.body.equals(bytes)).toBe(false);
    },
    40000,
  );
});
