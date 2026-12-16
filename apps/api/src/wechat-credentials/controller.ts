import { Body, Controller, Get, HttpCode, Inject, Post, Put, Req } from '@nestjs/common';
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

  @Post('draft')
  @HttpCode(200)
  async draft(@Req() request: ApiRequest, @Body() body: unknown) {
    return {
      data: await this.service.command(request.headers.cookie, 'draft', body),
      meta: { requestId: request.requestId },
    };
  }

  @Post('publish')
  @HttpCode(200)
  async publish(@Req() request: ApiRequest, @Body() body: unknown) {
    return {
      data: await this.service.command(request.headers.cookie, 'publish', body),
      meta: { requestId: request.requestId },
    };
  }

  @Post('switches')
  @HttpCode(200)
  async switches(@Req() request: ApiRequest, @Body() body: unknown) {
    return {
      data: await this.service.command(request.headers.cookie, 'switches', body),
      meta: { requestId: request.requestId },
    };
  }

  @Post('check')
  @HttpCode(200)
  async check(@Req() request: ApiRequest, @Body() body: unknown) {
    return {
      data: await this.service.command(request.headers.cookie, 'check', body),
      meta: { requestId: request.requestId },
    };
  }
}
