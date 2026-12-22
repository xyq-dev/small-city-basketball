import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import {
  assetUsableFor,
  expectedPartLength,
  initialPeopleClearance,
  parseFanAssetInput,
  partPlan,
  sniffFanMedia,
  zipStored,
} from './fan-media-domain.js';
import { fanObjectKey, MemoryFanStore } from './fan-media-store.js';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const mp4 = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypisom')]);
const mov = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypqt  ')]);

describe('fan media domain', () => {
  test('recognizes jpeg, png, mp4 and mov, and rejects a mismatched head', () => {
    expect(sniffFanMedia('image', jpeg)).toBe('image/jpeg');
    expect(sniffFanMedia('image', png)).toBe('image/png');
    expect(sniffFanMedia('video', mp4)).toBe('video/mp4');
    expect(sniffFanMedia('video', mov)).toBe('video/quicktime');
    expect(sniffFanMedia('image', mp4)).toBeNull();
    expect(sniffFanMedia('video', jpeg)).toBeNull();
  });

  test('plans five-mebibyte parts and keeps the last part short', () => {
    expect(partPlan(32)).toEqual({ partSize: 5 * 1024 * 1024, partCount: 1 });
    expect(expectedPartLength(5 * 1024 * 1024 + 32, 1)).toBe(5 * 1024 * 1024);
    expect(expectedPartLength(5 * 1024 * 1024 + 32, 2)).toBe(32);
    expect(() => expectedPartLength(32, 2)).toThrow();
  });

  test('commercial consent stays optional and a missing grant blocks commercial use', () => {
    const input = parseFanAssetInput({
      clientBatchId: '11111111-1111-4111-8111-111111111111',
      clientAssetId: '22222222-2222-4222-8222-222222222222',
      publicEventId: 'a'.repeat(43),
      displayName: '现场观众',
      filename: 'tip.jpg',
      kind: 'image',
      category: 'cheer',
      byteLength: 128,
      promoConsent: true,
      commercialConsent: false,
    });
    expect(input.commercialConsent).toBe(false);
    expect(input.brand).toBe('');
    const asset = {
      status: 'accepted',
      peopleClearance: 'pending',
      minorDepicted: true,
      identifiablePeople: true,
      purgedAt: null,
    };
    const promo = {
      purpose: 'promo' as const,
      status: 'active',
      expiresAt: new Date('2099-01-01'),
      brand: '',
      channels: [],
    };
    expect(assetUsableFor(asset, promo, new Date('2026-12-13')).ok).toBe(true);
    expect(assetUsableFor(asset, undefined, new Date('2026-12-13')).ok).toBe(false);
    expect(
      assetUsableFor(
        asset,
        {
          purpose: 'commercial',
          status: 'active',
          expiresAt: new Date('2099-01-01'),
          brand: '品牌',
          channels: ['短视频'],
        },
        new Date('2026-12-13'),
      ).reason,
    ).toContain('人物许可');
    expect(
      assetUsableFor(
        { ...asset, peopleClearance: 'cleared', minorDepicted: false, identifiablePeople: false },
        {
          purpose: 'commercial',
          status: 'active',
          expiresAt: new Date('2099-01-01'),
          brand: '品牌',
          channels: ['短视频'],
        },
        new Date('2026-12-13'),
        { brand: '其他品牌', channels: ['短视频'] },
      ).reason,
    ).toBe('商业授权品牌与本次使用不一致');
    expect(
      assetUsableFor(
        { ...asset, peopleClearance: 'cleared' },
        {
          purpose: 'commercial',
          status: 'withdrawn',
          expiresAt: new Date('2099-01-01'),
          brand: '品牌',
          channels: ['短视频'],
        },
        new Date('2026-12-13'),
      ).reason,
    ).toBe('授权已撤回');
  });

  test('no face declaration cannot skip commercial clearance or grant a new purpose', () => {
    const flags = { minorDepicted: false, identifiablePeople: false };
    expect(initialPeopleClearance({ ...flags, commercialConsent: false })).toBe('not_required');
    const pending = initialPeopleClearance({ ...flags, commercialConsent: true });
    expect(pending).toBe('pending');
    const asset = { ...flags, status: 'accepted', peopleClearance: pending, purgedAt: null };
    const request = { brand: '示例品牌', channels: ['示例平台'] };
    const grant = {
      ...request,
      purpose: 'commercial' as const,
      status: 'active',
      expiresAt: new Date('2099-01-01'),
    };
    const now = new Date('2026-12-16');
    expect(assetUsableFor(asset, grant, now, request)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('人物许可'),
    });
    expect(assetUsableFor({ ...asset, peopleClearance: 'cleared' }, grant, now, request).ok).toBe(
      true,
    );
    expect(assetUsableFor({ ...asset, peopleClearance: 'blocked' }, grant, now, request).ok).toBe(
      false,
    );
    expect(
      assetUsableFor({ ...asset, peopleClearance: 'cleared' }, undefined, now, request).ok,
    ).toBe(false);
  });

  test('a home upload omits the event and keeps capture time empty', () => {
    const input = parseFanAssetInput({
      clientBatchId: '11111111-1111-4111-8111-111111111111',
      clientAssetId: '22222222-2222-4222-8222-222222222222',
      filename: '现场.jpg',
      kind: 'image',
      byteLength: 128,
    });
    expect(input).toMatchObject({
      source: 'DIRECT',
      publicEventId: null,
      publicMatchId: null,
      displayName: '现场球迷',
      category: 'other',
      capturedAt: null,
      promoConsent: false,
      commercialConsent: false,
    });
    expect(() =>
      parseFanAssetInput({
        clientBatchId: '11111111-1111-4111-8111-111111111111',
        clientAssetId: '33333333-3333-4333-8333-333333333333',
        filename: '现场.mp4',
        kind: 'video',
        byteLength: 128,
        publicMatchId: 'b'.repeat(43),
      }),
    ).toThrow();
  });

  test('memory store seals parts once and can hash the original bytes', async () => {
    const store = new MemoryFanStore();
    const key = fanObjectKey(
      store.prefix,
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
      'event',
      'image/jpeg',
    );
    const uploadId = await store.initiate(key, 'image/jpeg');
    const first = Buffer.alloc(32, 7);
    await store.putPart(key, uploadId, 1, first);
    await store.complete(key, uploadId, [{ partNumber: 1, etag: '"mem-1"' }]);
    const hashed = await store.hash(key, 32);
    expect(hashed.bytes).toBe(32);
    expect(hashed.sha256).toBe(createHash('sha256').update(first).digest('hex'));
    const packed = zipStored([{ name: 'manifest.json', data: Buffer.from('{}') }]);
    expect(packed.subarray(0, 2).toString('ascii')).toBe('PK');
  });
});
