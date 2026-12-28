import { once } from 'node:events';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { type Socket, createServer } from 'node:net';
import { createServer as tlsServer } from 'node:tls';
import { it, expect, vi } from 'vitest';
import { createServer as httpsServer, type RequestOptions } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { pinnedRtmp, secureInput, TencentCssIngress } from './streaming-provider.js';
import { spawnPublisher } from './streaming-publisher.js';

const wire = vi.hoisted(() => ({
  port: 0,
  ca: Buffer.alloc(0) as Buffer,
  https: vi.fn(),
  tcp: vi.fn(),
  tls: vi.fn(),
}));
// Keep production URL validation, pinning and SNI. Substitute only the public network.
vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '8.8.8.8', family: 4 }] }));
vi.mock('node:https', async (original) => {
  const https = await original<typeof import('node:https')>();
  return {
    ...https,
    request: (options: RequestOptions, callback: (r: IncomingMessage) => void) => {
      const { hostname, port, servername, agent, rejectUnauthorized } = options;
      wire.https({ hostname, port, servername, agent, rejectUnauthorized });
      return https.request(
        { ...options, hostname: '127.0.0.1', port: wire.port, ca: wire.ca },
        callback,
      );
    },
  };
});
vi.mock('node:net', async (original) => {
  const net = await original<typeof import('node:net')>();
  return {
    ...net,
    connect: (options: object) => {
      wire.tcp(options);
      return net.connect({ ...options, host: '127.0.0.1', port: wire.port });
    },
  };
});
vi.mock('node:tls', async (original) => {
  const tls = await original<typeof import('node:tls')>();
  return {
    ...tls,
    connect: (options: object) => {
      wire.tls(options);
      return tls.connect({ ...options, host: '127.0.0.1', port: wire.port, ca: wire.ca });
    },
  };
});

async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('No listener');
  return addr.port;
}

const supported =
  process.platform === 'linux' &&
  ['openssl', 'ffmpeg', 'ffprobe'].every(
    (tool) =>
      spawnSync(tool, [tool === 'openssl' ? 'version' : '-version'], { stdio: 'ignore' }).status ===
      0,
  );

function testCredentials(folder: string) {
  const cert = join(folder, 'test.crt'),
    key = join(folder, 'test.key');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=relay.example.com',
      '-addext',
      'subjectAltName=DNS:relay.example.com,DNS:live.tencentcloudapi.com',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  );
  wire.ca = readFileSync(cert);
  return { cert: wire.ca, key: readFileSync(key) };
}

it.skipIf(!supported)(
  'pins HTTPS input and stop requests without a second DNS lookup and preserves the original TLS and HTTP names',
  async () => {
    const folder = mkdtempSync(join(tmpdir(), 'scb-input-'));
    const seen: string[] = [];
    const server = httpsServer(testCredentials(folder), (req, res) => {
      seen.push([req.headers.host, req.headers['x-tc-action'] ?? req.url].join(' '));
      req.resume();
      res.end(
        req.method === 'GET'
          ? 'sample'
          : JSON.stringify({ Response: { RequestId: 'sample', StreamState: 'forbid' } }),
      );
    });
    try {
      wire.port = await listen(server);
      const input = await secureInput(
        new URL('https://relay.example.com/live/test.flv?sig=sample'),
      );
      let body = '';
      for await (const chunk of input) body += chunk;
      expect(body).toBe('sample');
      const demo = 'synthetic-only-example';
      const adapter = new TencentCssIngress({
        pushHost: 'push.example.com',
        playbackHost: 'relay.example.com',
        appName: 'live',
        pushKey: demo,
        playbackKey: demo,
        secretId: demo,
        secretKey: demo,
        pushProtocol: 'rtmps:',
      });
      expect(await adapter.revoke('scb-11111111-1111-4111-8111-111111111111-1')).toBe(true);
      expect(seen).toEqual([
        'relay.example.com /live/test.flv?sig=sample',
        'live.tencentcloudapi.com ForbidLiveStream',
        'live.tencentcloudapi.com DescribeLiveStreamState',
      ]);
      expect(wire.https.mock.calls.map(([options]) => options)).toEqual(
        ['relay.example.com', 'live.tencentcloudapi.com', 'live.tencentcloudapi.com'].map(
          (servername) => ({
            hostname: '8.8.8.8',
            port: 443,
            servername,
            agent: false,
            rejectUnauthorized: true,
          }),
        ),
      );
    } finally {
      server.close();
      rmSync(folder, { recursive: true, force: true });
    }
  },
);

it.skipIf(!supported).each(['rtmp', 'rtmps', 'invalid-certificate'])(
  'isolated %s publish, signed playpath, no fallback or secret in argv',
  async (mode) => {
    wire.tcp.mockClear();
    wire.tls.mockClear();
    const tls = mode !== 'rtmp',
      bad = mode === 'invalid-certificate';
    const folder = mkdtempSync(join(tmpdir(), 'scb-rtmp-'));
    const packets: Buffer[] = [];
    const sockets = new Set<Socket>();
    const net = await vi.importActual<typeof import('node:net')>('node:net');
    const reservation = createServer();
    const port = await listen(reservation);
    await new Promise<void>((resolve) => reservation.close(() => resolve()));
    const receiver = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-listen',
        '1',
        '-analyzeduration',
        '150000',
        '-probesize',
        '12000',
        '-i',
        'rtmp://127.0.0.1:' + port + '/live/test',
        '-t',
        '0.4',
        '-map',
        '0:v',
        '-map',
        '0:a',
        '-c',
        'copy',
        '-f',
        'matroska',
        'pipe:1',
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const output: Buffer[] = [];
    receiver.stdout.on('data', (b: Buffer) => output.push(b));
    function forward(socket: Socket) {
      const other = net.connect(port, '127.0.0.1');
      sockets.add(socket);
      sockets.add(other);
      socket.on('data', (b: Buffer) => packets.push(b));
      socket.on('error', () => other.destroy());
      other.on('error', () => socket.destroy());
      socket.pipe(other).pipe(socket);
    }
    let server: ReturnType<typeof createServer> | undefined;
    let transport: Awaited<ReturnType<typeof pinnedRtmp>> | undefined;
    let sender: ReturnType<typeof spawnPublisher> | undefined;
    try {
      if (tls) {
        server = tlsServer(testCredentials(folder), forward);
      } else server = createServer(forward);
      wire.port = await listen(server);
      const host = bad ? 'wrong.example.com' : 'relay.example.com';
      const playpath = 'test?txSecret=synthetic-signature&txTime=1234ABCD';
      const base = (tls ? 'rtmps' : 'rtmp') + '://' + host + '/live';
      transport = await pinnedRtmp(new URL(base + '/' + playpath));
      await new Promise((resolve) => setTimeout(resolve, 350));
      sender = spawnPublisher(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc=size=160x120:rate=15',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:sample_rate=48000',
          '-t',
          '2',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-threads',
          '1',
          '-c:a',
          'aac',
        ],
        transport,
      );
      expect(sender.spawnargs.join(' ')).not.toContain('txSecret');
      await vi.waitFor(() => expect(sender?.exitCode).not.toBeNull(), { timeout: 9000 });
      if (tls) {
        expect(wire.tls).toHaveBeenCalledWith(
          expect.objectContaining({
            host: '8.8.8.8',
            servername: host,
            port: 443,
            rejectUnauthorized: true,
          }),
        );
        expect(wire.tcp).not.toHaveBeenCalled();
      } else {
        expect(wire.tcp).toHaveBeenCalledWith(
          expect.objectContaining({ host: '8.8.8.8', port: 1935 }),
        );
        expect(wire.tls).not.toHaveBeenCalled();
      }
      if (bad) {
        expect(sender.exitCode).not.toBe(0);
        expect(packets).toHaveLength(0);
        return;
      }
      await vi.waitFor(() => expect(receiver.exitCode).toBe(0), { timeout: 5000 });
      const bytes = Buffer.concat(packets);
      // FFmpeg's connect command follows the 3073-byte C0+C1+C2 handshake.
      // Read its AMF payload without type-3 continuation headers (128-byte chunks).
      const command = bytes.subarray(3073);
      const length = command.readUIntBE(4, 3);
      const connectBody = [];
      for (let pos = 0; pos < length; pos += 128) {
        const offset = 12 + pos + Math.floor(pos / 128);
        connectBody.push(command.subarray(offset, offset + Math.min(128, length - pos)));
      }
      expect(Buffer.concat(connectBody).includes(base)).toBe(true);
      expect(bytes.includes(playpath)).toBe(true);
      const probe = execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', 'pipe:0'],
        { input: Buffer.concat(output) },
      ).toString();
      expect(probe).toContain('h264');
      expect(probe).toContain('aac');
    } finally {
      sender?.kill('SIGKILL');
      receiver.kill('SIGKILL');
      await transport?.close();
      for (const socket of sockets) socket.destroy();
      server?.close();
      rmSync(folder, { recursive: true, force: true });
    }
  },
);
