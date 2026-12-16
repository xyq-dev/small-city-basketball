import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import type { ApiRequest } from '../errors.js';
import { PlayerMarketService } from './market.js';
import { PlayerValueService } from './value.js';
import { PlayerPackService } from './packs.js';

const envelope = <T>(req: ApiRequest, data: T) => ({ data, meta: { requestId: req.requestId } });
@Controller('v1/player-bookings/market')
export class PlayerExchangeController {
  constructor(
    @Inject(PlayerMarketService) private readonly market: PlayerMarketService,
    @Inject(PlayerValueService) private readonly values: PlayerValueService,
    @Inject(PlayerPackService) private readonly packs: PlayerPackService,
  ) {}
  @Get() async workspace(@Req() req: ApiRequest) {
    return envelope(req, await this.market.workspace(req.headers.cookie));
  }
  @Get('values') async scores(@Req() req: ApiRequest) {
    return envelope(req, await this.values.workspace(req.headers.cookie));
  }
  @Get('packs') async packages(@Req() req: ApiRequest) {
    return envelope(req, await this.packs.workspace(req.headers.cookie));
  }
  @Post('packs') @HttpCode(200) async packageAction(@Req() req: ApiRequest, @Body() body: unknown) {
    return envelope(req, await this.packs.command(req.headers.cookie, body));
  }
  @Post('commands') @HttpCode(200) async command(@Req() req: ApiRequest, @Body() body: unknown) {
    return envelope(req, await this.market.command(req.headers.cookie, body));
  }
  @Get('events') async events(
    @Req() req: ApiRequest,
    @Query('orgId') orgId: string,
    @Query('teamId') teamId: string,
  ) {
    return envelope(req, await this.market.listLeaderEvents(req.headers.cookie, orgId, teamId));
  }
  @Get('matches') async matches(
    @Req() req: ApiRequest,
    @Query('orgId') orgId: string,
    @Query('teamId') teamId: string,
    @Query('eventId') eventId: string,
  ) {
    return envelope(
      req,
      await this.market.listLeaderMatches(req.headers.cookie, orgId, teamId, eventId),
    );
  }
  @Post('eligibility-preview') @HttpCode(200) async eligibility(
    @Req() req: ApiRequest,
    @Body() body: unknown,
  ) {
    return envelope(req, await this.market.previewEligibility(req.headers.cookie, body));
  }
}
