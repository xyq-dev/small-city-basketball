import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import type { StreamingWorkspace } from '../../../packages/contracts/streaming.js';
import { ApiError, forbidden, unauthenticated } from './errors.js';
import type { ApiRequest } from './errors.js';
import { hashToken, readSessionToken } from './security.js';
import { resourceId } from './validation.js';
import { SCB_STREAMING_SERVICE } from './streaming-controller.js';
import { directorCommand, DirectorSessions, type DirectorSubject } from './director-sessions.js';

interface LiveAccess {
  ceremonyDirector(cookie: string, org: string, event: string): Promise<DirectorSubject>;
  workspace(
    cookie: string,
    org: string,
    match: string,
    requireOpenEvent: true,
  ): Promise<Pick<StreamingWorkspace, 'match' | 'capabilities'>>;
}

@Controller('v1')
export class DirectorController implements OnModuleDestroy {
  private readonly sessions = new DirectorSessions();
  private readonly gc = setInterval(() => this.sessions.sweep(), 5_000).unref();

  constructor(@Inject(SCB_STREAMING_SERVICE) private readonly streaming: LiveAccess) {}

  onModuleDestroy() {
    clearInterval(this.gc);
    this.sessions.clear();
  }

  @Post('orgs/:orgId/matches/:matchId/director')
  @HttpCode(200)
  async direct(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('matchId') matchId: string,
    @Body() body: unknown,
  ) {
    const org = resourceId(orgId),
      match = resourceId(matchId);
    return this.run(r, body, org + ':' + match, async (cookie) => {
      const view = await this.streaming.workspace(cookie, org, match, true);
      if (!view.capabilities.canExecute || view.match.id !== match) throw forbidden();
      if (!['SCHEDULED', 'READY', 'LIVE'].includes(view.match.status))
        throw new ApiError(409, 'MATCH_CLOSED', '当前场次不可接入机位');
      return view.match;
    });
  }

  @Post('orgs/:orgId/events/:eventId/ceremony-director')
  @HttpCode(200)
  async ceremony(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    const org = resourceId(orgId),
      event = resourceId(eventId);
    return this.run(r, body, org + ':ceremony:' + event, async (cookie) => {
      const subject = await this.streaming.ceremonyDirector(cookie, org, event);
      if (subject.id !== event || subject.eventId !== event) throw forbidden();
      return subject;
    });
  }

  private async run(
    r: ApiRequest,
    body: unknown,
    key: string,
    authorize: (cookie: string) => Promise<DirectorSubject>,
  ) {
    const command = directorCommand(body);
    const cookie = r.headers.cookie;
    const session = readSessionToken(cookie);
    if (!cookie || !session) throw unauthenticated();
    // Neither a matching account role nor knowledge of the tab id grants another session control.
    const owner = hashToken(session + ':' + command.directorId);
    let subject: DirectorSubject;
    try {
      // Revalidate the session and the resource-specific role on every heartbeat.
      subject = await authorize(cookie);
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) this.sessions.release(key, owner);
      throw error;
    }
    const data = this.sessions.command(key, owner, subject, command);
    return { data, meta: { requestId: r.requestId } };
  }

  @Post('director/camera')
  @HttpCode(200)
  camera(@Req() r: ApiRequest, @Body() body: unknown) {
    // Cookie authentication never grants camera access. All authority is scoped to one invitation/device.
    return { data: this.sessions.camera(body), meta: { requestId: r.requestId } };
  }
}
