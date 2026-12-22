import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterEach, expect, test, vi } from 'vitest';
import { sendLibraryMedia } from './fan-media-stream.js';

const sample = { filename: '上篮.mp4', contentType: 'video/mp4' };
const remote = {
  ...sample,
  redirect: 'https://test-123456.cos.ap-guangzhou.myqcloud.com/demo.mp4?q-signature=secret',
  byteLength: 8,
};
const local = { ...sample, body: Buffer.from('01234567') };
let server: Server;

function api(file: Parameters<typeof sendLibraryMedia>[1], attachment = false) {
  const app = express();
  app.get('/media', async (_, res) => {
    try {
      await sendLibraryMedia(res, file, attachment);
    } catch (error) {
      res.status(503).json({ reason: String(error) });
    }
  });
  server = app.listen(0, '127.0.0.1');
  return request(server);
}
afterEach(() => {
  server.close();
  vi.unstubAllGlobals();
});

test.each([
  ['bytes=0-0', '0-0', '0'],
  ['bytes=2-4', '2-4', '234'],
  ['bytes=5-', '5-7', '567'],
  ['bytes=-2', '6-7', '67'],
  ['bytes=6-55', '6-7', '67'],
  ['bytes=-30', '0-7', '01234567'],
])('serves exact bytes for %s', async (range, expected, text) => {
  const res = await api(local).get('/media').set('Range', range).expect(206);
  expect(res.headers['content-range']).toBe('bytes ' + expected + '/8');
  expect(res.headers['accept-ranges']).toBe('bytes');
  expect(res.headers['content-length']).toBe(String(text.length));
  expect(res.headers['content-disposition']).toContain('inline;');
  expect(res.body).toEqual(Buffer.from(text));
});

test.each(['bytes=8-', 'bytes=4-2', 'bytes=0-1,3-4', 'bytes=-0', 'bad'])(
  'rejects %s before requesting the private object',
  async (range) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const res = await api(remote).get('/media').set('Range', range).expect(416);
    expect(res.headers['content-range']).toBe('bytes */8');
    expect(fetch).not.toHaveBeenCalled();
  },
);

test('streams original bytes, only forwards a normalized range and drops signed redirect headers', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(Buffer.from('567'), {
      status: 206,
      headers: {
        'Content-Range': 'bytes 5-7/8',
        'Content-Length': '3',
        'Set-Cookie': 'cos=private',
        'Content-Type': 'text/html',
        Location: remote.redirect,
      },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const res = await api(remote, true)
    .get('/media')
    .set('Range', 'bytes=-3')
    .set('Cookie', 'private=session')
    .set('Authorization', 'Bearer secret')
    .expect(206);
  const [, options] = fetch.mock.calls[0]!;
  expect(options).toMatchObject({ credentials: 'omit', redirect: 'error' });
  expect(Object.fromEntries(new Headers(options?.headers))).toEqual({
    range: 'bytes=5-7',
    'accept-encoding': 'identity',
  });
  expect(res.body).toEqual(Buffer.from('567'));
  expect(res.headers['content-disposition']).toContain('attachment;');
  expect(res.headers['content-type']).toBe('video/mp4');
  expect(res.headers['cache-control']).toBe('private, no-store');
  expect(res.headers['content-security-policy']).toContain('sandbox');
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers.location).toBeUndefined();
  expect(res.headers['set-cookie']).toBeUndefined();
  expect(JSON.stringify(res.headers)).not.toContain('secret');
});

test('does not need upstream bytes for HEAD', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const result = await api(remote).head('/media').expect(200);
  expect(result.headers['content-length']).toBe('8');
  expect(fetch).not.toHaveBeenCalled();
});

test('handles full media with safe file type and filename even if uploaded with another extension', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('01234567')));
  const res = await api({ ...remote, filename: 'test.html' }, true)
    .get('/media')
    .expect(200);
  expect(res.headers['content-disposition']).toContain("filename*=UTF-8''test.html.mp4");
  expect(res.body).toEqual(local.body);
});

test.each([
  { status: 200 },
  { status: 302 },
  { status: 403 },
  { status: 206, headers: { 'Content-Range': 'bytes 0-1/8' } },
  { status: 206, headers: { 'Content-Range': 'bytes 2-3/9' } },
  { status: 206, headers: { 'Content-Range': 'bytes 2-3/8', 'Content-Length': '3' } },
  { status: 206, headers: { 'Content-Range': 'bytes 2-3/8', 'Content-Encoding': 'gzip' } },
])('fails closed on inconsistent COS range response %j', async (options) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('bad', options)));
  const res = await api(remote).get('/media').set('Range', 'bytes=2-3').expect(503);
  expect(res.text).not.toContain('secret');
  expect(res.headers.location).toBeUndefined();
});

test.each([
  { ...remote, redirect: 'https://example.invalid' },
  { ...remote, contentType: 'text/html' },
])('rejects invalid destinations and active media types', async (file) => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await api(file).get('/media').expect(503);
  expect(fetch).not.toHaveBeenCalled();
});

test('sanitizes signed fetch failures', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(remote.redirect)));
  const res = await api(remote).get('/media').expect(503);
  expect(res.text).not.toContain('secret');
});

test('cancels the upstream request as soon as the browser leaves', async () => {
  let signal: AbortSignal;
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockImplementation(async (_, options) => {
      signal = options!.signal!;
      return new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      });
    }),
  );
  const res = api(remote).get('/media');
  res.end(() => {});
  await vi.waitFor(() => expect(signal).toBeDefined());
  res.abort();
  await vi.waitFor(() => expect(signal.aborted).toBe(true));
});

test.each(['123', '123456789'])(
  'aborts an inconsistent streamed body when COS sends %s without a content length',
  async (contents) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(contents)));
    await expect(api(remote).get('/media')).rejects.toThrow();
  },
);
