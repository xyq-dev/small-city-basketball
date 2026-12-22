import { randomUUID } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import { fanObjectKey, fanObjectKeyAllowed, TencentFanObjectStore } from './fan-media-store.js';

const sdk = vi.hoisted(() => ({
  getBucketVersioning: vi.fn().mockResolvedValue({ VersioningConfiguration: {} }),
  multipartInit: vi.fn().mockResolvedValue({ UploadId: 'test-upload' }),
  multipartUpload: vi.fn().mockResolvedValue({ ETag: 'test-etag' }),
  getObjectUrl: vi.fn().mockReturnValue('https://example.invalid/synthetic'),
  deleteObject: vi.fn().mockResolvedValue({}),
}));
vi.mock('cos-nodejs-sdk-v5', () => ({
  default: class {
    constructor() {
      Object.assign(this, sdk);
    }
  },
}));

const store = new TencentFanObjectStore({
  bucket: 'synthetic-media-1250000000',
  region: 'ap-guangzhou',
  prefix: 'scb-media/v1/fan',
  secretId: 'synthetic-id',
  secretKey: 'synthetic-key',
});
const org = randomUUID();
const asset = randomUUID();

test.each([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['video/mp4', 'mp4'],
  ['video/quicktime', 'mov'],
] as const)(
  'initializes private %s objects with a matching extension and inline metadata',
  async (type, ext) => {
    for (const placement of ['direct', 'event'] as const) {
      const key = fanObjectKey(store.prefix, org, asset, placement, type);
      expect(key.endsWith('.' + ext)).toBe(true);
      expect(fanObjectKeyAllowed(store.prefix, key)).toBe(true);
      await store.initiate(key, type);
      expect(sdk.multipartInit).toHaveBeenLastCalledWith({
        Bucket: store.bucket,
        Region: store.region,
        Key: key,
        ContentType: type,
        ContentDisposition: 'inline',
        ACL: 'private',
        CacheControl: 'private, no-store',
        ServerSideEncryption: 'AES256',
      });
    }
  },
);

test('legacy and suffixed objects use their exact keys for resume, signed read and cleanup', async () => {
  for (const base of [
    `${store.prefix}/direct/${org}/2026/12/22/${asset}`,
    `${store.prefix}/${org}/${asset}/${randomUUID()}`,
  ]) {
    for (const key of [base, base + '.mp4']) {
      await store.putPart(key, 'pending', 2, Buffer.alloc(32));
      expect(sdk.multipartUpload).toHaveBeenLastCalledWith(
        expect.objectContaining({ Key: key, UploadId: 'pending', PartNumber: 2 }),
      );
      await store.signedGet(key, 600);
      expect(sdk.getObjectUrl).toHaveBeenLastCalledWith(
        expect.objectContaining({ Key: key, Sign: true, Expires: 600 }),
      );
      await store.delete(key);
      expect(sdk.deleteObject).toHaveBeenLastCalledWith(expect.objectContaining({ Key: key }));
    }
    for (const invalid of [
      '.html',
      '.mp4.jpg',
      '.jpg/extra',
      '/../' + asset + '.png',
      '.png?x=1',
      '.mov#x',
      '.MP4',
      '.jpg\n',
    ]) {
      expect(fanObjectKeyAllowed(store.prefix, base + invalid)).toBe(false);
    }
    expect(fanObjectKeyAllowed('other-prefix', base + '.jpg')).toBe(false);
  }
});
