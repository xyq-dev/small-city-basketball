import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POSTER_IMAGE_MODEL,
  generatePosterImage,
  normalizePosterImageConfig,
  POSTER_IMAGE_SIZE,
  readPosterImageConfig,
} from './poster-studio-image-service.js';

const config = { apiKey: 'sk-synthetic-never-sent' };
const input = { prompt: '渔网杯篮球海报', quality: 'medium' };
let png: Buffer;
let jpeg: Buffer;
const imageResponse = () => Response.json({ data: [{ b64_json: png.toString('base64') }] });
beforeAll(async () => {
  png = await sharp({ create: { width: 2, height: 3, channels: 3, background: '#ff9a00' } })
    .png()
    .toBuffer();
  jpeg = await sharp(png).jpeg().toBuffer();
});
afterEach(() => vi.unstubAllEnvs());

describe('poster image adapter (synthetic upstream only)', () => {
  it('sends exactly one generation and returns PNG without exposing identity or credentials', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(imageResponse());
    expect(await generatePosterImage(config, input, 'platform-user', { transport })).toEqual(png);
    expect(transport).toHaveBeenCalledTimes(1);
    const [url, init] = transport.mock.calls[0]!;
    expect(url).toBe('https://api.openai.com/v1/images/generations');
    expect(init?.redirect).toBe('error');
    expect(JSON.parse(init?.body as string)).toEqual({
      model: DEFAULT_POSTER_IMAGE_MODEL,
      prompt: input.prompt,
      n: 1,
      size: POSTER_IMAGE_SIZE,
      quality: 'medium',
      output_format: 'png',
      safety_identifier: createHash('sha256').update('platform-user').digest('hex'),
    });
    expect(JSON.stringify(init?.body)).not.toContain('platform-user');
  });

  it('uses multipart edits with the bounded JPEG and keeps its own content-type boundary', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(imageResponse());
    await generatePosterImage(
      config,
      {
        ...input,
        quality: 'high',
        backgroundImage: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
      },
      'operator',
      { transport },
    );
    const [url, init] = transport.mock.calls[0]!;
    expect(url).toBe('https://api.openai.com/v1/images/edits');
    expect(init?.headers).not.toHaveProperty('Content-Type');
    const body = init?.body as FormData;
    expect(body.get('quality')).toBe('high');
    expect(body.get('output_format')).toBe('png');
    const file = body.get('image[]') as File;
    expect(file.type).toBe('image/jpeg');
    expect(Buffer.from(await file.arrayBuffer())).toEqual(jpeg);
  });

  it.each([
    [null, 'INVALID_INPUT'],
    [[], 'INVALID_INPUT'],
    [{ ...input, prompt: ' ' }, 'INVALID_PROMPT'],
    [{ ...input, prompt: 'a'.repeat(32_001) }, 'INVALID_PROMPT'],
    [{ ...input, quality: 'ultra' }, 'INVALID_QUALITY'],
    [{ ...input, backgroundImage: 1 }, 'INVALID_BACKGROUND'],
    [{ ...input, backgroundImage: 'a'.repeat(900_001) }, 'INVALID_BACKGROUND'],
    [{ ...input, backgroundImage: 'data:image/jpeg;base64,/9j/' }, 'INVALID_BACKGROUND'],
    [{ ...input, backgroundImage: 'data:image/png;base64,AAAA' }, 'INVALID_BACKGROUND'],
    [{ ...input, unexpected: 'a'.repeat(1_100_000) }, 'TOO_LARGE'],
  ])('rejects invalid/bounded input without an upstream call %#', async (body, code) => {
    const transport = vi.fn<typeof fetch>();
    await expect(
      generatePosterImage(config, body, 'operator', { transport }),
    ).rejects.toMatchObject({ code });
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'secret-upstream-detail', 503, 'INVALID_API_KEY'],
    [403, undefined, 503, 'MODEL_ACCESS'],
    [404, undefined, 503, 'MODEL_ACCESS'],
    [429, undefined, 429, 'RATE_LIMITED'],
    [400, 'insufficient_quota', 402, 'QUOTA_EXCEEDED'],
    [400, 'billing_hard_limit_reached', 402, 'QUOTA_EXCEEDED'],
    [400, 'moderation_blocked', 422, 'CONTENT_REJECTED'],
    [400, 'content_policy_violation', 422, 'CONTENT_REJECTED'],
    [500, undefined, 502, 'UPSTREAM_ERROR'],
  ])(
    'maps HTTP %s / %s to fixed safe errors without retry',
    async (upstreamStatus, upstreamCode, status, code) => {
      const transport = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json(
            { error: { code: upstreamCode, message: config.apiKey } },
            { status: upstreamStatus },
          ),
        );
      const failure = await generatePosterImage(config, input, 'operator', { transport }).catch(
        (error) => error,
      );
      expect(failure).toMatchObject({ status, code });
      expect(failure.message).not.toContain(config.apiKey);
      expect(failure.message).not.toContain('secret-upstream-detail');
      expect(transport).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['not-json', 'INVALID_RESPONSE'],
    [JSON.stringify({ data: [] }), 'NO_IMAGE'],
    [JSON.stringify({ data: [{ b64_json: '%%%invalid' }] }), 'INVALID_IMAGE'],
    [
      JSON.stringify({
        data: [{ b64_json: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64') }],
      }),
      'INVALID_IMAGE',
    ],
  ])('rejects malformed upstream responses %#', async (body, code) => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response(body));
    await expect(
      generatePosterImage(config, input, 'operator', { transport }),
    ).rejects.toMatchObject({ code, status: 502 });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('bounds upstream data before base64 decoding', async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(new Response('a'.repeat(18_000_001)));
    await expect(
      generatePosterImage(config, input, 'operator', { transport }),
    ).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
  });

  it('rejects truncated image pixel data even when the signature/header is present', async () => {
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ data: [{ b64_json: png.subarray(0, 45).toString('base64') }] }),
      );
    await expect(
      generatePosterImage(config, input, 'operator', { transport }),
    ).rejects.toMatchObject({ code: 'INVALID_IMAGE' });
    transport.mockClear();
    await expect(
      generatePosterImage(
        config,
        {
          ...input,
          backgroundImage: `data:image/jpeg;base64,${jpeg.subarray(0, jpeg.length - 30).toString('base64')}`,
        },
        'operator',
        { transport },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_BACKGROUND' });
    expect(transport).not.toHaveBeenCalled();
  });

  it('aborts a timeout without an automatic second paid attempt', async () => {
    const transport = vi.fn<typeof fetch>().mockImplementation(
      async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error(config.apiKey)), {
            once: true,
          });
        }),
    );
    await expect(
      generatePosterImage(config, input, 'operator', { transport, timeoutMs: 10 }),
    ).rejects.toMatchObject({ code: 'GENERATION_TIMEOUT', status: 504 });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('aborts an incomplete response stream and honours an already closed client', async () => {
    const cancel = vi.fn();
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(new ReadableStream({ cancel })));
    await expect(
      generatePosterImage(config, input, 'operator', { transport, timeoutMs: 10 }),
    ).rejects.toMatchObject({ code: 'GENERATION_TIMEOUT' });
    expect(cancel).toHaveBeenCalledTimes(1);
    transport.mockClear();
    await expect(
      generatePosterImage(config, input, 'operator', { transport, signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ code: 'GENERATION_TIMEOUT' });
    expect(transport).not.toHaveBeenCalled();
  });

  it('maps network failures safely and never retries', async () => {
    const transport = vi.fn<typeof fetch>().mockRejectedValue(new Error(config.apiKey));
    const failure = await generatePosterImage(config, input, 'operator', { transport }).catch(
      (error) => error,
    );
    expect(failure).toMatchObject({ code: 'CONNECTION_FAILED', status: 502 });
    expect(failure.message).not.toContain(config.apiKey);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('leaves absent/invalid dedicated configuration disabled without startup failure', async () => {
    vi.stubEnv('SCB_POSTER_OPENAI_API_KEY', '');
    vi.stubEnv('SCB_POSTER_OPENAI_API_KEY_FILE', undefined);
    vi.stubEnv('SCB_POSTER_IMAGE_MODEL', undefined);
    expect(normalizePosterImageConfig(readPosterImageConfig()).configured).toBe(false);
    vi.stubEnv('SCB_POSTER_OPENAI_API_KEY', config.apiKey);
    expect(normalizePosterImageConfig(readPosterImageConfig()).configured).toBe(true);
    vi.stubEnv('SCB_POSTER_IMAGE_MODEL', 'invalid-model');
    expect(normalizePosterImageConfig(readPosterImageConfig()).configured).toBe(false);
    const transport = vi.fn<typeof fetch>();
    await expect(generatePosterImage({}, input, 'operator', { transport })).rejects.toMatchObject({
      code: 'NOT_CONFIGURED',
    });
    expect(transport).not.toHaveBeenCalled();
    expect(normalizePosterImageConfig({ apiKey: 'bad\nheader' }).configured).toBe(false);
  });
});
