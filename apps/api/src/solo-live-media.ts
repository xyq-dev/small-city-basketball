import { randomUUID } from 'node:crypto';
import { constants as flags } from 'node:fs';
import { mkdir, open, unlink, lstat, statfs, readdir } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { ApiError, notFound } from './errors.js';
import { objectInput, invalid } from './validation.js';
import { makeHighlights } from './solo-video.js';

export type SoloKey = [string, string, string];
type Video = {
  id: string;
  size: number;
  received: number;
  status: 'UPLOADING' | 'PROCESSING' | 'FAILED' | 'READY';
  durationMs: number;
  clipCount: number;
  method: null | 'AI' | 'LOCAL';
  error: string | null;
};
type Change = { video: Video | null; audit?: string; after?: () => void };
const MiB = 1024 * 1024,
  chunkSize = 4 * MiB;
const conflict = () => new ApiError(409, 'SOLO_VIDEO_STATE', '录像状态已变化，请刷新重试');
const locator = 'org_id=$1 AND event_id=$2 AND match_key=$3';
async function folder() {
  const root = process.env.SCB_LIVE_MEDIA_ROOT;
  if (!root || !isAbsolute(root) || root === '/')
    throw new ApiError(503, 'SOLO_MEDIA_DISABLED', '未配置录像存储');
  const dir = join(root, 'solo-private');
  await mkdir(dir, { mode: 0o700, recursive: true });
  const stat = await lstat(dir);
  if (!stat.isDirectory() || stat.uid !== process.getuid?.() || stat.mode & 0o077)
    throw new ApiError(503, 'SOLO_MEDIA_STORAGE', '录像存储不可用');
  return dir;
}
const pathFor = (dir: string, id: string, out = false) => {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw notFound();
  return join(dir, id + (out ? '.mp4' : '.part'));
};
async function discard(dir: string, id: string) {
  await Promise.all([false, true].map((out) => unlink(pathFor(dir, id, out)).catch(() => {})));
}

export class SoloMedia {
  private workers = new Map<string, { signal: AbortController; done: Promise<void> }>();
  private timer?: NodeJS.Timeout;
  constructor(private readonly pool: Pool) {}
  start() {
    if (!process.env.SCB_LIVE_MEDIA_ROOT) return;
    this.timer = setInterval(() => void this.sweep().catch(() => {}), 300000);
    this.timer.unref();
  }
  async stop() {
    clearInterval(this.timer);
    for (const worker of this.workers.values()) worker.signal.abort();
    await Promise.all([...this.workers.values()].map((w) => w.done));
  }
  // File names are generated server side. Never serve this directory statically.
  async open(id: string) {
    const dir = await folder();
    const file = await open(pathFor(dir, id, true), flags.O_RDONLY | flags.O_NOFOLLOW).catch(() => {
      throw notFound();
    });
    return file.createReadStream();
  }
  async apply(c: PoolClient, key: SoloKey, source: Video | null, value: unknown): Promise<Change> {
    const { action } = objectInput(value, [
      'action',
      'size',
      'replaceId',
      'id',
      'offset',
      'base64',
    ]);
    if (action !== 'START' && action !== 'CANCEL' && action !== 'CHUNK' && action !== 'FINISH')
      invalid('录像操作无效');
    const b = objectInput(
      value,
      action === 'START'
        ? ['action', 'size', 'replaceId']
        : action === 'CHUNK'
          ? ['action', 'id', 'offset', 'base64']
          : ['action', 'id'],
    );
    const dir = await folder();
    const save = async (video: Video | null, after?: () => void) => {
      await c.query(
        'UPDATE solo_live_sessions SET video=$4,video_updated_at=now() WHERE ' + locator,
        [...key, video],
      );
      return {
        video,
        ...(action !== 'CHUNK' ? { audit: action } : {}),
        ...(after ? { after } : {}),
      };
    };
    if (action === 'START') {
      const size = b.size;
      if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1 || size > 4096 * MiB)
        invalid('请选择 4 GiB 以内的录像');
      if (
        source?.status === 'READY'
          ? source.id !== b.replaceId
          : b.replaceId !== undefined || (!!source && source.status !== 'FAILED')
      )
        throw conflict();
      // Serialize capacity reservations across events on the same database.
      await c.query('SELECT pg_advisory_xact_lock(780127)');
      const reserved = await c.query(
        `SELECT count(*) AS n, coalesce(sum((video->>'size')::bigint-(video->>'received')::bigint),0) AS pending FROM solo_live_sessions WHERE video->>'status' IN ('UPLOADING','PROCESSING')`,
      );
      const disk = await statfs(dir);
      if (
        Number(reserved.rows[0].n) >= 3 ||
        disk.bavail * disk.bsize < Number(reserved.rows[0].pending) + size + 1024 * MiB
      )
        throw new ApiError(409, 'SOLO_BUSY', '录像处理繁忙或空间不足，请稍后再试');
      return save(
        {
          id: randomUUID(),
          size,
          received: 0,
          status: 'UPLOADING',
          durationMs: 0,
          clipCount: 0,
          method: null,
          error: null,
        },
        source ? () => void discard(dir, source.id) : undefined,
      );
    }
    if (!source || b.id !== source.id) throw notFound();
    const id = source.id;
    if (action === 'CANCEL')
      return save(null, () => {
        this.workers.get(id)?.signal.abort();
        void discard(dir, id);
      });
    if (source.status !== 'UPLOADING') throw conflict();
    if (action === 'CHUNK') {
      if (source.received !== b.offset || source.received >= source.size) throw conflict();
      const n = Math.min(chunkSize, source.size - source.received);
      if (typeof b.base64 !== 'string' || b.base64.length !== 4 * Math.ceil(n / 3))
        invalid('分片长度不符');
      const buf = Buffer.from(b.base64, 'base64');
      if (buf.length !== n || buf.toString('base64') !== b.base64) invalid('分片格式无效');
      const f = await open(
        pathFor(dir, id),
        flags.O_WRONLY | flags.O_NOFOLLOW | (source.received === 0 ? flags.O_CREAT : 0),
        0o600,
      );
      try {
        // A rolled-back database transaction can be retried at the same byte offset.
        if ((await f.stat()).size < source.received) throw conflict();
        await f.truncate(source.received);
        let sent = 0;
        while (sent < n) {
          const { bytesWritten } = await f.write(buf, sent, n - sent, source.received + sent);
          if (!bytesWritten) throw conflict();
          sent += bytesWritten;
        }
      } finally {
        await f.close();
      }
      return save({ ...source, received: source.received + n });
    }
    if (source.received !== source.size) throw conflict();
    const processing: Video = { ...source, status: 'PROCESSING' };
    return save(processing, () => {
      const signal = new AbortController();
      const done = this.process(dir, key, processing, signal.signal)
        .catch(() => {})
        .finally(() => this.workers.delete(id));
      this.workers.set(id, { signal, done });
    });
  }
  private async process(dir: string, key: SoloKey, video: Video, signal: AbortSignal) {
    const input = pathFor(dir, video.id),
      output = pathFor(dir, video.id, true);
    let completed: Video;
    try {
      const r = await makeHighlights(input, output, signal);
      completed = {
        ...video,
        status: 'READY',
        durationMs: r.durationMs,
        clipCount: r.clips.length,
        method: r.method,
      };
    } catch {
      completed = {
        ...video,
        status: 'FAILED',
        error: '集锦生成失败，请检查录像格式、时长或重新导入',
      };
    } finally {
      await unlink(input).catch(() => {});
    }
    const saved = await this.pool.query(
      'UPDATE solo_live_sessions SET video=$4,video_updated_at=now() WHERE ' +
        locator +
        " AND video->>'id'=$5 AND video->>'status'='PROCESSING'",
      [...key, completed, video.id],
    );
    if (!saved.rowCount || completed.status === 'FAILED') await unlink(output).catch(() => {});
  }
  private async sweep() {
    const dir = await folder();
    await this.pool
      .query(`UPDATE solo_live_sessions SET video=jsonb_set(video,'{status}','"FAILED"')||jsonb_build_object('error','处理已超时，请重新导入'),video_updated_at=now()
    WHERE video->>'status'='PROCESSING' AND video_updated_at<now()-interval '1 hour'`);
    await this.pool
      .query(`UPDATE solo_live_sessions SET video=NULL,video_updated_at=now() WHERE video IS NOT NULL AND video_updated_at<now()-
   CASE WHEN video->>'status'='READY' THEN interval '7 days' ELSE interval '24 hours' END`);
    const files = await readdir(dir);
    const active = new Set(
      (
        await this.pool.query(
          "SELECT video->>'id' AS id FROM solo_live_sessions WHERE video IS NOT NULL AND video->>'status'<>'FAILED'",
        )
      ).rows.map((v) => v.id),
    );
    for (const file of files)
      if (/^[a-f0-9-]{36}\.(mp4|part)$/.test(file) && !active.has(file.slice(0, 36)))
        await unlink(join(dir, file)).catch(() => {});
  }
}
