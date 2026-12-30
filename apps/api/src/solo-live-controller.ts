import {
  Controller,
  Get,
  Post,
  Inject,
  Body,
  Req,
  Param,
  Header,
  HttpCode,
  StreamableFile,
} from '@nestjs/common';
import type { ApiRequest } from './errors.js';
import type { SoloLiveService } from './solo-live-service.js';

type Params = { orgId: string; eventId: string; matchId: string; videoId: string };
const scope = (r: ApiRequest, p: Params) => ({
  cookie: r.headers.cookie,
  org: p.orgId,
  event: p.eventId,
});
const response = <T>(r: ApiRequest, data: T) => ({ data, meta: { requestId: r.requestId } });

@Controller('v1/orgs/:orgId/events/:eventId/organizer/solo')
export class SoloLiveController {
  constructor(@Inject('SCB_SOLO') private readonly service: SoloLiveService) {}
  @Get()
  async list(@Req() r: ApiRequest, @Param() p: Params) {
    return response(r, await this.service.list(scope(r, p)));
  }
  @Get(':matchId')
  async read(@Req() r: ApiRequest, @Param() p: Params) {
    return response(r, await this.service.read(scope(r, p), p.matchId));
  }
  @Post(':matchId')
  @HttpCode(200)
  async change(@Req() r: ApiRequest, @Param() p: Params, @Body() body: unknown) {
    return response(r, await this.service.change(scope(r, p), p.matchId, body));
  }
  @Post(':matchId/video')
  @HttpCode(200)
  async upload(@Req() r: ApiRequest, @Param() p: Params, @Body() body: unknown) {
    return response(r, await this.service.upload(scope(r, p), p.matchId, body));
  }
  @Get(':matchId/video/:videoId')
  @Header('Cache-Control', 'private, no-store')
  async download(@Req() r: ApiRequest, @Param() p: Params) {
    return new StreamableFile(await this.service.download(scope(r, p), p.matchId, p.videoId), {
      type: 'video/mp4',
      disposition: 'attachment; filename="highlights.mp4"',
    });
  }
}
