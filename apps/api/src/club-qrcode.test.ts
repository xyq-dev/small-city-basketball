import { expect, test, vi } from 'vitest';
import sharp from 'sharp';
import { ClubCodes } from './club-qrcode.js';
import type { ClubService } from './club-service.js';
import { normalizeDisplayAvatar } from './display-profile.js';

const body = { token: 'z'.repeat(22), envVersion: 'trial' };
const config = async () => ({ enabled: true, appId: 'synthetic', appSecret: 'fixture' });
function resolver(role: string) {
  return { resolve: vi.fn(async () => ({ role })) } as unknown as Pick<ClubService, 'resolve'>;
}
const token = () => Response.json({ access_token: 'synthetic', expires_in: 7200 });

test('captain code uses current app, exact join page, selected environment and only the opaque scene', async () => {
  const bytes = await sharp({
    create: { width: 64, height: 64, channels: 3, background: '#123456' },
  })
    .jpeg()
    .toBuffer();
  const transport = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(token())
    .mockResolvedValueOnce(new Response(new Uint8Array(bytes)));
  const clubs = resolver('CAPTAIN');
  const result = await new ClubCodes(clubs, config, transport).issue('session', 'ip', body);
  expect(clubs.resolve).toHaveBeenCalledWith('session', 'ip', { token: body.token });
  expect(transport.mock.calls[1]?.[0]).toBe(
    'https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=synthetic',
  );
  expect(JSON.parse(String(transport.mock.calls[1]?.[1]?.body))).toEqual({
    page: 'pages/club/join',
    scene: body.token,
    env_version: 'trial',
    check_path: false,
    width: 430,
  });
  expect(result.image).toMatch(/^data:image\/png;base64,/);
});

test('members and untrusted page or version cannot make an upstream call', async () => {
  const fetcher = vi.fn<typeof fetch>();
  const codes = new ClubCodes(resolver('MEMBER'), config, fetcher);
  await expect(codes.issue('s', 'ip', body)).rejects.toMatchObject({ status: 403 });
  for (const invalid of [
    { ...body, page: 'pages/account/index' },
    { ...body, envVersion: 'test' },
  ])
    await expect(codes.issue('s', 'ip', invalid)).rejects.toMatchObject({ status: 422 });
  expect(fetcher).not.toHaveBeenCalled();
});
test('credential failure, upstream JSON and over-limit codes stay private', async () => {
  for (const upstream of [
    Response.json({ errcode: 1, errmsg: 'sensitive' }),
    new Response(new Uint8Array(512 * 1024 + 1)),
    new Response(new Uint8Array([255, 216, 255, 0])),
  ]) {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(upstream);
    await expect(
      new ClubCodes(resolver('CAPTAIN'), config, fetcher).issue('s', 'ip', body),
    ).rejects.toMatchObject({ status: 503, code: 'CLUB_CODE_UNAVAILABLE' });
  }
  const fetcher = vi.fn<typeof fetch>();
  await expect(
    new ClubCodes(resolver('CAPTAIN'), async () => undefined, fetcher).issue('s', 'ip', body),
  ).rejects.toMatchObject({ status: 503 });
  expect(fetcher).not.toHaveBeenCalled();
});
test('display avatar accepts bounded static image bytes only and strips metadata', async () => {
  const bytes = await sharp({
    create: { width: 80, height: 120, channels: 3, background: '#ffaa00' },
  })
    .withMetadata()
    .png()
    .toBuffer();
  const result = await normalizeDisplayAvatar('data:image/png;base64,' + bytes.toString('base64'));
  const meta = await sharp(result).metadata();
  expect(meta).toMatchObject({ width: 256, height: 256, format: 'jpeg' });
  expect(meta.exif).toBeUndefined();
  for (const bad of [
    'https://example.test/avatar',
    'data:image/jpeg;base64,' + bytes.toString('base64'),
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/png;base64,' + 'a'.repeat(360000),
  ])
    await expect(normalizeDisplayAvatar(bad)).rejects.toMatchObject({ status: 422 });
});
