import { Body, Controller, Header, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { CloudDirector } from './cloud-director.js';
import { forbidden, unauthenticated, type ApiRequest } from './errors.js';
import { hashToken, readSessionToken } from './security.js';
import { SCB_STREAMING_SERVICE } from './streaming-controller.js';
import type { StreamingService } from './streaming-service.js';
import { resourceId } from './validation.js';
import { parseDesk, parseHandset } from './cloud-validation.js';

@Controller('v1')
export class CloudDirectorController {
  constructor(
    @Inject(CloudDirector) private readonly cloud: CloudDirector,
    @Inject(SCB_STREAMING_SERVICE) private readonly streaming: Pick<StreamingService, 'workspace'>,
  ) {}
  @Post('orgs/:orgId/matches/:matchId/cloud-director')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async desk(
    @Req() req: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('matchId') matchId: string,
    @Body() raw: unknown,
  ) {
    const cookie = req.headers.cookie,
      token = readSessionToken(cookie);
    if (!cookie || !token) throw unauthenticated();
    const org = resourceId(orgId),
      id = resourceId(matchId),
      a = parseDesk(raw);
    const { match, capabilities } = await this.streaming.workspace(
      cookie,
      org,
      id,
      a.type !== 'STOP' && a.type !== 'POLL',
    );
    if (!capabilities.canExecute || match.id !== id) throw forbidden();
    const data = await this.cloud.desk(org, match, hashToken(token), a);
    return { data, meta: { requestId: req.requestId } };
  }
  @Post('cloud-director/camera')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async camera(@Req() req: ApiRequest, @Body() raw: unknown) {
    const data = await this.cloud.camera(parseHandset(raw));
    return { data, meta: { requestId: req.requestId } };
  }
}
