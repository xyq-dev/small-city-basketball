import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import type { ApiRequest } from './errors.js';
import type { OrganizerService } from './organizer-service.js';
import type { MatchReportService } from './match-report-service.js';

type Params = { orgId: string; eventId: string; matchId: string; entryId: string };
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

  @Get(root + '/freeze-readiness')
  async freezeReadiness(@Req() r: ApiRequest, @Param() p: Params) {
    return response(r, await this.desk.freezeReadiness(scope(r, p)));
  }

  @Get(root + '/playin-slots')
  async getPlayinSlots(@Req() r: ApiRequest, @Param() p: Params) {
    return response(r, await this.desk.getPlayinSlots(scope(r, p)));
  }

  @Put(root + '/playin-slots')
  @HttpCode(200)
  async putPlayinSlots(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.putPlayinSlots(scope(r, p), b));
  }

  @Post(root + '/playin-slots/resolve')
  @HttpCode(200)
  async resolvePlayinSlots(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.resolvePlayinSlots(scope(r, p), b));
  }

  @Post(root + '/rosters/preview')
  @HttpCode(200)
  async previewRosters(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.previewRosters(scope(r, p), b));
  }

  @Post(root + '/rosters/commit')
  @HttpCode(200)
  async commitRosters(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.commitRosters(scope(r, p), b));
  }

  @Put(root + '/entries/:entryId/roster')
  @HttpCode(200)
  async updateProxyEntryRoster(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.updateProxyEntryRoster(scope(r, p), p.entryId, b));
  }

  @Post(root + '/entries/batch-review')
  @HttpCode(200)
  async batchReviewEntries(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.batchReviewEntries(scope(r, p), b));
  }

  @Post(root + '/parse')
  @HttpCode(200)
  async parse(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.parse(scope(r, p), b));
  }

  @Post(root + '/steward/parse')
  @HttpCode(200)
  async parseSteward(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.stewardSheet(scope(r, p), b));
  }

  @Post(root + '/steward/preview')
  @HttpCode(200)
  async previewSteward(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.scheduleNotice(scope(r, p), b, false, true));
  }

  @Post(root + '/steward/publish')
  @HttpCode(200)
  async publishSteward(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.scheduleNotice(scope(r, p), b, true, true));
  }

  @Post(root + '/schedule-notice/preview')
  @HttpCode(200)
  async previewNotice(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.scheduleNotice(scope(r, p), b, false));
  }

  @Post(root + '/schedule-notice/publish')
  @HttpCode(200)
  async publishNotice(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.scheduleNotice(scope(r, p), b, true));
  }

  @Post(root + '/schedule-notice/withdraw')
  @HttpCode(200)
  async withdrawNotice(@Req() r: ApiRequest, @Param() p: Params, @Body() b: unknown) {
    return response(r, await this.desk.withdrawNotice(scope(r, p), b));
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
