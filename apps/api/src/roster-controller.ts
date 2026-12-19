import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { ApiRequest } from './errors.js';
import { RosterService } from './roster-service.js';

export const SCB_ROSTER_SERVICE = 'SCB_ROSTER_SERVICE';
const envelope = <T>(request: ApiRequest, data: T) => ({
  data,
  meta: { requestId: request.requestId },
});
const clientIp = (request: ApiRequest) => request.ip || request.socket.remoteAddress || 'unknown';

@Controller('v1')
export class RosterController {
  constructor(@Inject(SCB_ROSTER_SERVICE) readonly service: RosterService) {}

  @Post('orgs/:orgId/events/:eventId/roster-rule') @HttpCode(200) async rule(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.setForeignLimit(request.headers.cookie, org, eventId, body),
    );
  }

  @Post('orgs/:orgId/events/:eventId/lineup-constraint') @HttpCode(200) async lineup(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.setLineup(request.headers.cookie, org, eventId, body),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-entries/:entryId/local-qualification')
  @HttpCode(200)
  async localQualification(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.recordLocalQualification(
        request.headers.cookie,
        org,
        teamId,
        eventId,
        entryId,
        body,
      ),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-invites') async invite(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.issueInvite(request.headers.cookie, org, teamId, eventId, body),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-invites/:inviteId/revoke')
  @HttpCode(200)
  async revoke(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Param('inviteId') inviteId: string,
  ) {
    return envelope(
      request,
      await this.service.revokeInvite(request.headers.cookie, org, teamId, eventId, inviteId),
    );
  }

  @Get('orgs/:orgId/teams/:teamId/events/:eventId/roster') async workbench(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
  ) {
    return envelope(
      request,
      await this.service.workbench(request.headers.cookie, org, teamId, eventId),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-sheet') @HttpCode(200) async sheet(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.saveSheet(request.headers.cookie, org, teamId, eventId, body),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-sheet/submit')
  @HttpCode(200)
  async submitSheet(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
  ) {
    return envelope(
      request,
      await this.service.submitSheet(request.headers.cookie, org, teamId, eventId),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-sheet/return')
  @HttpCode(200)
  async returnSheet(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.returnSheet(request.headers.cookie, org, teamId, eventId, body),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-sheet/lock') @HttpCode(200) async lock(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
  ) {
    return envelope(request, await this.service.lock(request.headers.cookie, org, teamId, eventId));
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-entries/:entryId/kind')
  @HttpCode(200)
  async kind(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.confirmKind(request.headers.cookie, org, teamId, eventId, entryId, body),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-entries/:entryId/return')
  @HttpCode(200)
  async returnEntry(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Param('entryId') id: string,
  ) {
    return envelope(
      request,
      await this.service.returnEntry(request.headers.cookie, org, teamId, eventId, id),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-candidates')
  @HttpCode(200)
  async candidates(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.saveCandidates(request.headers.cookie, org, teamId, eventId, body),
    );
  }
  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-words')
  @HttpCode(200)
  async words(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.exportWords(request.headers.cookie, org, teamId, eventId, body),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-album') @HttpCode(200) async album(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
  ) {
    return envelope(
      request,
      await this.service.exportAlbum(request.headers.cookie, org, teamId, eventId),
    );
  }

  @Post('roster-invites/resolve') @HttpCode(200) async resolve(
    @Req() request: ApiRequest,
    @Body() body: unknown,
  ) {
    return envelope(request, await this.service.resolveInvite(request.headers.cookie, body));
  }

  @Post('roster-applications') async apply(@Req() request: ApiRequest, @Body() body: unknown) {
    return envelope(
      request,
      await this.service.apply(request.headers.cookie, clientIp(request), body),
    );
  }

  @Get('me/roster-applications') async ownApplications(@Req() request: ApiRequest) {
    return envelope(request, await this.service.listOwn(request.headers.cookie));
  }

  @Get('me/roster-applications/:applicationId') async ownApplication(
    @Req() request: ApiRequest,
    @Param('applicationId') applicationId: string,
  ) {
    return envelope(
      request,
      await this.service.ownApplication(request.headers.cookie, applicationId),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-applications/:applicationId/withdraw')
  @HttpCode(200)
  async withdraw(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Param('applicationId') applicationId: string,
  ) {
    return envelope(
      request,
      await this.service.withdraw(request.headers.cookie, org, teamId, eventId, applicationId),
    );
  }

  @Post('orgs/:orgId/teams/:teamId/events/:eventId/roster-applications/:applicationId/review')
  @HttpCode(200)
  async review(
    @Req() request: ApiRequest,
    @Param('orgId') org: string,
    @Param('teamId') teamId: string,
    @Param('eventId') eventId: string,
    @Param('applicationId') applicationId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.review(request.headers.cookie, org, teamId, eventId, applicationId, body),
    );
  }

  @Post('me/roster-profile') @HttpCode(200) async profile(
    @Req() request: ApiRequest,
    @Body() body: unknown,
  ) {
    return envelope(request, await this.service.saveEntry(request.headers.cookie, body));
  }

  @Post('me/roster-entries/:entryId/avatar') @HttpCode(200) async avatar(
    @Req() request: ApiRequest,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ) {
    return envelope(
      request,
      await this.service.uploadAvatar(request.headers.cookie, entryId, body),
    );
  }

  @Post('me/roster-entries/:entryId/submit') @HttpCode(200) async submit(
    @Req() request: ApiRequest,
    @Param('entryId') entryId: string,
  ) {
    return envelope(request, await this.service.submitEntry(request.headers.cookie, entryId));
  }

  @Post('roster-exports/download') @HttpCode(200) async download(
    @Req() request: ApiRequest,
    @Body() body: unknown,
  ) {
    return envelope(request, await this.service.download(request.headers.cookie, body));
  }
}
