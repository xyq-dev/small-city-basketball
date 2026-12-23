import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { open, realpath, unlink, type FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { validCosDestination } from './cos-storage.js';
import { fanObjectKeyAllowed, type FanObjectStore, MemoryFanStore } from './fan-media-store.js';

const inputLimit = 128 * 1024 * 1024;
const outputLimit = 16 * 1024 * 1024;
const maxSeconds = 120;
const maxFps = 61;
type Source = {
  org: string;
  id: string;
  userId: string;
  sessionId: string;
  store: FanObjectStore;
  key: string;
  sha256: string;
  byteLength: number;
};

const unavailable = () => Error('PREVIEW_UNAVAILABLE');

function validSource({ store, org, id, key, byteLength, sha256 }: Source) {
  return (
    Number.isSafeInteger(byteLength) &&
    byteLength >= 32 &&
    byteLength <= inputLimit &&
    /^[a-f0-9]{64}$/.test(sha256) &&
    fanObjectKeyAllowed(store.prefix, key) &&
    (key.startsWith(`${store.prefix}/${org}/${id}/`) ||
      (key.startsWith(`${store.prefix}/direct/${org}/`) &&
        key.split('/').at(-1)?.split('.')[0] === id))
  );
}

// Only the signed read for this exact object is allowed. Never pass a URL, token,
// request headers or environment credentials to a media subprocess.
async function* chunks({ store, key, byteLength }: Source) {
  if (store instanceof MemoryFanStore) {
    yield await store.read(key, byteLength);
    return;
  }
  const { bucket, region, prefix } = store;
  if (!validCosDestination(bucket, region, prefix)) throw unavailable();
  const signed = await store.signedGet(key, 60);
  if (
    !signed?.startsWith(`https://${bucket}.cos.${region}.myqcloud.com/${key}?`) ||
    signed.includes('#')
  )
    throw unavailable();
  const response = await fetch(signed, {
    headers: { 'Accept-Encoding': 'identity' },
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(45_000),
  });
  const length = response.headers.get('content-length');
  if (
    response.status !== 200 ||
    !response.body ||
    response.headers.has('content-range') ||
    (response.headers.get('content-encoding') ?? 'identity') !== 'identity' ||
    (length !== null && length !== String(byteLength))
  ) {
    void response.body?.cancel().catch(() => {});
    throw unavailable();
  }
  yield* response.body;
}

// Production /tmp is 16 MiB. Unlink before writing to the dedicated media
// volume. Only our inherited descriptors can reference the seekable files,
// including during faststart and when the source moov is at the end.
async function scratch(root: string) {
  const path = join(root, '.fan-preview-' + randomUUID());
  const file = await open(path, 'wx+', 0o600);
  try {
    await unlink(path);
    return file;
  } catch (error) {
    await file.close();
    throw error;
  }
}

const inputOptions = [
  '-v',
  'error',
  '-max_alloc',
  '67108864',
  '-max_pixels',
  '10000000',
  '-max_streams',
  '8',
  '-protocol_whitelist',
  'file',
  '-f',
  'mov',
  '-enable_drefs',
  '0',
  '-use_absolute_path',
  '0',
  '-threads',
  '2',
  '-i',
  '/proc/self/fd/3',
];

function run(input: FileHandle, args: string[], output?: FileHandle) {
  return new Promise<string>((done, fail) => {
    const child = spawn(output ? '/usr/bin/ffmpeg' : '/usr/bin/ffprobe', args, {
      env: {},
      stdio: ['ignore', 'pipe', 'ignore', input.fd, ...(output ? [output.fd] : [])],
      timeout: output ? 75_000 : 5_000,
      killSignal: 'SIGKILL',
    });
    let result = '';
    child.stdout!.on('data', (chunk: Buffer) => {
      if (result.length + chunk.length > 8192) child.kill('SIGKILL');
      else result += chunk.toString('utf8');
    });
    child.on('error', () => fail(unavailable()));
    child.on('close', (code) => (code === 0 ? done(result) : fail(unavailable())));
  });
}

async function inspect(file: FileHandle) {
  const info = JSON.parse(
    await run(file, [
      ...inputOptions,
      '-show_entries',
      'format=duration:stream=codec_type,avg_frame_rate,nb_frames',
      '-of',
      'json',
    ]),
  );
  const duration = Number(info.format?.duration);
  const streams: { codec_type: string; avg_frame_rate: string; nb_frames?: string }[] =
    info.streams;
  const video = streams.find((s) => s.codec_type === 'video');
  if (!video || !(duration > 0) || duration > maxSeconds) throw unavailable();
  const [n = 0, d = 0] = video.avg_frame_rate.split('/').map(Number);
  if (!(n / d > 0 && n / d <= maxFps)) throw unavailable();
  return {
    duration,
    frames: video.nb_frames,
    audio: streams.some((s) => s.codec_type === 'audio'),
  };
}

export async function renderPreview(source: Source) {
  const root = process.env.SCB_LIVE_MEDIA_ROOT || tmpdir();
  if (
    !validSource(source) ||
    !isAbsolute(root) ||
    resolve(root) === '/' ||
    (await realpath(root)) !== resolve(root)
  )
    throw unavailable();
  await using input = await scratch(root);
  const hash = createHash('sha256');
  let remaining = source.byteLength;
  for await (const chunk of chunks(source)) {
    remaining -= chunk.length;
    if (remaining < 0) throw unavailable();
    hash.update(chunk);
    await input.writeFile(chunk);
  }
  if (remaining || hash.digest('hex') !== source.sha256) throw unavailable();
  const original = await inspect(input);
  await using output = await scratch(root);
  await run(
    input,
    [
      '-nostdin',
      '-xerror',
      '-filter_threads',
      '1',
      ...inputOptions,
      '-map',
      '0:V:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-map_metadata:s',
      '-1',
      '-map_chapters',
      '-1',
      '-vf',
      "scale='min(720,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      // Preserve the original frame timestamps for shot marking and stepping.
      '-fps_mode:v',
      'passthrough',
      '-enc_time_base:v',
      '-1',
      '-frames:v',
      String(maxSeconds * maxFps),
      '-force_key_frames',
      'expr:gte(t,n_forced*0.5)',
      '-threads',
      '2',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '24',
      '-maxrate',
      '850k',
      '-bufsize',
      '850k',
      '-pix_fmt',
      'yuv420p',
      '-g',
      '30',
      '-c:a',
      'aac',
      '-ac',
      '2',
      '-b:a',
      '80k',
      '-movflags',
      '+faststart',
      '-t',
      String(original.duration),
      '-fs',
      String(outputLimit),
      '-f',
      'mp4',
      '-y',
      '/proc/self/fd/4',
    ],
    output,
  );
  const { size } = await output.stat();
  if (!size || size >= outputLimit) throw unavailable();
  const preview = await inspect(output);
  if (
    Math.abs(preview.duration - original.duration) > 0.001 ||
    (original.frames && original.frames !== preview.frames) ||
    preview.audio !== original.audio
  )
    throw unavailable();
  return await output.readFile();
}

// The singleton library service admits one job, without queuing or retaining
// other requests. Each poll re-enters the normal authorization transaction.
export class FanPreviewProxy {
  private active = false;
  private readonly cache = new Map<string, { body: Buffer | 204; timer: NodeJS.Timeout }>();

  constructor(private readonly render = renderPreview) {}

  get(source: Source): Buffer | 202 | 204 {
    const { org, id, store, key, byteLength, sha256, userId, sessionId } = source;
    if (!validSource(source)) return 204;

    const identity = JSON.stringify([
      org,
      id,
      userId,
      sessionId,
      store.bucket,
      store.region,
      key,
      byteLength,
      sha256,
    ]);
    const hit = this.cache.get(identity);
    if (hit) return hit.body;
    if (!this.active) {
      this.active = true;
      void this.render(source)
        .catch(() => 204 as const)
        .then((body) => {
          if (this.cache.size >= 4) {
            const [oldest, entry] = this.cache.entries().next().value!;
            clearTimeout(entry.timer);
            this.cache.delete(oldest);
          }
          const timer = setTimeout(
            () => this.cache.delete(identity),
            body === 204 ? 30_000 : 300_000,
          ).unref();
          this.cache.set(identity, { body, timer });
          this.active = false;
        });
    }
    return 202;
  }
}
