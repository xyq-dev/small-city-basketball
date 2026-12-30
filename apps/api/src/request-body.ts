import { json, raw } from 'express';
import type { RequestHandler } from 'express';
import type { ApiRequest } from './errors.js';
import { FAN_PART_BYTES } from './fan-media-domain.js';

const posterStudioPath = '/v1/platform/poster-studio/images';

export const WECHAT_PAYMENT_NOTIFICATION_PATH = '/v1/payments/wechat/notifications';
const tradeNotificationPath = /^\/v1\/trade-notifications\/[A-Za-z0-9_-]{1,80}$/;
const soloVideoPath =
  /^\/v1\/orgs\/[0-9a-f-]{36}\/events\/[0-9a-f-]{36}\/organizer\/solo\/(?:[0-9a-f-]{36}|[A-Za-z0-9_-]{43})\/video$/i;
const uploadPath = /^\/v1\/orgs\/[0-9a-f-]{36}\/(?:entries|matches)\/[0-9a-f-]{36}\/media-files$/i;
// C19: the idempotent whole-file upload shares the original upload lane and limit.
const requestUploadPath =
  /^\/v1\/orgs\/[0-9a-f-]{36}\/matches\/[0-9a-f-]{36}\/media-file-requests$/i;
// C23: only the exact private draft PUT accepts one bounded image/document patch.
const participantDraftPath =
  /^\/v1\/orgs\/[0-9a-f-]{36}\/entries\/[0-9a-f-]{36}\/participant-materials\/mine$/i;
// C19: one 512 KiB chunk (base64 plus small JSON fields) fits well inside 1 MB.
const chunkPath =
  /^\/v1\/orgs\/[0-9a-f-]{36}\/matches\/[0-9a-f-]{36}\/media-upload-sessions\/[0-9a-f-]{36}\/chunks\/\d{1,2}$/i;
export function isPaymentNotificationRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return (
    request.method === 'POST' &&
    (request.path === WECHAT_PAYMENT_NOTIFICATION_PATH || tradeNotificationPath.test(request.path))
  );
}
export function isMediaUploadRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return (
    (request.method === 'POST' &&
      (soloVideoPath.test(request.path) ||
        uploadPath.test(request.path) ||
        requestUploadPath.test(request.path))) ||
    (request.method === 'PUT' && participantDraftPath.test(request.path))
  );
}
export function isMediaChunkRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return request.method === 'PUT' && chunkPath.test(request.path);
}
const fanPartPath = /^\/v1\/fan-media\/assets\/[0-9a-f-]{36}\/parts\/(?:[1-9][0-9]{0,3}|10000)$/i;
export function isFanPartRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return request.method === 'PUT' && fanPartPath.test(request.path);
}

export function isGovernanceAttachmentRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return (
    request.method === 'PUT' &&
    /^\/v1\/me\/governance\/cases\/[0-9a-f-]{36}\/attachments\/[0-9a-f-]{36}$/i.test(request.path)
  );
}
const rosterAvatarPath = /^\/v1\/me\/roster-entries\/[0-9a-f-]{36}\/avatar$/i;
export function isRosterAvatarRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return (
    request.method === 'POST' &&
    (request.path === '/v1/me/roster-personal/card' ||
      rosterAvatarPath.test(request.path) ||
      /^\/v1\/me\/roster-applications\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/personal$/i.test(
        request.path,
      ))
  );
}
export function isGuardianProofRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return (
    request.method === 'POST' &&
    /^\/v1\/youth-guardian-requests\/[0-9a-f-]{36}\/confirm$/i.test(request.path)
  );
}
export function isInsuranceProviderNoticeRequest(request: Pick<ApiRequest, 'method' | 'path'>) {
  return request.method === 'POST' && request.path === '/v1/insurance/provider-notices';
}

type Lane = { active: number; max: number; timeoutMs: number; parser: RequestHandler };

/** Apply a larger limit only after the exact upload route claims a bounded slot. */
export function requestBodyMiddleware(): RequestHandler {
  const ordinary = json({ limit: '100kb', inflate: false });
  const upload: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 30_000,
    parser: json({ limit: '12mb', inflate: false }),
  };
  const governance: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 30_000,
    parser: json({ limit: '6mb', inflate: false }),
  };
  const guardian: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 30_000,
    parser: json({ limit: '12mb', inflate: false }),
  };
  const chunk: Lane = {
    active: 0,
    max: 8,
    timeoutMs: 30_000,
    parser: json({ limit: '1mb', inflate: false }),
  };
  const fanPart: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 120_000,
    parser: raw({ limit: FAN_PART_BYTES, inflate: false, type: () => true }),
  };
  const rosterAvatar: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 30_000,
    parser: json({ limit: '3mb', inflate: false }),
  };
  const posterStudio: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 30_000,
    parser: json({ limit: 1_100_000, inflate: false }),
  };
  const displayProfile: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 30_000,
    parser: json({ limit: '352kb', inflate: false }),
  };
  const policyDraft: Lane = {
    active: 0,
    max: 2,
    timeoutMs: 30_000,
    parser: json({ limit: '512kb', inflate: false }),
  };
  const notification = json({
    limit: '100kb',
    inflate: false,
    verify(request, _response, buffer) {
      (request as ApiRequest).rawBody = Buffer.from(buffer);
    },
  });
  return (incoming, response, next) => {
    const request = incoming as ApiRequest;
    if (isPaymentNotificationRequest(request)) return notification(request, response, next);
    const lane =
      request.method === 'POST' &&
      /^\/v1\/orgs\/[0-9a-f-]{36}\/events\/[0-9a-f-]{36}\/organizer\/(?:parse|preview|confirm|rosters\/(?:preview|commit))$/i.test(
        request.path,
      )
        ? chunk
        : request.method === 'POST' && request.path === '/v1/me/display-profile'
          ? displayProfile
          : request.method === 'POST' && request.path === '/v1/platform/wechat-credentials/draft'
            ? policyDraft
            : request.method === 'POST' && request.path === posterStudioPath
              ? posterStudio
              : isRosterAvatarRequest(request)
                ? rosterAvatar
                : isGuardianProofRequest(request)
                  ? guardian
                  : isGovernanceAttachmentRequest(request)
                    ? governance
                    : isMediaUploadRequest(request)
                      ? upload
                      : isMediaChunkRequest(request)
                        ? chunk
                        : isFanPartRequest(request)
                          ? fanPart
                          : null;
    if (!lane) return ordinary(request, response, next);
    if (lane.active >= lane.max) {
      response.setHeader('Retry-After', '1');
      response.status(429).json({
        error: {
          code: 'UPLOAD_BUSY',
          message: '当前上传繁忙，请稍后重试',
          requestId: request.requestId,
        },
      });
      request.resume();
      return;
    }
    lane.active++;
    const timer = setTimeout(() => {
      if (!response.headersSent)
        response.status(408).json({
          error: {
            code: 'UPLOAD_TIMEOUT',
            message: '上传读取超时，请重试',
            requestId: request.requestId,
          },
        });
      request.destroy();
    }, lane.timeoutMs);
    timer.unref();
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        lane.active--;
        clearTimeout(timer);
      }
    };
    response.once('finish', release);
    response.once('close', release);
    request.once('aborted', release);
    lane.parser(request, response, (error) => {
      clearTimeout(timer);
      next(error);
    });
  };
}
