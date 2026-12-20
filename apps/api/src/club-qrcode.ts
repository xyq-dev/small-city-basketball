import { Body, Controller, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import { ApiError, forbidden, type ApiRequest } from './errors.js';
import { requestWechatToken } from './notification-provider.js';
import type { WechatConfiguration } from './wechat-provider.js';
import { ClubService } from './club-service.js';
import { invalid, objectInput } from './validation.js';

export const SCB_CLUB_CODES = 'SCB_CLUB_CODES';
const maxBytes = 512 * 1024;

async function codeImage(response: Response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes)
    throw Error();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > maxBytes) throw Error();
      chunks.push(next.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const bytes = Buffer.concat(chunks);
  const png = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  if (!png && !bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) throw Error();
  const { default: sharp } = await import('sharp');
  const image = sharp(bytes, { limitInputPixels: 1_000_000, failOn: 'warning' });
  const meta = await image.metadata();
  if (
    meta.format !== (png ? 'png' : 'jpeg') ||
    !meta.width ||
    meta.height !== meta.width ||
    (meta.pages ?? 1) > 1
  )
    throw Error();
  const result = await image.png().toBuffer();
  if (result.length > maxBytes) throw Error();
  return 'data:image/png;base64,' + result.toString('base64');
}

export class ClubCodes {
  constructor(
    private readonly clubs: Pick<ClubService, 'resolve'>,
    private readonly provider: () => Promise<WechatConfiguration | undefined>,
    private readonly transport: typeof fetch = globalThis.fetch,
  ) {}
  async issue(cookie: string | undefined, ip: string, body: unknown) {
    const { token, envVersion } = objectInput(body, ['token', 'envVersion']);
    if (envVersion !== 'develop' && envVersion !== 'trial' && envVersion !== 'release')
      invalid('请选择当前小程序版本');
    const info = await this.clubs.resolve(cookie, ip, { token });
    if (info.role !== 'CAPTAIN') throw forbidden();
    try {
      const config = await this.provider();
      if (!config?.enabled || !config.appId || !config.appSecret) throw Error();
      const { access_token } = await requestWechatToken(
        this.transport,
        config.appId,
        config.appSecret,
      );
      const response = await this.transport(
        'https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=' +
          encodeURIComponent(access_token),
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(6500),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            page: 'pages/club/join',
            scene: token,
            env_version: envVersion,
            check_path: envVersion === 'release',
            width: 430,
          }),
        },
      );
      return { image: await codeImage(response) };
    } catch {
      throw new ApiError(503, 'CLUB_CODE_UNAVAILABLE', '暂时无法生成小程序码，可先分享入队邀请');
    }
  }
}
@Controller('v1/club-invitations')
export class ClubCodeController {
  constructor(@Inject(SCB_CLUB_CODES) readonly codes: ClubCodes) {}
  @Post('qrcode')
  @HttpCode(200)
  async issue(@Req() r: ApiRequest, @Body() body: unknown, @Query() query: unknown) {
    objectInput(query, []);
    return {
      data: await this.codes.issue(
        r.headers.cookie,
        r.ip || r.socket.remoteAddress || 'unknown',
        body,
      ),
      meta: { requestId: r.requestId },
    };
  }
}
