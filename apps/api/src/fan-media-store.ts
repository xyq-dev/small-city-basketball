import { MovieTime } from './fan-media-created.js';
import { randomUUID, createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import COS from 'cos-nodejs-sdk-v5';
import type { Pool, PoolClient } from 'pg';
import { ApiError } from './errors.js';
import { FAN_MEDIA_EXTENSIONS, type FanContentType } from './fan-media-domain.js';
import { readRequiredSecret } from './env.js';
import { validCosDestination } from './cos-storage.js';
import type { TencentCosOptions } from './cos-storage.js';
import { decryptStorageCredentials } from './storage-settings/crypto.js';
import type { EncryptedCredentials, RevisionIdentity } from './storage-settings/crypto.js';

const unavailable = () =>
  new ApiError(503, 'MEDIA_STORAGE_UNAVAILABLE', '素材云存储暂不可用，请稍后重试');

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// Unsuffixed keys belong to previous uploads, including unfinished multipart sessions.
const FILE = `${UUID}(?:\\.(?:${Object.values(FAN_MEDIA_EXTENSIONS).join('|')}))?`;
const EVENT_KEY = new RegExp(`^${UUID}/${UUID}/${FILE}$`);
const DIRECT_KEY = new RegExp(
  `^direct/${UUID}/(?:19|20)\\d{2}/(?:0[1-9]|1[0-2])/(?:0[1-9]|[12]\\d|3[01])/${FILE}$`,
);

export function fanObjectKeyAllowed(prefix: string, key: string) {
  const rest = key.startsWith(`${prefix}/`) ? key.slice(prefix.length + 1) : '';
  return EVENT_KEY.test(rest) || DIRECT_KEY.test(rest);
}

function shanghaiDate(when = new Date()) {
  const shifted = new Date(when.getTime() + 8 * 3600000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${shifted.getUTCFullYear()}/${pad(shifted.getUTCMonth() + 1)}/${pad(shifted.getUTCDate())}`;
}

export function fanObjectKey(
  prefix: string,
  orgId: string,
  assetId: string,
  placement: 'event' | 'direct',
  contentType: FanContentType,
) {
  const base =
    placement === 'direct'
      ? `${prefix}/direct/${orgId}/${shanghaiDate()}/${assetId}`
      : `${prefix}/${orgId}/${assetId}/${randomUUID()}`;
  return `${base}.${FAN_MEDIA_EXTENSIONS[contentType]}`;
}

export interface FanObjectStore {
  readonly bucket: string;
  readonly region: string;
  readonly prefix: string;
  initiate(key: string, contentType: FanContentType): Promise<string>;
  putPart(key: string, uploadId: string, partNumber: number, body: Buffer): Promise<string>;
  complete(
    key: string,
    uploadId: string,
    parts: { partNumber: number; etag: string }[],
  ): Promise<void>;
  abort(key: string, uploadId: string): Promise<void>;
  hash(
    key: string,
    maxBytes: number,
  ): Promise<{ sha256: string; bytes: number; mediaCreatedAt?: Date }>;
  read(key: string, maxBytes: number): Promise<Buffer>;
  delete(key: string): Promise<void>;
  signedGet(key: string, seconds: number): Promise<string | null>;
}

export class MemoryFanStore implements FanObjectStore {
  readonly bucket = 'memory';
  readonly region = 'memory';
  readonly prefix = 'fan-memory';
  private readonly objects = new Map<string, Map<number, Buffer>>();
  private readonly sealed = new Map<string, Buffer>();
  async initiate(key: string, _contentType: string) {
    this.objects.set(key, new Map());
    return `mem-${key}`;
  }
  async putPart(key: string, _uploadId: string, partNumber: number, body: Buffer) {
    const parts = this.objects.get(key);
    if (!parts) throw unavailable();
    parts.set(partNumber, Buffer.from(body));
    return `"mem-${partNumber}"`;
  }
  async complete(key: string, _uploadId: string, parts: { partNumber: number; etag: string }[]) {
    const stored = this.objects.get(key);
    if (!stored && this.sealed.has(key)) return;
    if (!stored) throw unavailable();
    const ordered = parts
      .slice()
      .sort((a, b) => a.partNumber - b.partNumber)
      .map((part) => {
        const body = stored.get(part.partNumber);
        if (!body) throw unavailable();
        return body;
      });
    this.sealed.set(key, Buffer.concat(ordered));
    this.objects.delete(key);
  }
  async abort(key: string) {
    this.objects.delete(key);
    this.sealed.delete(key);
  }
  async hash(key: string, maxBytes: number) {
    const body = await this.read(key, maxBytes);
    const movie = new MovieTime(maxBytes);
    movie.push(body);
    return {
      sha256: createHash('sha256').update(body).digest('hex'),
      bytes: body.length,
      mediaCreatedAt: movie.value,
    };
  }
  async read(key: string, maxBytes: number) {
    const body = this.sealed.get(key);
    if (!body || body.length > maxBytes) throw unavailable();
    return body;
  }
  async delete(key: string) {
    this.objects.delete(key);
    this.sealed.delete(key);
  }
  async signedGet() {
    return null;
  }
}

export const unavailableFanStore: FanObjectStore = {
  bucket: '',
  region: '',
  prefix: '',
  signedGet() {
    return Promise.reject(unavailable());
  },
  initiate() {
    return Promise.reject(unavailable());
  },
  putPart() {
    return Promise.reject(unavailable());
  },
  complete() {
    return Promise.reject(unavailable());
  },
  abort() {
    return Promise.reject(unavailable());
  },
  hash() {
    return Promise.reject(unavailable());
  },
  read() {
    return Promise.reject(unavailable());
  },
  delete() {
    return Promise.reject(unavailable());
  },
};

type FanCos = {
  multipartInit(params: Record<string, unknown>): Promise<{ UploadId?: string }>;
  multipartUpload(params: Record<string, unknown>): Promise<{ ETag?: string }>;
  multipartComplete(params: Record<string, unknown>): Promise<unknown>;
  multipartAbort(params: Record<string, unknown>): Promise<unknown>;
  deleteObject(params: Record<string, unknown>): Promise<{ BucketNotFound?: boolean }>;
  getObject(params: Record<string, unknown>, callback: (error: unknown) => void): void;
  getObjectUrl(params: Record<string, unknown>): string;
  getBucketVersioning(
    params: Record<string, unknown>,
  ): Promise<{ VersioningConfiguration?: { Status?: string } }>;
};

export class TencentFanObjectStore implements FanObjectStore {
  readonly bucket: string;
  readonly region: string;
  readonly prefix: string;
  private readonly client: FanCos;
  constructor(options: TencentCosOptions) {
    if (!validCosDestination(options.bucket, options.region, options.prefix)) throw unavailable();
    this.bucket = options.bucket;
    this.region = options.region;
    this.prefix = options.prefix;
    this.client = new COS({
      SecretId: options.secretId,
      SecretKey: options.secretKey,
      ...(options.sessionToken ? { SecurityToken: options.sessionToken } : {}),
      Domain: '{Bucket}.cos.{Region}.myqcloud.com',
      Protocol: 'https:',
      StrictSsl: true,
      ForceSignHost: true,
      FollowRedirect: false,
      AutoSwitchHost: false,
      Timeout: 120000,
      ChunkRetryTimes: 2,
      KeepAlive: true,
    }) as unknown as FanCos;
  }
  private params(key: string) {
    if (!fanObjectKeyAllowed(this.prefix, key)) throw unavailable();
    return { Bucket: this.bucket, Region: this.region, Key: key };
  }
  async signedGet(key: string, seconds: number) {
    if (!Number.isInteger(seconds) || seconds < 30 || seconds > 900) throw unavailable();
    const url = this.client.getObjectUrl({
      ...this.params(key),
      Sign: true,
      Expires: seconds,
    });
    if (typeof url !== 'string' || !url.startsWith('https://')) throw unavailable();
    return url;
  }
  private async unversioned() {
    const result = await this.client.getBucketVersioning({
      Bucket: this.bucket,
      Region: this.region,
    });
    const configuration = result.VersioningConfiguration;
    if (
      !configuration ||
      typeof configuration !== 'object' ||
      Array.isArray(configuration) ||
      configuration.Status !== undefined
    )
      throw unavailable();
  }
  async initiate(key: string, contentType: FanContentType) {
    await this.unversioned();
    const result = await this.client.multipartInit({
      ...this.params(key),
      ContentType: contentType,
      ContentDisposition: 'inline',
      ACL: 'private',
      CacheControl: 'private, no-store',
      ServerSideEncryption: 'AES256',
    });
    if (!result.UploadId) throw unavailable();
    return result.UploadId;
  }
  async putPart(key: string, uploadId: string, partNumber: number, body: Buffer) {
    const result = await this.client.multipartUpload({
      ...this.params(key),
      UploadId: uploadId,
      PartNumber: partNumber,
      Body: body,
      ContentLength: body.length,
    });
    if (!result.ETag) throw unavailable();
    return result.ETag;
  }
  async complete(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]) {
    await this.unversioned();
    await this.client.multipartComplete({
      ...this.params(key),
      UploadId: uploadId,
      Parts: parts
        .slice()
        .sort((a, b) => a.partNumber - b.partNumber)
        .map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
    });
  }
  async abort(key: string, uploadId: string) {
    try {
      await this.client.multipartAbort({ ...this.params(key), UploadId: uploadId });
    } catch {
      throw unavailable();
    }
  }
  private async stream(key: string, maxBytes: number) {
    const chunks: Buffer[] = [];
    let length = 0;
    const output = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        if (!Buffer.isBuffer(chunk) || length + chunk.length > maxBytes) {
          callback(unavailable());
          return;
        }
        length += chunk.length;
        chunks.push(Buffer.from(chunk));
        callback();
      },
    });
    await new Promise<void>((resolve, reject) => {
      output.on('error', reject);
      this.client.getObject({ ...this.params(key), Output: output }, (error) =>
        error ? reject(error) : resolve(),
      );
    });
    return Buffer.concat(chunks, length);
  }
  async hash(key: string, maxBytes: number) {
    try {
      const hash = createHash('sha256');
      const movie = new MovieTime(maxBytes);
      let length = 0;
      const output = new Writable({
        write(chunk: Buffer, _encoding, callback) {
          if (!Buffer.isBuffer(chunk) || length + chunk.length > maxBytes) {
            callback(unavailable());
            return;
          }
          length += chunk.length;
          hash.update(chunk);
          movie.push(chunk);
          callback();
        },
      });
      await new Promise<void>((resolve, reject) => {
        output.on('error', reject);
        this.client.getObject({ ...this.params(key), Output: output }, (error) =>
          error ? reject(error) : resolve(),
        );
      });
      return { sha256: hash.digest('hex'), bytes: length, mediaCreatedAt: movie.value };
    } catch {
      throw unavailable();
    }
  }
  async read(key: string, maxBytes: number) {
    try {
      const body = await this.stream(key, maxBytes);
      if (!body.length) throw unavailable();
      return body;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw unavailable();
    }
  }
  async delete(key: string) {
    try {
      await this.unversioned();
      const result = await this.client.deleteObject(this.params(key));
      if (result.BucketNotFound) throw unavailable();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (
        error &&
        typeof error === 'object' &&
        'statusCode' in error &&
        error.statusCode === 404 &&
        'code' in error &&
        error.code === 'NoSuchKey'
      )
        return;
      throw unavailable();
    }
  }
}

type StorageRow = RevisionIdentity &
  EncryptedCredentials & { active_revision_id: string | null; id: string };
export function createFanStoreResolver(pool: Pool) {
  return async (client: PoolClient): Promise<FanObjectStore> => {
    void pool;
    const restored = await client.query(
      "SELECT EXISTS(SELECT 1 FROM audit_logs WHERE action='RESTORE_QUARANTINE' AND resource_type='restore') AS blocked",
    );
    if (restored.rows[0]?.blocked !== false) return unavailableFanStore;
    const result = await client.query<StorageRow>(
      'SELECT r.*,s.active_revision_id FROM storage_config_state s LEFT JOIN storage_config_revisions r ON r.id=s.active_revision_id WHERE s.singleton=true',
    );
    const row = result.rows[0];
    if (!row || (row.active_revision_id !== null && row.id !== row.active_revision_id))
      return unavailableFanStore;
    if (row.active_revision_id === null) return fanStoreFromEnv();
    if (row.mode !== 'COS' || !row.bucket || !row.region || !row.prefix) return unavailableFanStore;
    try {
      return new TencentFanObjectStore({
        bucket: row.bucket,
        region: row.region,
        prefix: `${row.prefix}/fan`,
        ...decryptStorageCredentials(row),
      });
    } catch {
      return unavailableFanStore;
    }
  };
}
export function fanStoreFromEnv(): FanObjectStore {
  if ((process.env.SCB_MEDIA_STORAGE ?? 'DATABASE') !== 'COS') return unavailableFanStore;
  try {
    const hasToken =
      process.env.SCB_COS_SESSION_TOKEN !== undefined ||
      process.env.SCB_COS_SESSION_TOKEN_FILE !== undefined;
    return new TencentFanObjectStore({
      bucket: process.env.SCB_COS_BUCKET ?? '',
      region: process.env.SCB_COS_REGION ?? '',
      prefix: 'scb-fan-media/v1',
      secretId: readRequiredSecret('SCB_COS_SECRET_ID'),
      secretKey: readRequiredSecret('SCB_COS_SECRET_KEY'),
      ...(hasToken ? { sessionToken: readRequiredSecret('SCB_COS_SESSION_TOKEN') } : {}),
    });
  } catch {
    return unavailableFanStore;
  }
}
