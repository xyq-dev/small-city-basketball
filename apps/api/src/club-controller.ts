import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { ApiRequest } from './errors.js';
import { ClubService } from './club-service.js';
import { objectInput } from './validation.js';

export const SCB_CLUB_SERVICE = 'SCB_CLUB_SERVICE';
const envelope = <T>(r: ApiRequest, data: T) => ({ data, meta: { requestId: r.requestId } });
const ip = (r: ApiRequest) => r.ip || r.socket.remoteAddress || 'unknown';

@Controller('v1')
export class ClubController {
  constructor(@Inject(SCB_CLUB_SERVICE) readonly service: ClubService) {}

  @Get('me/clubs')
  async mine(@Req() r: ApiRequest, @Query() query: unknown) {
    objectInput(query, []);
    return envelope(r, await this.service.mine(r.headers.cookie));
  }

  @Post('clubs')
  async create(@Req() r: ApiRequest, @Body() body: unknown) {
    return envelope(r, await this.service.create(r.headers.cookie, ip(r), body));
  }

  @Get('clubs/:id')
  async detail(@Req() r: ApiRequest, @Param('id') id: string, @Query() query: unknown) {
    objectInput(query, []);
    return envelope(r, await this.service.detail(r.headers.cookie, id));
  }

  @Get('clubs/:id/members')
  async members(@Req() r: ApiRequest, @Param('id') id: string, @Query() query: unknown) {
    objectInput(query, []);
    return envelope(r, await this.service.members(r.headers.cookie, id));
  }

  @Get('clubs/:id/roster-members')
  async rosterMembers(@Req() r: ApiRequest, @Param('id') id: string, @Query() query: unknown) {
    objectInput(query, []);
    return envelope(r, await this.service.rosterMembers(r.headers.cookie, id));
  }

  @Post('clubs/:id/member-avatar')
  @HttpCode(200)
  async memberAvatar(
    @Req() r: ApiRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Query() query: unknown,
  ) {
    objectInput(query, []);
    return envelope(r, await this.service.memberAvatar(r.headers.cookie, ip(r), id, body));
  }

  @Post('clubs/:id/settings')
  @HttpCode(200)
  async settings(@Req() r: ApiRequest, @Param('id') id: string, @Body() body: unknown) {
    return envelope(r, await this.service.settings(r.headers.cookie, id, body));
  }

  @Post('clubs/:id/link')
  @HttpCode(200)
  async link(@Req() r: ApiRequest, @Param('id') id: string, @Body() body: unknown) {
    return envelope(r, await this.service.link(r.headers.cookie, id, body));
  }

  @Post('clubs/:id/invite')
  @HttpCode(200)
  async invite(
    @Req() r: ApiRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Query() query: unknown,
  ) {
    objectInput(query, []);
    return envelope(r, await this.service.invite(r.headers.cookie, ip(r), id, body));
  }

  // Tokens belong in request bodies only; URLs and audit records must not contain them.
  @Post('club-invitations/resolve')
  @HttpCode(200)
  async resolve(@Req() r: ApiRequest, @Body() body: unknown, @Query() query: unknown) {
    objectInput(query, []);
    return envelope(r, await this.service.resolve(r.headers.cookie, ip(r), body));
  }

  @Post('club-invitations/apply')
  @HttpCode(200)
  async apply(@Req() r: ApiRequest, @Body() body: unknown, @Query() query: unknown) {
    objectInput(query, []);
    return envelope(r, await this.service.apply(r.headers.cookie, ip(r), body));
  }

  @Post('clubs/:id/members/:membershipId/remove')
  @HttpCode(200)
  async remove(
    @Req() r: ApiRequest,
    @Param('id') id: string,
    @Param('membershipId') member: string,
    @Body() body: unknown,
  ) {
    return envelope(r, await this.service.remove(r.headers.cookie, id, member, body));
  }

  @Post('club-applications/:id/withdraw')
  @HttpCode(200)
  async withdraw(@Req() r: ApiRequest, @Param('id') id: string, @Body() body: unknown) {
    return envelope(r, await this.service.withdraw(r.headers.cookie, id, body));
  }

  @Post('club-applications/:id/review')
  @HttpCode(200)
  async review(@Req() r: ApiRequest, @Param('id') id: string, @Body() body: unknown) {
    return envelope(r, await this.service.review(r.headers.cookie, id, body));
  }
}
