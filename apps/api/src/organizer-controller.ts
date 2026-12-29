import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { ApiRequest } from './errors.js';
import type { OrganizerService } from './organizer-service.js';
import type { MatchReportService } from './match-report-service.js';
type Params = { orgId: string; eventId: string; matchId: string };
const scope = (r: ApiRequest, p: Params) => ({
  org: p.orgId,
  event: p.eventId,
  cookie: r.headers.cookie,
});
const response = <T>(r: ApiRequest, data: T) => ({ data, meta: { requestId: r.requestId } });
const root = 'events/:eventId/organizer';
@Controller('v1/orgs/:orgId')
export class OrganizerController {
  constructor(
    @Inject('SCB_ORGANIZER') readonly desk: OrganizerService,
    @Inject('SCB_REPORTS') readonly reports: MatchReportService,
  ) {}
  @Post('organizer/regulations')
  @HttpCode(200)
  async regulations(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.regulations(r.headers.cookie, p.orgId, b));
  }
  @Get(root)
  async overview(@Req() r: ApiRequest, @Param() p: Params) {
    return response(r, await this.desk.overview(scope(r, p)));
  }
  @Post(root + '/parse')
  @HttpCode(200)
  async parse(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.parse(scope(r, p), b));
  }
  @Post(root + '/preview')
  @HttpCode(200)
  async preview(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.import(scope(r, p), b, false));
  }
  @Post(root + '/confirm')
  @HttpCode(200)
  async confirm(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.import(scope(r, p), b, true));
  }
  @Get(root + '/reports/:matchId')
  async report(@Req() r: ApiRequest, @Param() p: Params) {
    return response(r, await this.reports.read(scope(r, p), p.matchId));
  }
  @Post(root + '/reports/:matchId')
  @HttpCode(200)
  async change(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.reports.change(scope(r, p), p.matchId, b));
  }
}
