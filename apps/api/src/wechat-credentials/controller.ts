import { Body, Controller, Get, Inject, Put, Req } from '@nestjs/common';
import type { ApiRequest } from '../errors.js';
import type { WechatCredentialsService } from './service.js';

export const WECHAT_CREDENTIALS = 'SCB_WECHAT_CREDENTIALS';

@Controller('v1/platform/wechat-credentials')
export class WechatCredentialsController {
  constructor(@Inject(WECHAT_CREDENTIALS) private readonly service: WechatCredentialsService) {}
  @Get()
  async snapshot(@Req() request: ApiRequest) {
    return {
      data: await this.service.snapshot(request.headers.cookie),
      meta: { requestId: request.requestId },
    };
  }
  @Put()
  async save(@Req() request: ApiRequest, @Body() body: unknown) {
    return {
      data: await this.service.save(request.headers.cookie, body),
      meta: { requestId: request.requestId },
    };
  }
}
