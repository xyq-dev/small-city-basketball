import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiRequest } from './errors.js';
import { MobileAuthService } from './mobile-auth-service.js';
import { clearedSessionCookie, sessionCookie } from './security.js';

export const SCB_MOBILE_AUTH = 'SCB_MOBILE_AUTH';
const envelope = <T>(r: ApiRequest, data: T) => ({ data, meta: { requestId: r.requestId } });
const ip = (r: ApiRequest) => r.ip || r.socket.remoteAddress || 'unknown';

@Controller('v1/auth/mobile')
export class MobileAuthController {
  constructor(@Inject(SCB_MOBILE_AUTH) private readonly service: MobileAuthService) {}

  @Get('capabilities')
  capabilities(@Req() r: ApiRequest) {
    return envelope(r, this.service.capabilities());
  }

  @Get('status')
  async status(@Req() r: ApiRequest) {
    return envelope(r, await this.service.status(r.headers.cookie));
  }

  @Post('challenges')
  @HttpCode(200)
  async challenge(@Req() r: ApiRequest, @Body() b: unknown) {
    return envelope(r, await this.service.challenge(r.headers.cookie, b, ip(r)));
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Req() r: ApiRequest,
    @Body() b: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.service.verify(r.headers.cookie, b, ip(r));
    if (result.kind === 'LOGIN') {
      response.setHeader(
        'Set-Cookie',
        sessionCookie(result.token, this.service.sessionTtlSeconds, this.service.secureCookies),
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
    const result = await this.service.unbind(r.headers.cookie, b, ip(r));
    response.setHeader('Set-Cookie', clearedSessionCookie(this.service.secureCookies));
    return envelope(r, result);
  }
}
