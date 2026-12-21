import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { ApiRequest } from './errors.js';
import { RosterPersonalService } from './roster-personal-service.js';

export const SCB_ROSTER_PERSONAL_SERVICE = 'SCB_ROSTER_PERSONAL_SERVICE';
const envelope = <T>(request: ApiRequest, data: T) => ({
  data,
  meta: { requestId: request.requestId },
});

@Controller('v1/me')
export class RosterPersonalController {
  constructor(@Inject(SCB_ROSTER_PERSONAL_SERVICE) readonly service: RosterPersonalService) {}

  @Get('roster-personal')
  async summary(@Req() request: ApiRequest) {
    return envelope(request, await this.service.summary(request.headers.cookie));
  }

  @Get('roster-personal/card')
  async card(@Req() request: ApiRequest) {
    return envelope(request, await this.service.card(request.headers.cookie));
  }

  @Post('roster-personal/card')
  @HttpCode(200)
  async saveCard(@Req() request: ApiRequest, @Body() body: unknown) {
    return envelope(request, await this.service.saveCard(request.headers.cookie, body));
  }

  @Post('roster-personal/team-display')
  @HttpCode(200)
  async teamDisplay(@Req() request: ApiRequest, @Body() body: unknown) {
    return envelope(request, await this.service.teamDisplay(request.headers.cookie, body));
  }

  @Post('roster-personal/forget')
  @HttpCode(200)
  async forget(@Req() request: ApiRequest, @Body() body: unknown) {
    return envelope(request, await this.service.forget(request.headers.cookie, body));
  }

  @Get('roster-applications/:applicationId/personal')
  async read(@Req() request: ApiRequest, @Param('applicationId') id: string) {
    return envelope(request, await this.service.read(request.headers.cookie, id));
  }

  @Post('roster-applications/:applicationId/personal')
  @HttpCode(200)
  async submit(
    @Req() request: ApiRequest,
    @Param('applicationId') id: string,
    @Body() body: unknown,
  ) {
    return envelope(request, await this.service.submit(request.headers.cookie, id, body));
  }
}
