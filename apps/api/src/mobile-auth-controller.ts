import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiRequest } from './errors.js';
import type { MobileAuthService } from './mobile-auth-service.js';
import { clearedSessionCookie, sessionCookie } from './security.js';

export const SCB_MOBILE_AUTH = 'SCB_MOBILE_AUTH';
const envelope = <T>(r: ApiRequest, data: T) => ({ data, meta: { requestId: r.requestId } });
const ip = (r: ApiRequest) => r.ip || r.socket.remoteAddress || 'unknown';

@Controller('v1/auth/mobile')
export class MobileAuthController {
  constructor(
    @Inject(SCB_MOBILE_AUTH) private readonly resolve: () => Promise<MobileAuthService>,
  ) {}

  @Get('capabilities')
  async capabilities(@Req() r: ApiRequest) {
    return envelope(r, (await this.resolve()).capabilities());
  }

  @Get('status')
  async status(@Req() r: ApiRequest) {
    return envelope(r, await (await this.resolve()).status(r.headers.cookie));
  }

  @Post('challenges')
  @HttpCode(200)
  async challenge(@Req() r: ApiRequest, @Body() b: unknown) {
    return envelope(r, await (await this.resolve()).challenge(r.headers.cookie, b, ip(r)));
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Req() r: ApiRequest,
    @Body() b: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const service = await this.resolve();
    const result = await service.verify(r.headers.cookie, b, ip(r));
    if (result.kind === 'LOGIN') {
      response.setHeader(
        'Set-Cookie',
        sessionCookie(result.token, service.sessionTtlSeconds, service.secureCookies),
      );
      return envelope(r, { session: result.session });
    }
    if (result.kind === 'REAUTH') return envelope(r, { reauthToken: result.reauthToken });
    return envelope(r, { status: result.status });
  }

  @Post('unbind')
  @HttpCode(200)
  async unbind(
    @Req() r: ApiRequest,
    @Body() b: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const service = await this.resolve();
    const result = await service.unbind(r.headers.cookie, b, ip(r));
    response.setHeader('Set-Cookie', clearedSessionCookie(service.secureCookies));
    return envelope(r, result);
  }
}
