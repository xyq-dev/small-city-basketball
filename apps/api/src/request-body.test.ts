import express from 'express';
import type { ErrorRequestHandler } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { requestBodyMiddleware, WECHAT_PAYMENT_NOTIFICATION_PATH } from './request-body.js';
import type { ApiRequest } from './errors.js';

const upload =
  '/v1/orgs/00000000-0000-4000-8000-000000000001/matches/00000000-0000-4000-8000-000000000002/media-files';
const failure: ErrorRequestHandler = (error: { status?: number }, _req, res, _next) => {
  res.sendStatus(error.status ?? 500);
};
function fixture() {
  const app = express();
  app.use(requestBodyMiddleware());
  app.post(/.*/, (req, res) => {
    res.json({
      length: JSON.stringify(req.body).length,
      raw: (req as ApiRequest).rawBody?.toString('utf8') ?? null,
    });
  });
  app.use(failure);
  return app;
}

describe('bounded request ingestion', () => {
  it('allows a complete 496-match payload only on the three bounded organizer import POST routes', async () => {
    const app = fixture();
    const root = upload.replace('/matches/', '/events/').replace('media-files', 'organizer/');
    const rows = Array.from({ length: 496 }, (_, i) => ({
      home: '主队'.repeat(10) + i,
      away: '客队'.repeat(10) + i,
      court: '石鼓文化体育中心篮球场地',
      date: '2027-01-01',
      time: '19:30',
      group: '',
    }));
    const payload = { rows, durationMinutes: 60 };
    expect(Buffer.byteLength(JSON.stringify(payload))).toBeGreaterThan(100 * 1024);
    for (const name of ['parse', 'preview', 'confirm']) {
      expect(
        (
          await request(app)
            .post(root + name)
            .send(payload)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(root + name)
            .send({ padding: 'x'.repeat(1048576) })
        ).status,
      ).toBe(413);
      expect(
        (
          await request(app)
            .put(root + name)
            .send(payload)
        ).status,
      ).toBe(413);
    }
    for (const name of ['confirm/extra', 'preview-suffix', 'report'])
      expect(
        (
          await request(app)
            .post(root + name)
            .send(payload)
        ).status,
      ).toBe(413);
  });
  it('accepts an encoded roster portrait on the application and profile POST and keeps nearby paths small', async () => {
    const path = '/v1/me/roster-applications/00000000-0000-4000-8000-000000000001/personal';
    const app = fixture();
    const image = { imageBase64: 'A'.repeat(2_666_668) };
    expect((await request(app).post(path).send(image)).status).toBe(200);
    expect((await request(app).post('/v1/me/roster-personal/card').send(image)).status).toBe(200);
    expect(
      (
        await request(app)
          .post(path)
          .send({ imageBase64: 'A'.repeat(3 * 1024 * 1024) })
      ).status,
    ).toBe(413);
    for (const other of [
      path + '/extra',
      path.replace('personal', 'review'),
      path.replace('00000000-', '000000000'),
      '/v1/me/roster-personal/forget',
      '/v1/me/roster-personal/card/extra',
    ])
      expect(
        (
          await request(app)
            .post(other)
            .send({ padding: 'A'.repeat(110000) })
        ).status,
      ).toBe(413);
    expect(
      (
        await request(app)
          .put(path)
          .send({ padding: 'A'.repeat(110000) })
      ).status,
    ).toBe(413);
  });
  it('only poster studio POST accepts the bounded JPEG payload; adjacent routes stay at 100KiB', async () => {
    const app = express();
    app.use(requestBodyMiddleware());
    app.all(/.*/, (_req, res) => res.sendStatus(200));
    app.use(failure);
    const path = '/v1/platform/poster-studio/images';
    const body = { backgroundImage: 'A'.repeat(900_000) };
    expect((await request(app).post(path).send(body)).status).toBe(200);
    expect(
      (
        await request(app)
          .post(path)
          .send({ backgroundImage: 'A'.repeat(1_100_000) })
      ).status,
    ).toBe(413);
    for (const [method, url] of [
      ['put', path],
      ['post', path + '/extra'],
      ['post', '/v1/platform/poster-studio'],
    ] as const)
      expect((await request(app)[method](url).send(body)).status).toBe(413);
  });
  it('governance evidence alone accepts up to 6MiB and neighbouring or wrong-method routes remain small', async () => {
    const path =
      '/v1/me/governance/cases/00000000-0000-4000-8000-000000000001/attachments/00000000-0000-4000-8000-000000000002';
    const app = express();
    app.use(requestBodyMiddleware());
    app.all(/.*/, (_req, res) => res.sendStatus(200));
    app.use(failure);
    const body = { base64: 'A'.repeat(200000) };
    expect((await request(app).put(path).send(body)).status).toBe(200);
    for (const [method, url] of [
      ['post', path],
      ['put', path + '/content'],
      ['put', path + '/commands'],
    ] as const)
      expect((await request(app)[method](url).send(body)).status).toBe(413);
    expect(
      (
        await request(app)
          .put(path)
          .send({ base64: 'A'.repeat(6 * 1024 * 1024) })
      ).status,
    ).toBe(413);
  });
  it('C23: private draft PUT shares the bounded upload lane without enlarging review or neighbouring writes', async () => {
    const path = upload
      .replace('/matches/', '/entries/')
      .replace('/media-files', '/participant-materials/mine');
    const app = express();
    app.use(requestBodyMiddleware());
    app.all(/.*/, (_req, res) => res.sendStatus(200));
    app.use(failure);
    const body = { base64: 'A'.repeat(200_000) };
    expect((await request(app).put(path).send(body)).status).toBe(200);
    for (const [method, url] of [
      ['post', path],
      ['put', path + '/submit'],
      ['post', path.replace('/mine', '/member/review')],
    ] as const)
      expect((await request(app)[method](url).send(body)).status).toBe(413);
    expect(
      (
        await request(app)
          .put(path)
          .send({ base64: 'A'.repeat(12 * 1024 * 1024) })
      ).status,
    ).toBe(413);
  });
  it('accepts a larger upload only at the dedicated route and keeps other writes at 100KiB', async () => {
    const app = fixture();
    const data = { base64: 'A'.repeat(200_000) };
    expect((await request(app).post(upload).send(data)).status).toBe(200);
    for (const path of ['/v1/auth/login', upload + '/commands', upload + '/anything']) {
      expect((await request(app).post(path).send(data)).status).toBe(413);
    }
    expect(
      (
        await request(app)
          .post(upload)
          .send({ base64: 'A'.repeat(12 * 1024 * 1024) })
      ).status,
    ).toBe(413);
  });
  it('captures webhook bytes exactly while ordinary requests retain no raw copy', async () => {
    const body = '{ "id" : "signature-dependent",\n"resource": {"a":1} }';
    const response = await request(fixture())
      .post(WECHAT_PAYMENT_NOTIFICATION_PATH)
      .type('json')
      .send(body);
    expect(response.status).toBe(200);
    expect(response.body.raw).toBe(body);
    expect(
      (await request(fixture()).post('/v1/auth/login').send({ password: 'synthetic' })).body.raw,
    ).toBeNull();
  });
  it('rejects compressed bodies instead of inflating untrusted compressed uploads', async () => {
    const { gzipSync } = await import('node:zlib');
    const response = await request(fixture())
      .post(upload)
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'gzip')
      .send(gzipSync('{"x":1}'));
    expect(response.status).toBe(415);
  });
  it('has no waiting upload queue and releases slots after responses finish', async () => {
    const app = express();
    app.use(requestBodyMiddleware());
    const pending: Array<() => void> = [];
    let entered = 0;
    let bothReady!: () => void;
    const ready = new Promise<void>((resolve) => {
      bothReady = resolve;
    });
    app.post(upload, (_req, res) => {
      pending.push(() => res.sendStatus(200));
      if (++entered === 2) bothReady();
    });
    app.use(failure);
    const first = request(app)
      .post(upload)
      .send({ base64: 'AAAA' })
      .then((result) => result);
    const second = request(app)
      .post(upload)
      .send({ base64: 'AAAA' })
      .then((result) => result);
    await ready;
    const busy = await request(app).post(upload).send({ base64: 'AAAA' });
    expect(busy.status).toBe(429);
    expect(busy.body.error.code).toBe('UPLOAD_BUSY');
    expect(busy.headers['retry-after']).toBe('1');
    pending.splice(0).forEach((finish) => finish());
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);
    const third = request(app)
      .post(upload)
      .send({ base64: 'AAAA' })
      .then((result) => result);
    while (pending.length === 0) await new Promise((resolve) => setTimeout(resolve, 1));
    pending.splice(0).forEach((finish) => finish());
    expect((await third).status).toBe(200);
  });
  it('C19: the idempotent upload shares the 12 MB lane; one chunk route alone gets 1 MB', async () => {
    const base =
      '/v1/orgs/00000000-0000-4000-8000-000000000001/matches/00000000-0000-4000-8000-000000000002';
    const requestUpload = base + '/media-file-requests';
    const chunk = base + '/media-upload-sessions/00000000-0000-4000-8000-000000000003/chunks/15';
    const app = express();
    app.use(requestBodyMiddleware());
    app.all(/.*/, (req, res) => {
      res.json({ length: JSON.stringify(req.body ?? null).length });
    });
    app.use(failure);
    const big = { base64: 'A'.repeat(800_000) };
    expect((await request(app).post(requestUpload).send(big)).status).toBe(200);
    expect((await request(app).put(chunk).send(big)).status).toBe(200);
    expect(
      (
        await request(app)
          .put(chunk)
          .send({ base64: 'A'.repeat(1_100_000) })
      ).status,
    ).toBe(413);
    // Neighbouring routes and other methods stay at the ordinary 100 KiB limit.
    for (const [method, path] of [
      ['post', chunk],
      ['put', base + '/media-upload-sessions/00000000-0000-4000-8000-000000000003/chunks'],
      ['post', base + '/media-upload-sessions'],
      ['post', base + '/media-upload-sessions/00000000-0000-4000-8000-000000000003/complete'],
      ['post', base + '/media-requests'],
      [
        'post',
        '/v1/orgs/00000000-0000-4000-8000-000000000001/entries/00000000-0000-4000-8000-000000000002/media-file-requests',
      ],
    ] as const) {
      expect((await request(app)[method](path).send(big)).status, path).toBe(413);
    }
  });
});
