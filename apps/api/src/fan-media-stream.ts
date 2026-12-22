import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { toUSVString } from 'node:util';
import type { Response } from 'express';
import { ApiError } from './errors.js';
import { mediaRange } from './media-domain.js';
import { FAN_MEDIA_EXTENSIONS, type FanContentType } from './fan-media-domain.js';

type LibraryFile = {
  filename: string;
  contentType: string;
  body?: Uint8Array;
  redirect?: string;
  byteLength?: number;
};

const unavailable = () =>
  new ApiError(503, 'MEDIA_STORAGE_UNAVAILABLE', '原片暂时无法读取，请稍后重试');

function disposition(file: LibraryFile, attachment: boolean) {
  const ext = FAN_MEDIA_EXTENSIONS[file.contentType as FanContentType];
  const basename = toUSVString(file.filename).replace(
    /[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,
    '_',
  );
  const suffix = basename.split('.').pop()?.toLowerCase();
  const safeName =
    suffix === ext || (ext === 'jpg' && suffix === 'jpeg') ? basename : basename + '.' + ext;
  const name = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `${attachment ? 'attachment' : 'inline'}; filename="fan-media.${ext}"; filename*=UTF-8''${name}`;
}

// The service has authenticated and audited this request. Keep the temporary COS
// URL server-side and never forward cookies, arbitrary request headers or redirects.
export async function sendLibraryMedia(response: Response, file: LibraryFile, attachment: boolean) {
  if (response.destroyed) return;
  const total = file.body?.length ?? file.byteLength;
  if (
    !total ||
    total < 0 ||
    !Number.isSafeInteger(total) ||
    !Object.hasOwn(FAN_MEDIA_EXTENSIONS, file.contentType)
  )
    throw unavailable();
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('Accept-Ranges', 'bytes');
  let range: ReturnType<typeof mediaRange>;
  try {
    range = mediaRange(response.req.headers.range?.toLowerCase(), total);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 416) throw error;
    response.setHeader('Content-Range', `bytes */${total}`);
    response.status(416).end();
    return;
  }
  const { start, end, partial } = range;
  const byteCount = end - start + 1;
  const expectedRange = partial ? `bytes ${start}-${end}/${total}` : null;
  const status = partial ? 206 : 200;
  const setHeaders = () => {
    response.status(status);
    response.setHeader('Content-Type', file.contentType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    response.setHeader('Content-Disposition', disposition(file, attachment));
    response.setHeader('Content-Length', String(byteCount));
    if (expectedRange) response.setHeader('Content-Range', expectedRange);
  };

  if (response.req.method === 'HEAD' || file.body) {
    setHeaders();
    response.end(response.req.method === 'HEAD' ? undefined : file.body?.subarray(start, end + 1));
    return;
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 60_000).unref();
  response.once('close', abort);
  try {
    const url = new URL(file.redirect ?? '');
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      !/^[a-z0-9-]+-[1-9]\d{4,19}\.cos\.[a-z]{2}-[a-z0-9-]+\.myqcloud\.com$/.test(url.hostname)
    )
      throw unavailable();
    const headers = new Headers({ 'Accept-Encoding': 'identity' });
    if (partial) headers.set('Range', `bytes=${start}-${end}`);
    const upstream = await fetch(url, {
      headers,
      redirect: 'error',
      credentials: 'omit',
      signal: controller.signal,
    });
    const length = upstream.headers.get('content-length');
    if (
      upstream.status !== status ||
      !upstream.body ||
      upstream.headers.get('content-range') !== expectedRange ||
      (length !== null && length !== String(byteCount)) ||
      (upstream.headers.get('content-encoding') ?? 'identity') !== 'identity'
    ) {
      if (upstream.body) void upstream.body.cancel().catch(() => {});
      throw unavailable();
    }

    let remaining = byteCount;
    const bounded = new Transform({
      transform(chunk: Buffer, _encoding, next) {
        timer.refresh();
        remaining -= chunk.length;
        if (remaining < 0) return next(unavailable());
        next(null, chunk);
      },
      flush(next) {
        next(remaining ? unavailable() : undefined);
      },
    });
    setHeaders();
    await pipeline(Readable.fromWeb(upstream.body), bounded, response, {
      signal: controller.signal,
    });
  } catch {
    // Signed fetch failures may contain a sensitive URL. Never reflect those details.
    if (response.destroyed) return;
    if (response.headersSent) response.destroy();
    else throw unavailable();
  } finally {
    clearTimeout(timer);
    response.off('close', abort);
    abort();
  }
}
