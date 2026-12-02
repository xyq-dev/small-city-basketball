import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ApiError } from './errors.js';
import { readRequiredSecret } from './env.js';

export const POSTER_IMAGE_SIZE = '1152x2048';
export const DEFAULT_POSTER_IMAGE_MODEL = 'gpt-image-2.5-flare';
export const POSTER_REQUEST_LIMIT = 1_100_000;
const RESPONSE_LIMIT = 18_000_000;
const models = new Set([DEFAULT_POSTER_IMAGE_MODEL, 'gpt-image-2.5-sunburst', 'gpt-image-2']);

export interface PosterImageConfig {
  apiKey?: string;
  model?: string;
}
export interface PosterImageInput {
  prompt: string;
  quality: 'medium' | 'high';
  backgroundImage?: string;
}
export interface PosterImageDependencies {
  transport?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** This feature has its own runtime secret. Missing/invalid configuration never blocks API startup. */
export function readPosterImageConfig(): PosterImageConfig {
  try {
    const configured = Boolean(
      process.env.SCB_POSTER_OPENAI_API_KEY?.trim() || process.env.SCB_POSTER_OPENAI_API_KEY_FILE,
    );
    return {
      apiKey: configured ? readRequiredSecret('SCB_POSTER_OPENAI_API_KEY') : undefined,
      model: process.env.SCB_POSTER_IMAGE_MODEL,
    };
  } catch {
    return {};
  }
}

export function normalizePosterImageConfig(config: PosterImageConfig) {
  const apiKey = config.apiKey?.trim();
  const model = config.model?.trim() || DEFAULT_POSTER_IMAGE_MODEL;
  return {
    apiKey,
    model,
    configured: Boolean(apiKey && /^[\x21-\x7e]{1,16384}$/.test(apiKey) && models.has(model)),
  };
}

export function parsePosterImageInput(body: unknown): PosterImageInput {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new ApiError(400, 'INVALID_INPUT', '生成请求格式无效。');
  if (Buffer.byteLength(JSON.stringify(body)) > POSTER_REQUEST_LIMIT)
    throw new ApiError(413, 'TOO_LARGE', '图片或提示词过大，请减少内容后重试。');
  const input = body as Record<string, unknown>;
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 32_000)
    throw new ApiError(400, 'INVALID_PROMPT', '请提供完整提示词，长度须在 1–32000 字符内。');
  if (input.quality !== 'medium' && input.quality !== 'high')
    throw new ApiError(400, 'INVALID_QUALITY', '请选择标准或精细画质。');
  if (
    input.backgroundImage !== undefined &&
    (typeof input.backgroundImage !== 'string' || input.backgroundImage.length > 900_000)
  )
    throw new ApiError(400, 'INVALID_BACKGROUND', '背景图无效或过大，请重新上传。');
  return {
    prompt: input.prompt,
    quality: input.quality,
    backgroundImage: input.backgroundImage as string | undefined,
  };
}

function decodeBase64(value: string) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 === 1)
    throw new Error('Invalid base64');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, ''))
    throw new Error('Invalid base64');
  return bytes;
}

async function backgroundFile(value?: string): Promise<File | undefined> {
  if (!value) return;
  try {
    const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) throw new Error();
    const bytes = decodeBase64(match[1]!);
    const decoded = sharp(bytes, { limitInputPixels: 16_777_216, failOn: 'warning' });
    const meta = await decoded.metadata();
    if (meta.format !== 'jpeg' || !meta.width || !meta.height) throw new Error();
    await decoded.stats();
    return new File([new Uint8Array(bytes)], 'poster-background.jpg', { type: 'image/jpeg' });
  } catch {
    throw new ApiError(400, 'INVALID_BACKGROUND', '背景图内容无效，请重新上传 JPEG 背景图。');
  }
}

async function boundedText(body: ReadableStream<Uint8Array> | null, signal: AbortSignal) {
  if (!body) return '';
  const reader = body.getReader();
  const abort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', abort, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      length += value.byteLength;
      if (length > RESPONSE_LIMIT) {
        await reader.cancel();
        throw new ApiError(502, 'RESPONSE_TOO_LARGE', '图片服务返回的内容过大，请稍后手动重试。');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, length).toString('utf8');
  } finally {
    signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}

function upstreamFailure(status: number, code?: string) {
  if (code === 'insufficient_quota' || code === 'billing_hard_limit_reached')
    return new ApiError(402, 'QUOTA_EXCEEDED', 'OpenAI API 额度不足，请检查专用项目的余额和预算。');
  if (status === 401)
    return new ApiError(503, 'INVALID_API_KEY', '专用 API 密钥无效或已过期，请由平台管理员更新。');
  if (status === 403 || status === 404)
    return new ApiError(
      503,
      'MODEL_ACCESS',
      '当前 OpenAI 项目没有此图片模型权限，请由平台管理员核验模型配置与权限。',
    );
  if (status === 429)
    return new ApiError(
      429,
      'RATE_LIMITED',
      '图片服务暂时繁忙，请稍后手动重试。系统不会自动重复扣费请求。',
    );
  if (code === 'moderation_blocked' || code === 'content_policy_violation')
    return new ApiError(422, 'CONTENT_REJECTED', '图片请求未通过内容检查，请调整提示词后重试。');
  return new ApiError(502, 'UPSTREAM_ERROR', 'OpenAI 未能完成本次图片生成，请稍后手动重试。');
}

/** One invocation makes at most one upstream request. All returned errors exclude upstream text/secrets. */
export async function generatePosterImage(
  configInput: PosterImageConfig,
  body: unknown,
  userId: string,
  dependencies: PosterImageDependencies = {},
): Promise<Buffer> {
  const config = normalizePosterImageConfig(configInput);
  if (!config.configured)
    throw new ApiError(
      503,
      'NOT_CONFIGURED',
      '图片服务尚未配置，请由平台管理员配置专用 API 密钥与模型。',
    );
  const input = parsePosterImageInput(body);
  const controller = new AbortController();
  const abort = () => controller.abort();
  dependencies.signal?.addEventListener('abort', abort, { once: true });
  if (dependencies.signal?.aborted) abort();
  const timer = setTimeout(abort, dependencies.timeoutMs ?? 240_000);
  try {
    const reference = await backgroundFile(input.backgroundImage);
    controller.signal.throwIfAborted();
    const parameters = {
      model: config.model,
      prompt: input.prompt,
      n: 1,
      size: POSTER_IMAGE_SIZE,
      quality: input.quality,
      output_format: 'png',
      safety_identifier: createHash('sha256').update(userId).digest('hex'),
    };
    const headers: Record<string, string> = { Authorization: `Bearer ${config.apiKey}` };
    let requestBody: string | FormData;
    if (reference) {
      requestBody = new FormData();
      for (const [key, value] of Object.entries(parameters)) requestBody.append(key, String(value));
      requestBody.append('image[]', reference);
    } else {
      headers['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(parameters);
    }
    const response = await (dependencies.transport ?? fetch)(
      `https://api.openai.com/v1/images/${reference ? 'edits' : 'generations'}`,
      {
        method: 'POST',
        headers,
        body: requestBody,
        signal: controller.signal,
        redirect: 'error',
      },
    );
    let result: { error?: { code?: string }; data?: Array<{ b64_json?: string }> };
    try {
      result = JSON.parse(await boundedText(response.body, controller.signal));
    } catch (error) {
      if (error instanceof ApiError || controller.signal.aborted) throw error;
      throw new ApiError(502, 'INVALID_RESPONSE', '图片服务返回了异常内容，请稍后重试。');
    }
    if (!response.ok) throw upstreamFailure(response.status, result?.error?.code);
    const encoded = result?.data?.[0]?.b64_json;
    if (typeof encoded !== 'string' || !encoded)
      throw new ApiError(502, 'NO_IMAGE', '本次未收到完整图片，请稍后重试。');
    try {
      const bytes = decodeBase64(encoded);
      if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
        throw new Error();
      const decoded = sharp(bytes, { limitInputPixels: 16_777_216, failOn: 'warning' });
      const meta = await decoded.metadata();
      if (meta.format !== 'png' || !meta.width || !meta.height || (meta.pages ?? 1) !== 1)
        throw new Error();
      await decoded.stats();
      controller.signal.throwIfAborted();
      return bytes;
    } catch (error) {
      if (controller.signal.aborted) throw error;
      throw new ApiError(502, 'INVALID_IMAGE', '图片内容异常，请稍后重试。');
    }
  } catch (error) {
    if (controller.signal.aborted)
      throw new ApiError(
        504,
        'GENERATION_TIMEOUT',
        '生成等待超时或连接已断开，可能仍产生 API 费用。请检查后再手动重试。',
      );
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, 'CONNECTION_FAILED', '无法连接 OpenAI 图片服务，请稍后手动重试。');
  } finally {
    clearTimeout(timer);
    dependencies.signal?.removeEventListener('abort', abort);
  }
}
