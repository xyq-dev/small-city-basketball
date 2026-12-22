import { Buffer } from 'node:buffer';
import { afterEach, expect, test, vi } from 'vitest';
import { probeVideo } from './video-info';

const path =
  '/v1/orgs/00000000-0000-4000-8000-000000000001/fan-media/items/00000000-0000-4000-8000-000000000002/preview';
const signal = new AbortController().signal;
const uint = (...values: number[]) => {
  const data = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => data.writeUInt32BE(value, i * 4));
  return data;
};
const box = (name: string, ...parts: Buffer[]) => {
  const bytes = Buffer.concat(parts);
  return Buffer.concat([uint(bytes.length + 8), Buffer.from(name), bytes]);
};
const header = box('ftyp', Buffer.from('isom0000'));
const media = box('mdat', Buffer.alloc(40000));
const timing = uint(0, 2, 20, 100, 20, 200);

function track(handler: string, rotate = false, stts = timing) {
  const matrix = rotate ? uint(0, 65536, 0, 0xffff0000, 0) : uint(65536, 0, 0, 0, 65536);
  const start = Buffer.alloc(rotate ? 52 : 40);
  const mdhd = Buffer.alloc(rotate ? 36 : 24);
  if (rotate) {
    start[0] = mdhd[0] = 1;
    mdhd.writeBigUInt64BE(6000n, 24);
  } else mdhd.writeUInt32BE(6000, 16);
  mdhd.writeUInt32BE(3000, rotate ? 20 : 12);
  return box(
    'trak',
    box('tkhd', start, matrix, Buffer.alloc(16), uint(1920 * 65536, 1080 * 65536)),
    box(
      'mdia',
      box('hdlr', Buffer.alloc(8), Buffer.from(handler)),
      box('mdhd', mdhd),
      box('minf', box('stbl', box('stts', stts))),
    ),
  );
}

function mockRanges(bytes: Buffer) {
  const ranges: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockImplementation(async (_, options) => {
      const range = new Headers(options?.headers).get('range')!;
      ranges.push(range);
      const [from, to] = range.slice(6).split('-').map(Number);
      return new Response(Uint8Array.from(bytes.subarray(from, to + 1)), {
        status: 206,
        headers: {
          'Content-Range': `bytes ${from}-${to}/${bytes.length}`,
          'Content-Length': String(to - from + 1),
        },
      });
    }),
  );
  return ranges;
}
afterEach(() => {
  vi.unstubAllGlobals();
});

test('skips audio, averages the complete variable timing table and reads a trailing rotated track', async () => {
  const file = Buffer.concat([header, media, box('moov', track('soun'), track('vide', true))]);
  const ranges = mockRanges(file);
  expect(await probeVideo(path, file.length, signal)).toEqual({
    width: 1080,
    height: 1920,
    fps: 20,
    durationMs: 2000,
  });
  expect(ranges).toEqual([
    'bytes=0-4095',
    `bytes=${header.length + media.length}-${file.length - 1}`,
  ]);
  expect(fetch).toHaveBeenCalledWith(
    path,
    expect.objectContaining({
      signal,
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
    }),
  );
});

test('fetches only missing metadata for a large fast-start box with a 64-bit length', async () => {
  const fields = Buffer.concat([box('free', Buffer.alloc(13000)), track('vide')]);
  const file = Buffer.concat([
    header,
    uint(1),
    Buffer.from('moov'),
    uint(0, fields.length + 16),
    fields,
    media,
  ]);
  const ranges = mockRanges(file);
  expect(await probeVideo(path, file.length, signal)).toEqual({
    width: 1920,
    height: 1080,
    fps: 20,
    durationMs: 2000,
  });
  expect(ranges).toEqual(['bytes=0-4095', `bytes=4096-${file.length - media.length - 1}`]);
});

test('leaves frame rate unknown for a truncated time-to-sample table', async () => {
  const file = Buffer.concat([header, box('moov', track('vide', false, uint(0, 60000, 20, 100)))]);
  mockRanges(file);
  expect(await probeVideo(path, file.length, signal)).toEqual({
    width: 1920,
    height: 1080,
    durationMs: 2000,
  });
});

test.each([
  ['audio only', box('moov', track('soun'))],
  ['invalid nested size', box('moov', uint(1), Buffer.from('trak'))],
  ['bogus header', Buffer.concat([uint(3), Buffer.from('moov')])],
  ['oversized metadata', box('moov', Buffer.alloc(2097152))],
  [
    'too many boxes',
    Buffer.concat([...Array.from({ length: 70 }, () => box('free')), box('moov', track('vide'))]),
  ],
] as const)('returns unknown for %s', async (_, atoms) => {
  const file = Buffer.concat([header, atoms]);
  const ranges = mockRanges(file);
  expect(await probeVideo(path, file.length, signal)).toEqual({});
  expect(ranges.length).toBe(1);
});

test('rejects unrelated URL targets without fetching', async () => {
  const ranges = mockRanges(header);
  for (const url of [
    'https://example.com' + path,
    path + '?extra',
    path.replace('preview', 'original'),
  ]) {
    expect(await probeVideo(url, 4000, signal)).toEqual({});
  }
  expect(ranges).toEqual([]);
});

test('does not buffer a full original when server ignores Range', async () => {
  const response = new Response('ignored');
  const cancel = vi.spyOn(response.body!, 'cancel');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  expect(await probeVideo(path, 10000000, signal)).toEqual({});
  expect(cancel).toHaveBeenCalled();
});

test('stops when cancelled before the next range', async () => {
  const bytes = Buffer.concat([header, media, box('moov', track('vide'))]);
  const ranges = mockRanges(bytes);
  const controller = new AbortController();
  const result = probeVideo(path, bytes.length, controller.signal);
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(ranges).toEqual(['bytes=0-4095']);
});

test('bounds requests across scattered top-level boxes', async () => {
  const file = Buffer.concat([
    header,
    ...Array.from({ length: 16 }, () => media),
    box('moov', track('vide')),
  ]);
  const ranges = mockRanges(file);
  expect(await probeVideo(path, file.length, signal)).toEqual({});
  expect(ranges).toHaveLength(6);
});
