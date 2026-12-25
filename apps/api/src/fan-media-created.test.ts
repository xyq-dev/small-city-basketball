import { expect, test } from 'vitest';
import { MovieTime } from './fan-media-created.js';

function box(type: string, body: Buffer, large = false) {
  const h = Buffer.alloc(large ? 16 : 8);
  h.writeUInt32BE(large ? 1 : h.length + body.length);
  h.write(type, 4);
  if (large) h.writeBigUInt64BE(BigInt(body.length + 16), 8);
  return Buffer.concat([h, body]);
}
const iso = '2025-12-31T15:59:58.000Z';
function read(bytes: Buffer, step = 1) {
  const reader = new MovieTime(bytes.length);
  for (let i = 0; i < bytes.length; i += step) reader.push(bytes.subarray(i, i + step));
  return reader.value?.toISOString();
}

test.each([0, 1])('finds movie time v%i after mdat, over arbitrary chunk boundaries', (version) => {
  const body = Buffer.alloc(100);
  body[0] = version;
  const secs = Date.parse(iso) / 1000 + 2082844800;
  if (version) body.writeBigUInt64BE(BigInt(secs), 4);
  else body.writeUInt32BE(secs, 4);
  const raw = Buffer.concat([
    box('ftyp', Buffer.from('mp42')),
    box('mdat', Buffer.alloc(255)),
    box('moov', Buffer.concat([box('free', Buffer.alloc(16)), box('mvhd', body, !!version)]), true),
  ]);
  for (const n of [1, 7, 8, 12, 24, 37, 1000]) expect(read(raw, n)).toBe(iso);
});
test('missing, implausible or malformed creation time returns no suggestion', () => {
  const head = Buffer.alloc(16);
  for (const body of [
    head,
    Buffer.alloc(100, 255),
    Buffer.alloc(3),
    Buffer.from([0, 0, 0, 0, 255, 255, 255, 254]),
  ]) {
    expect(read(box('moov', box('mvhd', body)))).toBeUndefined();
  }
  for (let n = 0; n < 100; n++) {
    const malformed = Buffer.alloc(100, n);
    malformed.writeUInt32BE(n);
    expect(read(malformed)).toBeUndefined();
  }
});
