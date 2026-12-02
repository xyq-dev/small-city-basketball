import { Body, Controller, Get, Inject, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiError } from './errors.js';
import type { ApiRequest } from './errors.js';
import { PosterStudioService } from './poster-studio-service.js';
import { POSTER_IMAGE_SIZE } from './poster-studio-image-service.js';

export const POSTER_STUDIO_SERVICE = 'SCB_POSTER_STUDIO_SERVICE';

@Controller('v1/platform/poster-studio/images')
export class PosterStudioController {
  constructor(@Inject(POSTER_STUDIO_SERVICE) private readonly service: PosterStudioService) {}

  @Get() async status(@Req() request: ApiRequest) {
    return this.service.status(request.headers.cookie);
  }

  @Post() async generate(
    @Req() request: ApiRequest,
    @Body() body: unknown,
    @Res() response: Response,
  ) {
    if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
      throw new ApiError(415, 'JSON_REQUIRED', '生成请求格式无效，请刷新后重试。');
    const controller = new AbortController();
    const abort = () => {
      if (!response.writableEnded) controller.abort();
    };
    request.once('aborted', abort);
    response.once('close', abort);
    if (request.aborted || response.destroyed) abort();
    try {
      const png = await this.service.generate(request.headers.cookie, body, controller.signal);
      response
        .status(200)
        .set({
          'Content-Type': 'image/png',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'attachment; filename="basketball-poster.png"',
          'X-Poster-Size': POSTER_IMAGE_SIZE,
        })
        .send(png);
    } finally {
      request.removeListener('aborted', abort);
      response.removeListener('close', abort);
    }
  }
}
