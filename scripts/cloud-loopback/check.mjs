// Isolated test only. The browser and control logic run unmodified.
// Replace both TRTC transports locally. No Tencent credentials or external destination.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { existsSync, createReadStream, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import jsQR from 'jsqr';

import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { CloudDirector } from '../../apps/api/src/cloud-director.ts';
import { parseDesk, parseHandset } from '../../apps/api/src/cloud-validation.ts';
import { advancingVideo } from '../../apps/api/src/cloud-runtime.ts';

const root = resolve('apps/admin'),
  qq = mkdtempSync(resolve(tmpdir(), 'scb-cloud-')),
  video = qq + '/rx.flv';
const match = {
  id: crypto.randomUUID(),
  eventId: crypto.randomUUID(),
  eventName: '第三届渔网杯',
  homeTeamName: '黄坡村',
  awayTeamName: '石鼓村',
  courtName: '文化体育中心',
  status: 'LIVE',
  startsAt: new Date().toISOString(),
};
let doc,
  deskCommands = 0,
  program,
  encoder,
  receiver,
  framesIn = 0,
  tick,
  errors = [],
  browser,
  page,
  px;
const tracks = new Map();
const store = {
  run: (fn) =>
    fn(
      structuredClone(doc),
      {
        match,
        now: Date.now(),
        allowed: true,
        score: '黄坡村  28 : 26  石鼓村  第2节  06:42',
        adId: 'demo',
        ad: '测试赞助',
      },
      async (next) => {
        doc = structuredClone(next);
      },
    ),
};
const spawnFF = (...args) => {
  let p = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', ...args], {
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  p.stdin.on('error', (e) => errors.push(e.message));
  return p;
};
const url = 'rtmp://127.0.0.1:19630/live/check';
const cfg = {
  org: 'id',
  match: match.id,
  binding: 'QA',
  until: Date.now() + 300000,
  target: 'loopback.test/live',
  maxSeconds: 180,
  push: async () => url,
  receiving: async () => existsSync(video) && (await advancingVideo(createReadStream(video))),
  revoke: async () => !encoder,
  port: {
    ticket: (strRoomId, userId) => ({
      strRoomId,
      userId,
      userSig: 'isolated',
      privateMapKey: 'test',
      sdkAppId: 1,
      expiresAt: new Date(Date.now() + 50000).toISOString(),
    }),
    kick: async () => {},
    start: async (mix, dst) => {
      assert.equal(dst, url);
      program = mix.video;
      receiver = spawnFF(
        '-listen',
        '1',
        '-i',
        url,
        '-c',
        'copy',
        '-flush_packets',
        '1',
        '-y',
        video,
      );
      await sleep(400);
      assert.equal(receiver.exitCode, null, 'RTMP listener failed');
      encoder = spawnFF(
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-framerate',
        '10',
        '-probesize',
        '32',
        '-analyzeduration',
        '0',
        '-i',
        'pipe:0',
        '-re',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=480:sample_rate=48000',
        '-shortest',
        '-threads',
        '2',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-tune',
        'zerolatency',
        '-g',
        '10',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '64k',
        '-f',
        'flv',
        url,
      );
      tick = setInterval(() => {
        let frame = tracks.get(program);
        if (frame && encoder?.stdin.writable && !encoder.stdin.writableNeedDrain)
          encoder.stdin.write(frame);
      }, 100);
      return 'local-1';
    },
    update: async (task, seq, mix) => {
      assert.equal(task, 'local-1');
      program = mix.video;
      console.log('CUT', seq, program.slice(0, 4));
    },
    stop: async () => {
      clearInterval(tick);
      encoder.stdin.end();
      if (encoder.exitCode === null) await once(encoder, 'exit');
      encoder = null;
    },
  },
};
const service = new CloudDirector(store, cfg);
service.onModuleInit();
const server = await createServer({
  configFile: false,
  root,
  cacheDir: qq + '/vitecache',
  optimizeDeps: {
    entries: [],
    include: ['lucide-react', 'react-router-dom', 'qrcode', 'react-dom/client'],
  },
  resolve: { alias: { 'trtc-sdk-v5': resolve('scripts/cloud-loopback/sdk.mjs') } },
  plugins: [
    react(),
    {
      name: 'qa',
      enforce: 'pre',
      resolveId(id) {
        if (id === '/qa10.tsx') return root + '/__cloud-loopback.tsx';
      },
      load(id) {
        if (id === root + '/__cloud-loopback.tsx')
          return `import './src/styles.css';import './src/mobile/legacy.css';
import React from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import CloudDirector from './src/director/CloudDirector'
import CloudPhone from './src/director/CloudPhone'
import {createApiClient} from './src/api/client'
createRoot(document.getElementById('root')!).render(<MemoryRouter>{location.pathname==='/camera/cloud'?<CloudPhone/>:<CloudDirector client={createApiClient()} orgId="id" matchId="match"/>}</MemoryRouter>)
`;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const u = req.url;
          if (
            req.headers.host !== '127.0.0.1:5192' ||
            (req.headers.origin && req.headers.origin !== 'http://127.0.0.1:5192')
          ) {
            res.statusCode = 403;
            res.end();
            return;
          }
          if (u === '/' || u === '/camera/cloud') {
            res.setHeader('Content-Type', 'text/html');
            res.end(
              await server.transformIndexHtml(
                u,
                '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}</style><div id="root"></div><script type="module" src="/qa10.tsx"></script>',
              ),
            );
            return;
          }
          if (!u.startsWith('/v1/') && !u.startsWith('/qaMedia/')) return next();
          try {
            const chunks = [];
            let size = 0;
            for await (let chunk of req) {
              size += chunk.length;
              if (size > 512000) throw Error('Body too large');
              chunks.push(chunk);
            }
            const b = Buffer.concat(chunks);
            if (u.startsWith('/qaMedia/')) {
              const sender = u.split('/').pop();
              if (!doc?.peers.some((p) => p.userId === sender)) return res.end();
              tracks.set(sender, b);
              framesIn++;
              res.end();
              return;
            }
            const action = JSON.parse(b.toString());
            const phone = u.endsWith('/camera');
            if (!phone) deskCommands++;
            const data = phone
              ? await service.camera(parseHandset(action))
              : await service.desk('id', match, 'owner', parseDesk(action));
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ data, meta: { requestId: 'ok' } }));
          } catch (e) {
            console.error('Local request failed', e.message);
            res.statusCode = 400;
            res.end('{}');
          }
        });
      },
    },
  ],
  server: {
    cors: false,
    host: '127.0.0.1',
    port: 5192,
    strictPort: true,
    fs: { allow: [root, resolve('scripts/cloud-loopback'), resolve('node_modules')] },
  },
});
try {
  await server.listen();
  const base = 'http://127.0.0.1:5192';
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
    ],
  });
  const ctx = await browser.newContext({ viewport: { width: 1586, height: 992 } });
  const open = async (path, phone = false) => {
    let p = await ctx.newPage();
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message.slice(0, 200));
    });
    if (phone) await p.setViewportSize({ width: 390, height: 844 });
    p.setDefaultTimeout(12500);
    await p.goto(base + path);
    return p;
  };
  const btn = (p, name) => p.getByRole('button', { name, exact: true }).click();
  page = await open('/');
  await btn(page, '开启监看');
  await btn(page, '确认开启监看');
  for (let slot = 1; slot <= 4; slot++) {
    const el = page.locator('.cc-rack button[aria-label^="0' + slot + ' "]');
    await el.click();
    const qr = page.locator('dialog img');
    await qr.waitFor();
    const pixels = await qr.evaluate(async (image) => {
      await image.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 288;
      const context = c.getContext('2d');
      context.drawImage(image, 0, 0);
      return Array.from(context.getImageData(0, 0, 288, 288).data);
    });
    const invite = jsQR(new Uint8ClampedArray(pixels), 288, 288)?.data;
    assert(invite?.startsWith(base + '/camera/cloud#'));
    if (slot === 4) await page.screenshot({ path: qq + '/join.png' });
    px = await open(invite.slice(base.length), true);
    await btn(px, '允许相机并试拍');
    await px.getByText('发送接入申请').waitFor();
    await px.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    if (slot === 4) await px.screenshot({ path: qq + '/phone.png' });
    await btn(px, '发送接入申请');
    await page.locator('dialog output').waitFor();
    const code = await page.locator('dialog output').textContent();
    assert(
      (await px.locator('body').innerText()).replaceAll(' ', '').includes(code.replaceAll(' ', '')),
    );
    await btn(page, '批准接入');
    await el.locator('video').waitFor({ timeout: 18000 });
    console.log('phone', slot, 'QR decoded, code matched, published');
  }
  await page.keyboard.press('2');
  await sleep(600);
  await page.screenshot({ path: qq + '/desk.png' });
  await btn(page, '开始推流');
  await btn(page, '确认开始推流');
  await expect.poll(() => !!encoder, { timeout: 5000 }).toBeTruthy();
  await sleep(3200);
  await page.keyboard.press('4');
  await sleep(300);
  await page.locator('.cc-cut .orange').click();
  await expect.poll(() => doc.program).toBe(4);
  await expect.poll(() => doc.state, { timeout: 22000 }).toBe('RECEIVING');
  await page.screenshot({ path: qq + '/active.png' });
  await page.close();
  assert(page.isClosed());
  const before = { size: statSync(video).size, framesIn, deskCommands };
  console.log('closed', before);
  await sleep(32500);
  const after = { size: statSync(video).size, framesIn, deskCommands, state: doc.state };
  console.log('after 32.5 s', after);
  assert.equal(before.deskCommands, deskCommands);
  assert(after.size > before.size + 30000 && after.framesIn - before.framesIn > 200);
  assert.equal(after.state, 'RECEIVING');
  page = await open('/');
  await page.getByText('测试端已收流', { exact: true }).first().waitFor();
  await btn(page, '停止推流');
  await btn(page, '确认停止推流');
  await expect.poll(() => doc.state, { timeout: 12000 }).toBe('STOPPED');
  await expect.poll(() => receiver.exitCode, { timeout: 8000 }).not.toBeNull();
  assert(doc.quietMs >= 16000, 'expected independent successful video probes');
  // The loopback listener can report EOF as EIO when the publisher disconnects.
  // Decode the full file and verify the actual selected camera on both sides of the cut.
  const marker = (second) =>
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-ss',
      String(second),
      '-i',
      video,
      '-vf',
      'crop=6:6:20:26,scale=1:1,format=rgb24',
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-',
    ]);
  const first = marker(1);
  const last = marker(30);
  assert(
    first.length === 3 && first[0] < 30 && first[1] > 80 && first[2] < 155,
    '01 camera marker missing',
  );
  assert(last.length === 3 && last[2] > 160 && last[1] < 110, '04 camera marker missing');
  const output = execFileSync('ffprobe', [
    '-loglevel',
    'error',
    '-show_entries',
    'stream=codec_name,width,height:format=duration',
    '-of',
    'json',
    video,
  ]);
  const probe = JSON.parse(output);
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert(probe.streams.some((s) => s.codec_name === 'aac'));
  assert(Number(probe.format.duration) > 32);
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', video, '-f', 'null', '-']);
  console.log('PASS', probe, doc.state, doc.quietMs, 'ms probe span. Local artifacts:', qq);
  assert.equal(errors.length, 0);
} catch (e) {
  for (const [i, p] of [page, px].entries()) {
    if (p && !p.isClosed()) {
      await p.screenshot({ path: qq + '/failed' + i + '.png' });
    }
  }
  throw e;
} finally {
  clearInterval(tick);
  encoder?.kill('SIGKILL');
  receiver?.kill('SIGKILL');
  await service.onModuleDestroy();
  await browser?.close();
  await server.close();
}
