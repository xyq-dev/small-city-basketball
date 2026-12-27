import { Controller, Get, Inject, Param, Req } from '@nestjs/common';
import type { DirectorAds } from '@small-city-basketball/contracts';
import type { ApiRequest } from './errors.js';
import { SCB_SPONSORSHIP_SERVICE } from './sponsorship-controller.js';
import { SCB_STREAMING_SERVICE } from './streaming-controller.js';
import type { StreamingService } from './streaming-service.js';
import type { SponsorshipService } from './sponsorship-service.js';

function mediaDigest(publicationId: string) {
  try {
    const manifest = JSON.parse(process.env.SCB_DIRECTOR_MEDIA_JSON ?? '{}');
    const hash: unknown = manifest?.[publicationId];
    return typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash) ? hash : null;
  } catch {
    return null;
  }
}

@Controller('v1/orgs/:orgId/matches/:matchId')
export class DirectorAdsController {
  constructor(
    @Inject(SCB_STREAMING_SERVICE) private readonly streaming: StreamingService,
    @Inject(SCB_SPONSORSHIP_SERVICE) private readonly sponsors: SponsorshipService,
  ) {}

  @Get('director-ads')
  async get(@Req() r: ApiRequest, @Param('orgId') org: string, @Param('matchId') matchId: string) {
    const { match } = await this.streaming.workspace(r.headers.cookie, org, matchId, true);
    const rows = await this.sponsors.directorAds(org, match.eventId);
    const data: DirectorAds = {
      serverTime: rows.serverTime,
      items: rows.items.map((row) => ({ ...row, mediaSha256: mediaDigest(row.publicationId) })),
    };
    return { data, meta: { requestId: r.requestId } };
  }
}
