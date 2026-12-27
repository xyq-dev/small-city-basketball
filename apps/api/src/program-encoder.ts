import { spawn } from 'node:child_process';
import { isIP } from 'node:net';
import { isAbsolute } from 'node:path';
import { pinnedRtmp, resolvePublic } from './streaming-provider.js';
import type { RtmpTransport } from './streaming-provider.js';

/** Only called with the short-lived URL returned by the configured CSS adapter.
 * Pin DNS for the lifetime of this publish, preserving the original RTMP virtual host. */
export async function programTransport(signed: string): Promise<RtmpTransport> {
  const target = new URL(signed);
  if (
    target.hostname !== process.env.SCB_CSS_PUSH_HOST ||
    target.username ||
    target.password ||
    target.port ||
    target.hash ||
    target.protocol !== (process.env.SCB_CSS_PUSH_PROTOCOL ?? 'rtmp:') ||
    !/^\/[\w-]+\/scb-[a-f0-9-]{36}-\d+$/.test(target.pathname)
  )
    throw Error('PROGRAM_INVALID_INGRESS');
  if (target.protocol === 'rtmps:') return pinnedRtmp(target);
  if (target.protocol !== 'rtmp:') throw Error('PROGRAM_INVALID_INGRESS');
  const { address } = await resolvePublic(target.hostname);
  const ip = isIP(address) === 6 ? '[' + address + ']' : address;
  return {
    localUrl: 'rtmp://' + ip + target.pathname + target.search,
    tcUrl: 'rtmp://' + target.host + target.pathname.slice(0, target.pathname.lastIndexOf('/')),
    async close() {},
  };
}

/** One continuous WebM byte stream. Never concatenate independently encoded files.
 * Never inherit CSS secret environment variables or forward encoder diagnostics. */
export function encodeProgram(transport: RtmpTransport, onExit: () => void) {
  const binary = process.env.SCB_FFMPEG_PATH || '/usr/bin/ffmpeg';
  if (!isAbsolute(binary)) throw Error('PROGRAM_FFMPEG_PATH');
  const child = spawn(
    binary,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-max_alloc',
      '67108864',
      '-protocol_whitelist',
      'pipe',
      '-codec_whitelist',
      'vp8,vp9,opus',
      '-max_pixels',
      '8294400',
      '-threads',
      '2',
      '-analyzeduration',
      '300000',
      '-probesize',
      '256000',
      '-f',
      'webm',
      '-i',
      'pipe:0',
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-preset',
      'ultrafast',
      '-tune',
      'zerolatency',
      '-vf',
      'scale=w=min(1920\\,iw):h=min(1080\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2:flags=fast_bilinear',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '30',
      '-g',
      '60',
      '-b:v',
      '5000k',
      '-maxrate',
      '6000k',
      '-bufsize',
      '6000k',
      // Browser capture can skip audio buffers when camera windows compete for CPU.
      // Follow the media timeline and fill missing samples before encoding AAC.
      '-af',
      'aresample=48000:async=1000:min_hard_comp=0.05',
      '-c:a',
      'aac',
      '-ar',
      '48000',
      '-b:a',
      '128k',
      '-progress',
      'pipe:3',
      '-rtmp_tcurl',
      transport.tcUrl,
      '-f',
      'flv',
      transport.localUrl,
    ],
    { stdio: ['pipe', 'ignore', 'ignore', 'pipe'], shell: false, env: { LANG: 'C' } },
  );
  let stopped = false;
  let frames = 0;
  let lastProgress = Date.now();
  const stop = () => {
    if (stopped) return;
    stopped = true;
    child.stdin?.destroy();
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    void transport.close().catch(() => {});
    onExit();
  };
  child.once('error', stop);
  child.once('close', stop);
  child.stdin?.on('error', stop);
  child.stdio[3]?.on('data', (b: Buffer) => {
    for (const line of b.toString().split('\n')) {
      const match = /^frame=(\d+)$/.exec(line);
      if (match && Number(match[1]) > frames) {
        frames = Number(match[1]);
        lastProgress = Date.now();
      }
    }
  });
  return {
    stop,
    get publishing() {
      return !stopped && frames > 0;
    },
    get stalled() {
      return stopped || Date.now() - lastProgress > 12000;
    },
    async write(bytes: Buffer) {
      if (stopped || !child.stdin?.writable) throw Error('PROGRAM_CLOSED');
      await new Promise<void>((resolve, reject) =>
        child.stdin!.write(bytes, (err) => (err ? reject(err) : resolve())),
      );
    },
  };
}
