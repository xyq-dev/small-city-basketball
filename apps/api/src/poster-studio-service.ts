import type { Pool, PoolClient } from 'pg';
import { ApplicationService } from './service.js';
import type { ApiOptions } from './service.js';
import { ApiError, forbidden } from './errors.js';
import {
  generatePosterImage,
  normalizePosterImageConfig,
  parsePosterImageInput,
  POSTER_IMAGE_SIZE,
  readPosterImageConfig,
} from './poster-studio-image-service.js';
import type { PosterImageConfig } from './poster-studio-image-service.js';

export interface PosterStudioOptions {
  config?: () => PosterImageConfig;
  transport?: typeof fetch;
  timeoutMs?: number;
}
// Dedicated session-level advisory lock, shared by all API instances using the database.
// There is no transaction or user row lock while awaiting the paid external API.
export const POSTER_STUDIO_LOCK = [1396916820, 1] as const;

export class PosterStudioService extends ApplicationService {
  private activeUser?: string;
  constructor(
    pool: Pool,
    options: ApiOptions,
    private readonly settings: PosterStudioOptions = {},
  ) {
    super(pool, options);
  }

  private async platformActor(cookie?: string) {
    return this.transaction(async (client) => {
      const actor = await this.lockActor(client, cookie);
      const operator = await client.query(
        "SELECT user_id FROM platform_operators WHERE user_id=$1 AND status='ACTIVE' FOR SHARE",
        [actor.user.id],
      );
      if (!operator.rowCount) throw forbidden();
      const quarantine = await client.query(
        "SELECT EXISTS(SELECT 1 FROM audit_logs WHERE action='RESTORE_QUARANTINE' AND resource_type='restore') AS quarantined",
      );
      return { id: actor.user.id, quarantined: quarantine.rows[0]?.quarantined !== false };
    });
  }

  async status(cookie?: string) {
    const actor = await this.platformActor(cookie);
    if (actor.quarantined) return { configured: false, size: POSTER_IMAGE_SIZE };
    const config = normalizePosterImageConfig((this.settings.config ?? readPosterImageConfig)());
    return { configured: config.configured, size: POSTER_IMAGE_SIZE };
  }

  async generate(cookie: string | undefined, body: unknown, signal?: AbortSignal) {
    const { id: userId, quarantined } = await this.platformActor(cookie);
    if (quarantined)
      throw new ApiError(503, 'POSTER_QUARANTINED', '恢复隔离期间禁止 AI 图片生成。');
    const input = parsePosterImageInput(body);
    const config = (this.settings.config ?? readPosterImageConfig)();
    if (!normalizePosterImageConfig(config).configured)
      throw new ApiError(
        503,
        'NOT_CONFIGURED',
        '图片服务尚未配置，请由平台管理员配置专用 API 密钥与模型。',
      );
    if (this.activeUser)
      throw new ApiError(
        this.activeUser === userId ? 409 : 429,
        this.activeUser === userId ? 'ALREADY_GENERATING' : 'GENERATION_BUSY',
        '已有海报正在生成，请等待当前请求完成。',
      );
    this.activeUser = userId;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    let client: PoolClient | undefined;
    let locked = false;
    let broken = false;
    const connectionFailed = () => {
      broken = true;
      abort();
    };
    try {
      client = await this.pool.connect();
      client.on('error', connectionFailed);
      locked =
        (
          await client.query('SELECT pg_try_advisory_lock($1::int, $2::int) AS locked', [
            ...POSTER_STUDIO_LOCK,
          ])
        ).rows[0]?.locked === true;
      if (!locked)
        throw new ApiError(429, 'GENERATION_BUSY', '已有海报正在生成，请等待当前请求完成。');
      // Fresh permission check after contention: revocation affects the next request.
      if ((await this.platformActor(cookie)).quarantined)
        throw new ApiError(503, 'POSTER_QUARANTINED', '恢复隔离期间禁止 AI 图片生成。');
      return await generatePosterImage(config, input, userId, {
        ...this.settings,
        signal: controller.signal,
      });
    } finally {
      if (client) {
        if (locked && !broken) {
          try {
            await client.query('SELECT pg_advisory_unlock($1::int, $2::int)', [
              ...POSTER_STUDIO_LOCK,
            ]);
          } catch {
            broken = true;
          }
        }
        client.removeListener('error', connectionFailed);
        client.release(broken);
      }
      signal?.removeEventListener('abort', abort);
      this.activeUser = undefined;
    }
  }
}
