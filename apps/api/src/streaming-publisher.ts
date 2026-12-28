import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, openSync, unlinkSync, writeSync } from 'node:fs';
import type { RtmpTransport } from './streaming-provider.js';

/**
 * FFmpeg reads the playpath (including the query signature) as a single preset
 * option on inherited fd 4. Unlink the empty tmpfs inode BEFORE writing to it.
 * Never place a publish key in argv, stderr, a named file or the environment.
 */
export function spawnPublisher(binary: string, args: string[], transport: RtmpTransport) {
  const local = new URL(transport.localUrl);
  const slash = local.pathname.lastIndexOf('/');
  const playpath = local.pathname.slice(slash + 1) + local.search;
  if (
    !playpath ||
    /[\0\r\n]/.test(playpath) ||
    Buffer.byteLength(playpath) > 4000 ||
    local.protocol !== 'rtmp:' ||
    local.hostname !== '127.0.0.1' ||
    local.username ||
    local.password ||
    local.hash ||
    /[?#\s]/.test(transport.tcUrl)
  )
    throw Error('STREAM_PUBLISH_FAILED');
  const path = '/dev/shm/scb-' + randomUUID();
  const fd = openSync(path, 'wx+', 0o600);
  try {
    unlinkSync(path);
    const preset = Buffer.from('rtmp_playpath=' + playpath + '\n');
    try {
      if (writeSync(fd, preset, 0, preset.length, 0) !== preset.length)
        throw Error('STREAM_PUBLISH_FAILED');
    } finally {
      preset.fill(0);
    }
    return spawn(
      binary,
      [
        ...args,
        '-rtmp_tcurl',
        transport.tcUrl,
        '-rtmp_app',
        local.pathname.slice(1, slash),
        '-fpre',
        '/proc/self/fd/4',
        '-f',
        'flv',
        'rtmp://' + local.host + '/live/stream',
      ],
      { shell: false, stdio: ['pipe', 'ignore', 'ignore', 'pipe', fd], env: { LANG: 'C' } },
    );
  } finally {
    closeSync(fd);
  }
}
