import 'reflect-metadata';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from './errors.js';
import type { StreamingService } from './streaming-service.js';
import * as encoder from './program-encoder.js';
import { ProgramController } from './program-controller.js';

const org = randomUUID(),
  match = randomUUID(),
  sessionId = randomUUID();
const startBody = { clientRequestId: randomUUID(), sessionId, expectedVersion: 2 };
function fixture() {
  const authorizeProgram = vi.fn(async (cookie: string | undefined) => {
    if (cookie !== 'synthetic-cookie') throw Error('denied');
    return Date.now() + 30_000;
  });
  const command = vi.fn(async () => ({
    session: { id: sessionId, leaseOwned: true, version: 3 },
    source: {
      leaseToken: 'private-token',
      sourceEpoch: 2,
      pushUrl: 'rtmp://synthetic.example/app/private',
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
    },
  }));
  return {
    controller: new ProgramController({ authorizeProgram, command } as unknown as StreamingService),
    authorizeProgram,
    command,
  };
}
function request(grant = '', bytes = Buffer.from('1a45dfa3', 'hex'), cookie = 'synthetic-cookie') {
  return Object.assign(Readable.from([bytes]), {
    headers: {
      cookie,
      'content-length': bytes.length.toString(),
      'content-type': 'application/octet-stream',
    },
    header: () => grant,
    requestId: randomUUID(),
  }) as unknown as ApiRequest;
}

afterEach(() => vi.restoreAllMocks());
describe('Director program relay', () => {
  it('accepts only session identity, scopes each ordered chunk and never returns CSS or lease secrets', async () => {
    const { controller, command, authorizeProgram } = fixture();
    try {
      await expect(
        controller.start(request(), org, match, {
          ...startBody,
          pushUrl: 'rtmp://synthetic.example/unsafe',
        }),
      ).rejects.toThrow();
      expect(command).not.toHaveBeenCalled();
      const result = await controller.start(request(), org, match, startBody);
      expect(command).toHaveBeenCalledWith(
        'synthetic-cookie',
        org,
        match,
        { ...startBody, type: 'START', deviceId: startBody.clientRequestId },
        true,
      );
      const { grant } = result.data;
      expect(JSON.stringify(result)).not.toContain('private');
      await expect(controller.upload(request(grant), randomUUID(), match, '0')).rejects.toThrow();
      await expect(controller.upload(request(grant), org, randomUUID(), '0')).rejects.toThrow();
      await expect(controller.upload(request(grant), org, match, '1')).rejects.toThrow();
      await expect(
        controller.upload(request(grant, Buffer.alloc(2 * 1024 * 1024 + 1)), org, match, '0'),
      ).rejects.toThrow();
      expect(authorizeProgram).not.toHaveBeenCalled();
      await expect(
        controller.upload(request(grant, undefined, 'wrong-browser'), org, match, '0'),
      ).rejects.toThrow('denied');
      await expect(controller.upload(request(grant), org, match, '0')).rejects.toThrow();
      expect(authorizeProgram).toHaveBeenCalledOnce();
    } finally {
      controller.onModuleDestroy();
    }
  });
  it('denies arbitrary transport and malformed media before spawning an encoder', async () => {
    await expect(encoder.programTransport('rtmp://127.0.0.1/arbitrary')).rejects.toThrow();
    const { controller } = fixture();
    const spy = vi.spyOn(encoder, 'programTransport');
    try {
      const { data } = await controller.start(request(), org, match, startBody);
      await expect(
        controller.upload(request(data.grant, Buffer.from('not WebM')), org, match, '0'),
      ).rejects.toThrow();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      controller.onModuleDestroy();
    }
  });
  it('checks every split WebM prefix before opening the encoder', async () => {
    const { controller, authorizeProgram } = fixture();
    const open = vi.spyOn(encoder, 'programTransport');
    try {
      const { data } = await controller.start(request(), org, match, startBody);
      for (const [i, b] of [0x1a, 0x45, 0xdf].entries()) {
        const ack = await controller.upload(
          request(data.grant, Buffer.from([b])),
          org,
          match,
          String(i),
        );
        expect(ack.data).toEqual({ next: i + 1, publishing: false });
      }
      expect(authorizeProgram).toHaveBeenCalledTimes(3);
      await expect(
        controller.upload(request(data.grant, Buffer.from([0])), org, match, '3'),
      ).rejects.toMatchObject({ code: 'PROGRAM_INVALID_WEBM' });
      expect(open).not.toHaveBeenCalled();
    } finally {
      controller.onModuleDestroy();
    }
  });
  it('releases target jobs once after encoder progress and fences an idle grant', async () => {
    vi.useFakeTimers();
    const { controller, authorizeProgram } = fixture();
    const handle = {
      stop: vi.fn(),
      write: vi.fn(async () => {}),
      publishing: false,
      stalled: false,
    };
    vi.spyOn(encoder, 'programTransport').mockResolvedValue({
      tcUrl: '',
      localUrl: '',
      close: async () => {},
    });
    vi.spyOn(encoder, 'encodeProgram').mockReturnValue(handle);
    try {
      const { data } = await controller.start(request(), org, match, startBody);
      await controller.upload(request(data.grant), org, match, '0');
      handle.publishing = true;
      await controller.upload(request(data.grant), org, match, '1');
      await controller.upload(request(data.grant), org, match, '2');
      expect(authorizeProgram).toHaveBeenNthCalledWith(
        1,
        'synthetic-cookie',
        org,
        match,
        expect.objectContaining({ sessionId }),
        false,
      );
      expect(authorizeProgram).toHaveBeenNthCalledWith(
        2,
        'synthetic-cookie',
        org,
        match,
        expect.objectContaining({ sessionId }),
        true,
      );
      expect(authorizeProgram).toHaveBeenNthCalledWith(
        3,
        'synthetic-cookie',
        org,
        match,
        expect.objectContaining({ sessionId }),
        false,
      );
      vi.advanceTimersByTime(11000);
      expect(handle.stop).toHaveBeenCalledOnce();
      await expect(controller.upload(request(data.grant), org, match, '3')).rejects.toThrow();
    } finally {
      controller.onModuleDestroy();
      vi.useRealTimers();
    }
  });
  it('sends ordered WebM chunks through a real FFmpeg encoder to a loopback RTMP receiver as H.264/AAC', async () => {
    const bytes = execFileSync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=320x180:r=30',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=48000',
      '-t',
      '2',
      '-c:v',
      'libvpx',
      '-deadline',
      'realtime',
      '-threads',
      '1',
      // Leave a gap in the WebM audio timestamps, as seen under capture load.
      '-af',
      "aselect='not(between(t,0.15,0.24))'",
      '-c:a',
      'libopus',
      '-f',
      'webm',
      'pipe:1',
    ]);
    const portServer = createServer();
    portServer.listen(0, '127.0.0.1');
    await once(portServer, 'listening');
    const addr = portServer.address();
    if (!addr || typeof addr === 'string') throw Error('No loopback listener');
    await new Promise<void>((resolve) => portServer.close(() => resolve()));
    const tcUrl = 'rtmp://127.0.0.1:' + addr.port + '/live',
      localUrl = tcUrl + '/test';
    const listener = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-listen',
        '1',
        '-analyzeduration',
        '200000',
        '-probesize',
        '36000',
        '-i',
        localUrl,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0',
        '-c',
        'copy',
        '-t',
        '0.5',
        '-f',
        'matroska',
        'pipe:1',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const output: Buffer[] = [];
    listener.stdout.on('data', (b: Buffer) => output.push(b));
    const done = once(listener, 'close');
    const { controller } = fixture();
    try {
      await new Promise((resolve) => setTimeout(resolve, 350));
      vi.spyOn(encoder, 'programTransport').mockResolvedValue({
        tcUrl,
        localUrl,
        close: async () => {},
      });
      const { data } = await controller.start(request(), org, match, startBody);
      const first = await controller.upload(
        request(data.grant, bytes.subarray(0, 1)),
        org,
        match,
        '0',
      );
      expect(first.data).toEqual({ next: 1, publishing: false });
      let n = 1;
      for (let pos = 1; pos < bytes.length; pos += 16384) {
        const result = await controller.upload(
          request(data.grant, bytes.subarray(pos, pos + 16384)),
          org,
          match,
          String(n),
        );
        expect(result.data.next).toBe(++n);
      }
      expect(n).toBeGreaterThan(1);
      expect((await done)[0]).toBe(0);
      const formats = execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-count_packets',
          '-show_entries',
          'stream=codec_name',
          '-of',
          'csv=p=0',
          'pipe:0',
        ],
        { input: Buffer.concat(output) },
      ).toString();
      expect(formats).toContain('h264');
      expect(formats).toContain('aac');
      const audioPts = execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'a:0',
          '-show_entries',
          'packet=pts_time',
          '-of',
          'csv=p=0',
          'pipe:0',
        ],
        { input: Buffer.concat(output) },
      )
        .toString()
        .trim()
        .split(/\r?\n/)
        .map(Number);
      expect(audioPts.length).toBeGreaterThan(15);
      for (let i = 1; i < audioPts.length; i++) {
        const delta = audioPts[i]! - audioPts[i - 1]!;
        expect(delta).toBeGreaterThan(0);
        expect(delta).toBeLessThan(0.03);
      }
    } finally {
      listener.kill('SIGKILL');
      controller.onModuleDestroy();
    }
  }, 15000);
});
