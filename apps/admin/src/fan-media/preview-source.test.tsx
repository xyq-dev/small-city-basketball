// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderHook, cleanup, waitFor, act } from '@testing-library/react';
import { previewPlan, prepareSource, usePreviewSources } from './preview-source';
import { envelope } from './Timeline';
import type { Asset } from './workbench';

const root = '/v1/orgs/org/fan-media';
const asset = {
  id: 'v1',
  kind: 'video',
  byteLength: 64 * 1024 * 1024,
  status: 'pending_review',
  contentType: 'video/mp4',
} as Asset;
const photo = {
  ...asset,
  kind: 'image',
  byteLength: 3,
  id: 'p',
  contentType: 'image/jpeg',
} as Asset;
const get = vi.fn();
const make = vi.fn();
const revoke = vi.fn();
const video = (size = '3') =>
  new Response(new Uint8Array([1, 2, 3]), {
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': size },
  });

beforeEach(() => {
  vi.stubGlobal('fetch', get);
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = make;
      static revokeObjectURL = revoke;
    },
  );
  make.mockReturnValue('blob:temporary');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('bounds lookahead, deduplicates, and excludes unavailable media', () => {
  const clips = [asset, photo, { ...asset, id: 'v2' }, { ...asset, id: 'v3' }];
  const list = new Map(clips.map((a) => [a.id, a]));
  const shots = clips.map((a) => ({ assetId: a.id, startMs: 0, endMs: null, note: '' }));
  expect(previewPlan(asset, shots, 0, list, false)).toEqual(clips.slice(0, 3));
  expect(previewPlan(photo, shots, 1, list, true)).toEqual(clips.slice(1));
  expect(previewPlan({ ...asset, status: 'withdrawn' }, [], 0, list, false)).toEqual([]);
  expect(previewPlan({ ...asset, peopleClearance: 'blocked' }, [], 0, list, false)).toEqual([]);
  expect(previewPlan({ ...asset, bytesReceived: 1 }, [], 0, list, false)).toEqual([]);
});
it('polls 202 with bounded retries and never invokes the download route', async () => {
  vi.useFakeTimers();
  get
    .mockResolvedValueOnce(new Response(null, { status: 202, headers: { 'Retry-After': '1' } }))
    .mockResolvedValueOnce(video());
  const request = prepareSource(root, asset, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(999);
  expect(get).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(await request).toMatchObject({ status: 'ready', proxy: true, url: 'blob:temporary' });
  expect(get).toHaveBeenCalledTimes(2);
  for (const [url, opts] of get.mock.calls) {
    expect(url).toBe(root + '/items/v1/preview-proxy');
    expect(opts).toMatchObject({
      credentials: 'same-origin',
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
    });
  }
});
it('uses preview for a small neighboring photo', async () => {
  get.mockResolvedValueOnce(
    new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '3' },
    }),
  );
  expect(await prepareSource(root, photo, new AbortController().signal)).toMatchObject({
    status: 'ready',
    proxy: false,
  });
  expect(get.mock.calls[0][0]).toBe(root + '/items/p/preview');
});
it.each([401, 403, 404])('never falls back on authoritative rejection %i', async (status) => {
  get.mockResolvedValueOnce(new Response(null, { status, headers: { 'X-Preview-Proxy': '1' } }));
  expect((await prepareSource(root, asset, new AbortController().signal)).status).toEqual(
    status === 401 ? 'expired' : 'denied',
  );
  expect(make).not.toHaveBeenCalled();
});
it('rejects foreign routes and incomplete or invalid responses, and handles an old server', async () => {
  const signal = new AbortController().signal;
  expect((await prepareSource('https://invalid.test' + root, asset, signal)).status).toEqual(
    'denied',
  );
  expect(get).not.toHaveBeenCalled();
  for (const res of [
    new Response(null, { status: 404 }),
    new Response(null, { status: 204 }),
    video('16777217'),
    video('4'),
    video('2'),
    new Response('bad', { headers: { 'Content-Length': '3' } }),
  ]) {
    get.mockResolvedValueOnce(res);
    expect((await prepareSource(root, asset, signal)).status).toBe('fallback');
  }
  expect(make).not.toHaveBeenCalled();
});
it('stops polling on abort', async () => {
  vi.useFakeTimers();
  const control = new AbortController();
  get.mockResolvedValueOnce(new Response(null, { status: 202 }));
  const request = prepareSource(root, asset, control.signal);
  await vi.advanceTimersByTimeAsync(100);
  control.abort();
  await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(6000);
  expect(get).toHaveBeenCalledTimes(1);
});
it('retains one URL across cuts and releases it on withdrawal and unmount', async () => {
  get.mockImplementation(async () => video());
  const assets = new Map([[asset.id, asset]]);
  const { result, rerender, unmount } = renderHook(
    ({ a }) => usePreviewSources(root, a, undefined, 0, assets, true, true),
    { initialProps: { a: asset } },
  );
  await waitFor(() => expect(result.current.get(asset)?.status).toBe('ready'));
  rerender({ a: asset });
  expect(get).toHaveBeenCalledTimes(1);
  rerender({ a: { ...asset, status: 'withdrawn' } });
  expect(result.current.size).toBe(0);
  expect(revoke).toHaveBeenCalledWith('blob:temporary');
  rerender({ a: asset });
  await waitFor(() => expect(result.current.get(asset)?.status).toBe('ready'));
  unmount();
  expect(revoke).toHaveBeenCalledTimes(2);
});
it('releases stale warmups even when the transport ignores cancellation', async () => {
  let complete!: (res: Response) => void;
  get.mockReturnValue(
    new Promise<Response>((resolve) => {
      complete = resolve;
    }),
  );
  const assets = new Map([[asset.id, asset]]);
  const { unmount } = renderHook(() =>
    usePreviewSources(root, asset, undefined, 0, assets, true, true),
  );
  unmount();
  expect(get.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => {
    complete(video());
  });
  expect(make).not.toHaveBeenCalled();
});
it('combines channel peaks and preserves silence when drawing the envelope', () => {
  const path = envelope({
    length: 3,
    numberOfChannels: 2,
    getChannelData: (c: number) => (c ? [0, 0, -1] : [0, 0.5, 0]),
  } as unknown as AudioBuffer);
  expect(path).toBe('M0 50v0M682 26v48M1365 2v96');
});

it('a neighboring 401 drops all prepared URLs and interrupts pending requests', async () => {
  const next = { ...asset, id: 'next' };
  const assets = new Map([asset, photo, next].map((a) => [a.id, a]));
  const shots = [asset, photo, next].map((a) => ({
    assetId: a.id,
    startMs: 0,
    endMs: null,
    note: '',
  }));
  const expired = vi.fn();
  let deny!: (r: Response) => void;
  get
    .mockResolvedValueOnce(video())
    .mockReturnValueOnce(new Promise(() => {}))
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        deny = resolve;
      }),
    );
  const { result } = renderHook(() =>
    usePreviewSources(root, asset, shots, 0, assets, true, true, expired),
  );
  await waitFor(() => expect(result.current.get(asset)?.status).toBe('ready'));
  await act(async () => deny(new Response(null, { status: 401 })));
  expect(expired).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[1][1].signal.aborted).toBe(true);
  expect(revoke).toHaveBeenCalledWith('blob:temporary');
  expect([...result.current.values()].every((s) => s.status === 'denied')).toBe(true);
});
