import { spawn } from 'node:child_process';
import { link, lstat, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { organizerAI } from './organizer-ai.js';

type Clip = { startMs: number; endMs: number };
type Analysis = { motion: number[]; sound: number[] };
type Probe = { durationMs: number; audio: boolean };
type Result = { durationMs: number; clips: Clip[]; method: 'AI' | 'LOCAL' };

const maxSeconds = 4 * 3600;
const maxInputBytes = 20 * 1024 ** 3;
const maxOutputBytes = 48 * 1024 ** 2;
const maxPixels = 4096 * 2160;
const frameBytes = 48 * 28;
const sampleRate = 4000;
const ffOptions = ['-v', 'error', '-max_alloc', '134217728'];
const encode = [...ffOptions, '-nostdin', '-n', '-xerror', '-filter_threads', '1'];

// Never auto-detect playlists/concat, follow container data references or invoke a shell.
// These paths come from the server's private job directory, never the uploaded filename.
function source(path: string) {
  return [
    '-protocol_whitelist',
    'file',
    '-f',
    'mov',
    '-enable_drefs',
    '0',
    '-use_absolute_path',
    '0',
    '-max_streams',
    '16',
    '-max_pixels',
    String(maxPixels),
    '-threads',
    '1',
    '-i',
    path,
  ];
}

type Sink = (buffer: Buffer) => void;
async function run(
  binary: 'ffmpeg' | 'ffprobe',
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal,
  sinks: Sink[] = [],
) {
  signal?.throwIfAborted();
  await new Promise<void>((ok, fail) => {
    const child = spawn(binary, args, {
      shell: false,
      windowsHide: true,
      env: { PATH: process.env.PATH, LANG: 'C' },
      stdio: ['ignore', sinks[0] ? 'pipe' : 'ignore', 'ignore', sinks[1] ? 'pipe' : 'ignore'],
    });
    let error: Error | undefined;
    const stop = (reason: string) => {
      error ??= new Error(reason);
      child.kill('SIGKILL');
    };
    const abort = () => stop('SOLO_VIDEO_ABORTED');
    const timer = setTimeout(() => stop('SOLO_VIDEO_TIMEOUT'), timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', () => {
      error ??= new Error('SOLO_VIDEO_TOOL_FAILED');
    });
    sinks.forEach((consume, index) => {
      const pipe = child.stdio[index ? 3 : 1] as Readable;
      pipe.on('error', () => stop('SOLO_VIDEO_PIPE_FAILED'));
      pipe.on('data', (chunk: Buffer) => {
        if (error) return;
        try {
          consume(chunk);
        } catch {
          stop('SOLO_VIDEO_LIMIT');
        }
      });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (error || code !== 0) fail(error ?? new Error('SOLO_VIDEO_INVALID'));
      else ok();
    });
  });
}

type Stream = {
  codec_type: string;
  codec_name: string;
  duration: string;
  width: number;
  height: number;
  disposition?: { attached_pic?: number };
};

async function inspect(path: string, signal?: AbortSignal): Promise<Probe> {
  let json = '';
  await run(
    'ffprobe',
    [
      ...ffOptions,
      ...source(path),
      '-show_entries',
      'stream=codec_type,codec_name,width,height,duration:stream_disposition=attached_pic',
      '-of',
      'json',
    ],
    20000,
    signal,
    [
      (chunk) => {
        if (json.length + chunk.length > 65536) throw new Error();
        json += chunk.toString('ascii');
      },
    ],
  );
  const streams = (JSON.parse(json) as { streams: Stream[] }).streams;
  const v = streams.find((s) => s.codec_type === 'video');
  const durationMs = Math.round(Number(v?.duration) * 1000);
  if (
    !v ||
    v.disposition?.attached_pic ||
    !['h264', 'hevc', 'mpeg4'].includes(v.codec_name) ||
    !(
      v.width >= 2 &&
      v.height >= 2 &&
      Math.max(v.width, v.height) <= 4096 &&
      v.width * v.height <= maxPixels
    ) ||
    !Number.isInteger(durationMs) ||
    durationMs < 1000 ||
    durationMs > maxSeconds * 1000
  )
    throw new Error('SOLO_VIDEO_UNSUPPORTED');
  return { durationMs, audio: streams.some((s) => s.codec_type === 'audio') };
}

// Consume fixed-size frames as the process runs. Never buffer the recording.
function frames(size: number, onFrame: Sink): Sink {
  const frame = Buffer.alloc(size);
  let filled = 0,
    count = 0;
  return (bytes) => {
    let cursor = 0;
    while (cursor < bytes.length) {
      const n = bytes.copy(frame, filled, cursor, cursor + size - filled);
      filled += n;
      cursor += n;
      if (filled === size) {
        if (++count > maxSeconds * 2 + 2) throw new Error();
        onFrame(frame);
        filled = 0;
      }
    }
  };
}

async function analyze(path: string, { durationMs, audio }: Probe, signal?: AbortSignal) {
  const motion: number[] = [],
    sound: number[] = [];
  const previous = Buffer.alloc(frameBytes);
  const sinks = [
    frames(frameBytes, (frame) => {
      let delta = 0;
      for (let i = 0; i < frameBytes; i++) delta += Math.abs(frame[i]! - previous[i]!);
      motion.push(motion.length ? delta / frameBytes : 0);
      frame.copy(previous);
    }),
  ];
  const length = String(durationMs / 1000);
  // Long iPhone recordings: sample independently decodable frames throughout the game.
  const args = [
    ...encode,
    ...(durationMs > 180000 ? ['-skip_frame:v', 'nokey'] : []),
    ...source(path),
    '-map',
    '0:v:0',
    '-vf',
    'fps=2,scale=48:28:flags=fast_bilinear,format=gray',
    '-threads',
    '1',
    '-t',
    length,
    '-f',
    'rawvideo',
    'pipe:1',
  ];
  if (audio) {
    args.push(
      '-map',
      '0:a:0',
      '-ar',
      String(sampleRate),
      '-ac',
      '1',
      '-t',
      length,
      '-f',
      's16le',
      'pipe:3',
    );
    // 16-bit mono, half a second per bin.
    sinks.push(
      frames(sampleRate, (frame) => {
        let power = 0;
        for (let i = 0; i < frame.length; i += 2) power += frame.readInt16LE(i) ** 2;
        sound.push(Math.sqrt(power / (frame.length / 2)));
      }),
    );
  }
  await run('ffmpeg', args, Math.max(30000, Math.min(1200000, durationMs)), signal, sinks);
  if (!motion.length) throw new Error('SOLO_VIDEO_EMPTY');
  return { motion, sound };
}

function normalize(samples: number[]) {
  const ordered = samples.slice().sort((a, b) => a - b);
  const peak = Math.max(
    ordered[Math.floor(ordered.length * 0.99)] ?? 0,
    (ordered.at(-1) ?? 0) * 0.35,
    1,
  );
  return samples.map((v) => Math.min(100, Math.round((100 * v) / peak)));
}

// Distinct time windows keep a single period of sustained noise from filling the reel.
// These are candidate moments for human review. They are not assertions about points scored.
export async function selectHighlights(durationMs: number, features: Analysis) {
  const count = Math.min(6, 1 + Math.floor(durationMs / 24000));
  const length = Math.min(8000, durationMs);
  const sound = normalize(features.sound),
    motion = normalize(features.motion);
  const peaks = Array.from({ length: Math.ceil(durationMs / 500) }, (_, i) => {
    const loud = sound[i] ?? 0,
      movement = motion[i] ?? 0;
    const baseline = sound.slice(Math.max(0, i - 10), i);
    const rise = Math.max(
      0,
      loud - Math.round(baseline.reduce((a, b) => a + b, 0) / (baseline.length || 1)),
    );
    return { at: i * 500, loud, movement, rise, rank: loud * 4 + movement * 3 + rise * 3 };
  });
  type Candidate = { part: number; peak: (typeof peaks)[number]; clip: Clip };
  const options: Candidate[] = [];
  const fallback: Candidate[] = [];
  for (let part = 0; part < count; part++) {
    const lo = Math.floor((durationMs * part) / count),
      hi = Math.floor((durationMs * (part + 1)) / count);
    const center = (lo + hi) / 2;
    const window = peaks
      .filter((p) => p.at >= lo && p.at < hi)
      .sort((a, b) => b.rank - a.rank || Math.abs(a.at - center) - Math.abs(b.at - center));
    let n = 0;
    for (const peak of window) {
      const startMs = Math.max(lo, Math.min(hi - length, peak.at - 5000));
      const clip = { startMs, endMs: startMs + length };
      if (options.some((o) => o.clip.startMs < clip.endMs && o.clip.endMs > startMs)) continue;
      const candidate = { part, peak, clip };
      options.push(candidate);
      if (n === 0) fallback.push(candidate);
      if (++n === 3) break;
    }
  }
  if (options.length > count) {
    // Only bounded, anonymous numbers leave this process. No media, names, paths or GPS.
    const choice = await organizerAI(
      '从篮球录像候选片段中按场内声量 loud、声量突增 rise、画面运动 movement 挑选看点。每个 part 选且只选一个 id，返回 JSON 数组字段 ids。',
      {
        candidates: options.map(({ part, peak: { loud, movement, rise } }, id) => ({
          part,
          id,
          loud,
          movement,
          rise,
        })),
      },
      5000,
    );
    const ids = choice?.ids;
    if (
      Array.isArray(ids) &&
      ids.length === count &&
      ids.every((i) => Number.isInteger(i) && options[i])
    ) {
      const selected = ids.map((i) => options[i]!);
      if (new Set(selected.map((o) => o.part)).size === count)
        return {
          method: 'AI' as const,
          clips: selected.sort((a, b) => a.part - b.part).map((o) => o.clip),
        };
    }
  }
  return { method: 'LOCAL' as const, clips: fallback.map((o) => o.clip) };
}

async function render(
  path: string,
  clips: Clip[],
  audio: boolean,
  dir: string,
  signal?: AbortSignal,
) {
  const parts: string[] = [];
  // Decode one short, seekable segment at a time even for a 4K input. Keep orientation,
  // normalize output dimensions and remove source metadata before joining the segments.
  for (const [i, clip] of clips.entries()) {
    // Encode AAC after joining so per-clip encoder delay cannot introduce overlapping timestamps.
    const name = i + '.mov';
    await run(
      'ffmpeg',
      [
        ...encode,
        '-ss',
        String(clip.startMs / 1000),
        ...source(path),
        '-t',
        String((clip.endMs - clip.startMs) / 1000),
        '-map_metadata',
        '-1',
        '-map_chapters',
        '-1',
        '-map',
        '0:v:0',
        '-vf',
        "scale=w='min(1280,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30",
        '-c:v',
        'libx264',
        '-threads',
        '1',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-crf',
        '23',
        '-maxrate',
        '4M',
        '-bufsize',
        '8M',
        ...(audio
          ? [
              '-map',
              '0:a:0',
              '-af',
              'aresample=48000:async=1:first_pts=0,apad',
              '-ac',
              '2',
              '-c:a',
              'pcm_s16le',
            ]
          : []),
        '-fs',
        '8388608',
        join(dir, name),
      ],
      90000,
      signal,
    );
    parts.push("file '" + name + "'");
  }
  const output = join(dir, 'reel.mp4');
  const list = join(dir, 'segments.txt');
  // No user-supplied path or data enters this list of our own numbered .mov files.
  await writeFile(list, parts.join('\n') + '\n', { flag: 'wx' });
  await run(
    'ffmpeg',
    [
      ...encode,
      '-protocol_whitelist',
      'file',
      '-f',
      'concat',
      '-safe',
      '1',
      '-i',
      list,
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-c:v',
      'copy',
      ...(audio ? ['-c:a', 'aac', '-b:a', '128k'] : []),
      '-movflags',
      '+faststart',
      '-fs',
      String(maxOutputBytes),
      output,
    ],
    30000,
    signal,
  );
  const info = await inspect(output, signal);
  const planned = clips.reduce((total, c) => total + c.endMs - c.startMs, 0);
  if (
    Math.abs(info.durationMs - planned) > 500 ||
    info.audio !== audio ||
    (await lstat(output)).size > maxOutputBytes
  )
    throw new Error('SOLO_VIDEO_INCOMPLETE');
  return { output, durationMs: info.durationMs };
}

export async function makeHighlights(
  input: string,
  output: string,
  signal?: AbortSignal,
): Promise<Result> {
  signal?.throwIfAborted();
  if (
    !isAbsolute(input) ||
    !isAbsolute(output) ||
    input === output ||
    (await realpath(input)) !== resolve(input) ||
    (await realpath(dirname(output))) !== resolve(dirname(output))
  )
    throw new Error('SOLO_VIDEO_PATH');
  const existing = await lstat(output).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'ENOENT') throw e;
    return null;
  });
  if (existing) throw new Error('SOLO_VIDEO_OUTPUT_EXISTS');
  const file = await lstat(input);
  if (!file.isFile() || file.size <= 0 || file.size > maxInputBytes)
    throw new Error('SOLO_VIDEO_INPUT');
  const info = await inspect(input, signal);
  const features = await analyze(input, info, signal);
  signal?.throwIfAborted();
  const { clips, method } = await selectHighlights(info.durationMs, features);
  signal?.throwIfAborted();
  const dir = await mkdtemp(join(dirname(output), '.solo-'));
  try {
    const reel = await render(input, clips, info.audio, dir, signal);
    signal?.throwIfAborted();
    await link(reel.output, output);
    return { durationMs: reel.durationMs, clips, method };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
