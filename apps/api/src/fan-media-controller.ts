import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiError, forbidden, type ApiRequest } from './errors.js';
import { FanMediaService } from './fan-media-service.js';
import { sendLibraryMedia } from './fan-media-stream.js';

export const SCB_FAN_MEDIA_SERVICE = 'SCB_FAN_MEDIA_SERVICE';
const envelope = <T>(r: ApiRequest, data: T) => ({ data, meta: { requestId: r.requestId } });

function sendStored(
  response: Response,
  file: { filename: string; contentType: string; body?: Uint8Array; redirect?: string },
  attachment: boolean,
) {
  if (file.redirect) {
    response.status(302);
    response.setHeader('Location', file.redirect);
    response.setHeader('Cache-Control', 'private, no-store');
    response.end();
    return;
  }
  sendFile(
    response,
    {
      filename: file.filename,
      contentType: file.contentType,
      body: file.body || new Uint8Array(),
    },
    attachment,
  );
}

function sendFile(
  response: Response,
  file: { filename: string; contentType: string; body: Uint8Array },
  attachment: boolean,
) {
  const name = encodeURIComponent(file.filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  response.status(200);
  response.setHeader('Content-Type', file.contentType);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('Content-Length', String(file.body.length));
  response.setHeader(
    'Content-Disposition',
    `${attachment ? 'attachment' : 'inline'}; filename="fan-media"; filename*=UTF-8''${name}`,
  );
  if (attachment) response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  response.end(file.body);
}

@Controller('v1/fan-media')
export class FanMediaController {
  constructor(@Inject(SCB_FAN_MEDIA_SERVICE) private readonly fan: FanMediaService) {}
  @Get('limits') async limits(@Req() r: ApiRequest, @Query() query: unknown) {
    return envelope(r, await this.fan.limits(r.headers.cookie, query));
  }
  @Get('mine') async mine(@Req() r: ApiRequest) {
    return envelope(r, await this.fan.mine(r.headers.cookie));
  }
  @Post('assets') async create(
    @Req() r: ApiRequest,
    @Res({ passthrough: true }) response: Response,
    @Body() raw: unknown,
  ) {
    const result = await this.fan.createAsset(r.headers.cookie, raw);
    response.status(result.created ? 201 : 200);
    return envelope(r, result.data);
  }
  @Put('assets/:assetId/parts/:partNumber') async part(
    @Req() r: ApiRequest,
    @Param('assetId') assetId: string,
    @Param('partNumber') partNumber: string,
    @Headers('x-part-sha256') sha: string,
  ) {
    const body = Buffer.isBuffer(r.body) ? r.body : Buffer.alloc(0);
    return envelope(
      r,
      await this.fan.putPart(r.headers.cookie, assetId, partNumber, body, sha ?? ''),
    );
  }
  @Post('assets/:assetId/complete') @HttpCode(200) async complete(
    @Req() r: ApiRequest,
    @Param('assetId') assetId: string,
  ) {
    return envelope(r, await this.fan.complete(r.headers.cookie, assetId));
  }
  @Post('assets/:assetId/commands') @HttpCode(200) async command(
    @Req() r: ApiRequest,
    @Param('assetId') assetId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.ownerCommand(r.headers.cookie, assetId, raw));
  }
  @Get('assets/:assetId/content') async content(
    @Req() r: ApiRequest,
    @Res() response: Response,
    @Param('assetId') assetId: string,
  ) {
    sendStored(response, await this.fan.ownerContent(r.headers.cookie, assetId), false);
  }
}

@Controller('v1/orgs/:orgId')
export class FanMediaStaffController {
  constructor(@Inject(SCB_FAN_MEDIA_SERVICE) private readonly fan: FanMediaService) {}
  @Get('fan-media/settings') async readSettings(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
  ) {
    return envelope(r, await this.fan.readSettings(r.headers.cookie, orgId));
  }
  @Put('fan-media/settings') async saveSettings(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.saveSettings(r.headers.cookie, orgId, raw));
  }
  @Get('fan-media/withdrawals') async withdrawals(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
  ) {
    return envelope(r, await this.fan.withdrawals(r.headers.cookie, orgId));
  }
  @Post('fan-media/withdrawals/:withdrawalId/resolve') @HttpCode(200) async resolve(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('withdrawalId') withdrawalId: string,
    @Body() raw: unknown,
  ) {
    return envelope(
      r,
      await this.fan.resolveWithdrawal(r.headers.cookie, orgId, withdrawalId, raw),
    );
  }
  @Get('fan-media/workbench') async workbench(@Req() r: ApiRequest, @Param('orgId') orgId: string) {
    return envelope(r, await this.fan.workbench(r.headers.cookie, orgId));
  }
  @Get('fan-media/projects') async projects(@Req() r: ApiRequest, @Param('orgId') orgId: string) {
    return envelope(r, await this.fan.projects(r.headers.cookie, orgId, r.get('x-project-user')));
  }
  @Post('fan-media/projects') @HttpCode(200) async saveProject(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Body() raw: unknown,
  ) {
    return envelope(
      r,
      await this.fan.saveProject(r.headers.cookie, orgId, raw, r.get('x-project-user')),
    );
  }
  @Get('fan-media/archive') async archiveList(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Query() raw: unknown,
  ) {
    return envelope(r, await this.fan.archiveList(r.headers.cookie, orgId, raw));
  }
  @Post('fan-media/archive') @HttpCode(200) async archiveCommand(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.archiveCommand(r.headers.cookie, orgId, raw));
  }
  @Get('fan-media/archive/history') async archiveHistory(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Query() raw: unknown,
  ) {
    return envelope(r, await this.fan.archiveHistory(r.headers.cookie, orgId, raw));
  }
  @Get('fan-media/trash') async trashList(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Query() raw: unknown,
  ) {
    return envelope(r, await this.fan.trashList(r.headers.cookie, orgId, raw));
  }
  @Post('fan-media/trash') @HttpCode(200) async trashCommand(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.trashCommand(r.headers.cookie, orgId, raw));
  }
  @Get('fan-media/library') async library(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Query() query: unknown,
  ) {
    return envelope(r, await this.fan.library(r.headers.cookie, orgId, query));
  }
  @Get('fan-media/intake') async intake(@Req() r: ApiRequest, @Param('orgId') orgId: string) {
    return envelope(r, await this.fan.readIntake(r.headers.cookie, orgId));
  }
  @Put('fan-media/intake') async saveIntake(@Req() r: ApiRequest, @Body() raw: unknown) {
    return envelope(r, await this.fan.saveIntake(r.headers.cookie, raw));
  }
  @Post('fan-media/packs') @HttpCode(201) async libraryPack(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.createLibraryPack(r.headers.cookie, orgId, raw));
  }
  @Post('fan-media/items/:assetId/review') @HttpCode(200) async libraryReview(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('assetId') assetId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.reviewLibrary(r.headers.cookie, orgId, assetId, raw));
  }
  @Get('fan-media/items/:assetId/preview') async libraryPreview(
    @Req() r: ApiRequest,
    @Res() response: Response,
    @Param('orgId') orgId: string,
    @Param('assetId') assetId: string,
  ) {
    await sendLibraryMedia(
      response,
      await this.fan.previewLibrary(r.headers.cookie, orgId, assetId),
      false,
    );
  }
  @Get('fan-media/items/:assetId/preview-proxy') async libraryPreviewProxy(
    @Req() r: ApiRequest,
    @Res() response: Response,
    @Param('orgId') orgId: string,
    @Param('assetId') assetId: string,
  ) {
    response.setHeader('X-Preview-Proxy', '1');
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const site = r.get('Sec-Fetch-Site');
    if (
      (site && site !== 'same-origin' && site !== 'none') ||
      (r.headers.origin && r.headers.origin !== this.fan.options.appOrigin)
    )
      throw forbidden();
    const body = await this.fan.previewProxy(r.headers.cookie, orgId, assetId).catch((error) => {
      if (error instanceof ApiError && error.code === 'MEDIA_STORAGE_UNAVAILABLE') return 204;
      throw error;
    });
    if (typeof body === 'number') {
      if (body === 202) response.setHeader('Retry-After', '2');
      response.status(body).end();
      return;
    }
    await sendLibraryMedia(
      response,
      { filename: 'preview.mp4', contentType: 'video/mp4', body },
      false,
    );
  }
  @Get('fan-media/items/:assetId/original') async libraryOriginal(
    @Req() r: ApiRequest,
    @Res() response: Response,
    @Param('orgId') orgId: string,
    @Param('assetId') assetId: string,
    @Query() query: Record<string, unknown>,
  ) {
    await sendLibraryMedia(
      response,
      await this.fan.originalLibrary(r.headers.cookie, orgId, assetId, query ?? {}),
      true,
    );
  }
  @Post('fan-media/items/:assetId/assign') @HttpCode(200) async assign(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('assetId') assetId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.assignLibrary(r.headers.cookie, orgId, assetId, raw));
  }
  @Get('events/:eventId/fan-media') async list(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Query() query: unknown,
  ) {
    return envelope(r, await this.fan.list(r.headers.cookie, orgId, eventId, query));
  }
  @Post('events/:eventId/fan-media/packs') @HttpCode(201) async pack(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.createPack(r.headers.cookie, orgId, eventId, raw));
  }
  @Post('events/:eventId/fan-media/packs/:packId/export') async exportPack(
    @Req() r: ApiRequest,
    @Res() response: Response,
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Param('packId') packId: string,
  ) {
    const result = await this.fan.exportPack(r.headers.cookie, orgId, eventId, packId);
    if (!result.archive) {
      response.status(200).json(envelope(r, { ...result.manifest, message: result.message }));
      return;
    }
    sendStored(
      response,
      { filename: 'fan-edit-pack.zip', contentType: 'application/zip', body: result.archive },
      true,
    );
  }
  @Post('events/:eventId/fan-media/:assetId/review') @HttpCode(200) async review(
    @Req() r: ApiRequest,
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Param('assetId') assetId: string,
    @Body() raw: unknown,
  ) {
    return envelope(r, await this.fan.review(r.headers.cookie, orgId, eventId, assetId, raw));
  }
  @Get('events/:eventId/fan-media/:assetId/preview') async preview(
    @Req() r: ApiRequest,
    @Res() response: Response,
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Param('assetId') assetId: string,
  ) {
    sendStored(response, await this.fan.preview(r.headers.cookie, orgId, eventId, assetId), false);
  }
  @Get('events/:eventId/fan-media/:assetId/original') async original(
    @Req() r: ApiRequest,
    @Res() response: Response,
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Param('assetId') assetId: string,
    @Query() query: Record<string, unknown>,
  ) {
    sendStored(
      response,
      await this.fan.openOriginal(r.headers.cookie, orgId, eventId, assetId, query ?? {}),
      true,
    );
  }
}
