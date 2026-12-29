// Local-only acceptance check. Production WebRTC, signaling, canvas and popup.
// Synthetic camera patterns and score/sponsor fixtures. No platform accounts.
import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import jsQR from 'jsqr';
import { DirectorSessions, directorCommand } from '../apps/api/src/director-sessions.ts';
const qq = mkdtempSync(resolve(tmpdir(), 'scb-lan-')),
  root = resolve('apps/admin'),
  base = 'http://127.0.0.1:5196';
const ceremony = process.argv.includes('--ceremony');
const match = {
  id: 'match',
  eventId: crypto.randomUUID(),
  eventName: '第三届渔网杯',
  homeTeamName: '黄坡村',
  awayTeamName: '石鼓村',
  courtName: '文化体育中心',
  status: 'LIVE',
  startsAt: new Date().toISOString(),
};

const event = {
  id: match.eventId,
  name: match.eventName,
  status: 'DRAFT',
  version: 1,
  venueName: match.courtName,
  permissions: { canManageEvent: true },
};
let visible = false;
const rooms = new DirectorSessions(),
  errors = [],
  total = (score) => ({ score, fouls: 0, timeouts: 0 });
let home = 36,
  browser,
  desk;
function overlay(serverTime) {
  return {
    event: { id: match.eventId, name: match.eventName, version: 1 },
    matchId: match.id,
    previewError: null,
    currentGrant: null,
    history: [],
    historyLimit: 20,
    historyTruncated: false,
    capabilities: { canIssue: false, canRotate: false, canRevoke: false },
    serverTime,
    preview: {
      eventName: match.eventName,
      home: { teamName: match.homeTeamName },
      away: { teamName: match.awayTeamName },
      status: 'LIVE',
      matchVersion: home,
      score: { home, away: 34 },
      totals: { home: total(home), away: total(34) },
      periods: [],
      rules: {
        regulationPeriods: 4,
        periodDurationSeconds: 600,
        allowedScoreValues: [1, 2, 3],
        tiePolicy: 'OVERTIME',
        overtimeDurationSeconds: 300,
        version: 1,
      },
      clock: {
        period: 2,
        remainingMs: 258000,
        running: false,
        anchorServerTime: serverTime,
        clockVersion: 1,
      },
      collected: { teamScore: true, teamFouls: true, teamTimeouts: true, playerStatistics: false },
      resultStatus: 'UNCONFIRMED',
      serverTime,
    },
  };
}
function api(path, method, bytes) {
  const now = new Date().toISOString();
  if (path === '/v1/director/camera' && method === 'POST') return rooms.camera(JSON.parse(bytes));
  if (ceremony) {
    const prefix = '/v1/orgs/id/events/' + event.id + '/';
    if (path === prefix + 'ceremony-director' && method === 'POST')
      return rooms.command(
        'ceremony',
        'owner',
        { ...match, id: event.id, homeTeamName: '开幕式', awayTeamName: '现场' },
        directorCommand(JSON.parse(bytes)),
      );
    if (path === prefix + 'channel-profile' && method === 'GET')
      return {
        eventId: event.id,
        version: 1,
        enabled: true,
        name: '合成号',
        finderUserName: 'sphTest0001',
        matches: [],
        templates: [],
      };
    if (path === prefix + 'ceremony' && (method === 'GET' || method === 'POST')) {
      if (method === 'POST') {
        const cmd = JSON.parse(bytes);
        assert.equal(cmd.expectedVersion, 1);
        if (cmd.enabled && !cmd.openingOnly) throw Error('CEREMONY_DRAFT_CONFIRM');
        if (cmd.enabled) assert.equal(cmd.expectedEventVersion, event.version);
        visible = cmd.enabled;
      }
      return {
        enabled: visible,
        expiresAt: visible ? new Date(Date.now() + 3600000).toISOString() : null,
      };
    }
    throw Error('Unexpected ceremony API ' + method + ' ' + path);
  }
  const prefix = '/v1/orgs/id/matches/match/';
  if (path === prefix + 'director' && method === 'POST')
    return rooms.command('room', 'owner', match, directorCommand(JSON.parse(bytes)));
  if (path === prefix + 'streaming' && method === 'GET')
    return {
      match,
      sessions: [],
      channels: [],
      capabilities: { canManage: false, canExecute: true, providerReady: false },
    };
  if (path === prefix + 'overlay' && method === 'GET') return overlay(now);
  if (path === prefix + 'director-ads' && method === 'GET')
    return {
      serverTime: now,
      items: [
        {
          publicationId: 'test',
          title: '为家乡加油',
          brand: '赛事测试',
          mediaSha256: null,
          endsAt: new Date(Date.now() + 600000).toISOString(),
        },
      ],
    };
  throw Error('Unexpected API ' + method + ' ' + path);
}
const server = await createServer({
  configFile: false,
  root,
  cacheDir: qq + '/vitecache',
  optimizeDeps: {
    entries: [],
    include: ['lucide-react', 'react-router-dom', 'qrcode', 'react-dom/client'],
  },

  plugins: [
    react(),
    {
      name: 'qa',
      enforce: 'pre',
      resolveId(id) {
        if (id === '/qa11.tsx') return root + '/__lan-loopback.tsx';
      },
      load(id) {
        if (id === root + '/__lan-loopback.tsx')
          return `import './src/styles.css';import './src/mobile/legacy.css';
import React from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter,Route,Routes} from 'react-router-dom'
import DirectorPage from './src/director/DirectorPage'
import CeremonyDirector from './src/director/CeremonyDirector'
import CameraPhone from './src/director/camera-phone'
import {createApiClient} from './src/api/client'
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={[${JSON.stringify(ceremony ? '/ceremony/' + event.id : '/desk/match')}]}>{location.pathname==='/camera/join'?<CameraPhone/>:<Routes><Route path="/ceremony/:eventId" element={<CeremonyDirector client={createApiClient()} orgId="id" repository={{get:async()=> (${JSON.stringify(event)})}}/>}/><Route path="/desk/:matchId" element={<DirectorPage client={createApiClient()} orgId="id"/>}/></Routes>}</MemoryRouter>)
`;
      },
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const u = req.url;
          if (
            req.headers.host !== '127.0.0.1:5196' ||
            (req.headers.origin && req.headers.origin !== 'http://127.0.0.1:5196')
          ) {
            res.statusCode = 403;
            res.end();
            return;
          }
          if (u === '/' || u === '/camera/join') {
            res.setHeader('Content-Type', 'text/html');
            res.end(
              await server.transformIndexHtml(
                u,
                '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}</style><div id="root"></div><script type="module" src="/qa11.tsx"></script>',
              ),
            );
            return;
          }
          if (!u.startsWith('/v1/')) return next();
          try {
            const chunks = [];
            let size = 0;
            for await (let chunk of req) {
              size += chunk.length;
              if (size > 512000) throw Error('Body too large');
              chunks.push(chunk);
            }
            const b = Buffer.concat(chunks);

            const data = api(u, req.method, b);
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ data, meta: { requestId: 'qa' } }));
          } catch (e) {
            if (e.message === 'CEREMONY_DRAFT_CONFIRM') {
              res.statusCode = 409;
              res.end(JSON.stringify({ error: { code: e.message, message: '确认公开' } }));
              return;
            }
            errors.push(e.message);
            res.statusCode = 400;
            res.end('{}');
          }
        });
      },
    },
  ],
  server: {
    hmr: false,
    cors: false,
    host: '127.0.0.1',
    port: 5196,
    strictPort: true,
    fs: { allow: [root, resolve('node_modules')] },
  },
});
// Some isolated CI hosts expose only lo. This UDP fixture advertises 127.0.0.1
// within the test process. It only answers binding requests and never relays media.
const stun = createSocket('udp4');
stun.on('message', (b, from) => {
  if (b.length < 20 || b.readUInt16BE(0) !== 1 || b.readUInt32BE(4) !== 0x2112a442) return;
  const out = Buffer.alloc(32);
  b.copy(out, 0, 0, 20);
  out.writeUInt16BE(0x0101, 0);
  out.writeUInt16BE(12, 2);
  out.writeUInt16BE(0x20, 20);
  out.writeUInt16BE(8, 22);
  out.writeUInt16BE(1, 24);
  out.writeUInt16BE(from.port ^ 0x2112, 26);
  out.writeUInt32BE(0x7f000001 ^ 0x2112a442, 28);
  stun.send(out, from.port, from.address);
});
await new Promise((r) => stun.bind(0, '127.0.0.1', r));
const port = stun.address().port;
const colors = [
  [30, 92, 147],
  [40, 126, 76],
  [130, 62, 137],
  [183, 63, 37],
];
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
const shot = (page, name) =>
  page.screenshot({ path: qq + '/' + name + '.png', animations: 'disabled' });
const phones = [];
try {
  await server.listen();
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
      '--allow-loopback-in-peer-connection',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
    ],
  });
  async function open(slot) {
    const page = await browser.newPage({
      viewport: slot ? { width: 390, height: 844 } : { width: 1600, height: 960 },
    });
    // A handset retries a stalled negotiation after 13 s. Allow an actual recovery.
    page.setDefaultTimeout(35000);
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.warn('Page error', e.message);
    });
    await page.context().route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === base || ['blob:', 'data:'].includes(url.protocol)) return route.continue();
      errors.push('Unexpected origin ' + url.origin);
      return route.abort();
    });
    await page.addInitScript(
      ({ slot, port, color }) => {
        window.peers = [];
        window.RTCPeerConnection = class extends RTCPeerConnection {
          constructor(config) {
            if (config.iceServers.length) throw Error('Unwanted ICE server');
            super({ iceServers: [{ urls: 'stun:127.0.0.1:' + port }] });
            window.peers.push(this);
          }
        };
        if (!slot) {
          const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = async (opts) => {
            if (opts.video) return get(opts);
            const source = new AudioContext();
            const tone = source.createOscillator(),
              gain = source.createGain(),
              dest = source.createMediaStreamDestination();
            gain.gain.value = 0.08;
            tone.connect(gain).connect(dest);
            tone.start();
            await source.resume();
            window.testTone = source;
            return dest.stream;
          };
        } else {
          navigator.mediaDevices.getUserMedia = async ({ video, audio }) => {
            if (!video || audio !== false) throw Error('Unexpected camera constraints');
            const canvas = document.createElement('canvas');
            canvas.width = 960;
            canvas.height = 540;
            const ctx = canvas.getContext('2d');
            let tick = 0;
            function frame() {
              ctx.fillStyle = 'rgb(' + color.join(',') + ')';
              ctx.fillRect(0, 0, 960, 540);
              ctx.fillStyle = 'white';
              ctx.font = 'bold 46px sans-serif';
              ctx.fillText('CAM 0' + slot + '   /   TEST', 65, 120);
              ctx.fillRect(60 + (tick++ % 80) * 10, 375, 44, 8);
            }
            frame();
            setInterval(frame, 67);
            return canvas.captureStream(15);
          };
        }
      },
      { slot, port, color: colors[slot - 1] },
    );
    return page;
  }
  desk = await open(0);
  await desk.goto(base);
  console.log('Temporary evidence', qq);
  for (const slot of [1, 2, 3, 4]) {
    await click(desk, '手机接入');
    await desk.locator('[data-camera-slot="' + slot + '"] .cam-go').click();
    const px = await desk.locator('.cam-qr img').evaluate(async (image) => {
      await image.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 460;
      const g = c.getContext('2d');
      g.drawImage(image, 0, 0);
      return Array.from(g.getImageData(0, 0, 460, 460).data);
    });
    const qr = jsQR(Uint8ClampedArray.from(px), 460, 460);
    assert(qr?.data.startsWith(base + '/camera/join#'));
    const phone = await open(slot);
    phones.push(phone);
    await phone.goto(qr.data);
    await expect(phone.locator('.cam-slot')).toContainText('0' + slot);
    if (slot === 1) await shot(phone, 'mobile');
    await click(phone, '确认场次，开始试拍');
    await phone.setViewportSize({ width: 844, height: 390 });
    await click(phone, '提交给导播');
    const code = await desk.locator('.cam-check aside strong').innerText();
    await expect(phone.getByText(code, { exact: true })).toBeVisible();
    await click(desk, slot === 1 ? '确认接入主机位' : '确认接入并预选');
    await expect(desk.locator('[data-source="' + slot + '"] video')).toBeVisible();
    console.log('Joined', slot);
  }
  await expect(desk.locator('.sd-air')).toHaveAttribute('data-source', '1');
  await expect(desk.getByText(/4\/4 在线/)).toBeVisible();
  await shot(desk, 'desk');
  await click(desk, '采集与声音');
  await expect(desk.locator('#sd-video')).toBeDisabled();
  await click(desk, '接入现场声');
  await expect(desk.getByRole('button', { name: '断开', exact: true })).toBeVisible();
  await click(desk, '关闭');
  if (ceremony) {
    desk.once('dialog', (d) => d.dismiss());
    await click(desk, '开启小程序入口');
    await expect(desk.getByRole('button', { name: '开启小程序入口' })).toBeEnabled();
    assert(!visible);
    desk.once('dialog', (d) => d.accept());
    await click(desk, '开启小程序入口');
    await expect(desk.getByRole('button', { name: '关闭小程序入口' })).toBeEnabled();
    assert(visible);
    await shot(desk, 'opening');
  } else {
    await click(desk, '开始直播');
    await shot(desk, 'guide');
  }
  const popupEvent = desk.context().waitForEvent('page');
  await click(desk, ceremony ? '打开节目窗口' : '打开独立节目窗口');
  const popup = await popupEvent;
  await expect(popup).toHaveTitle('节目输出 PGM');
  if (ceremony) {
    await click(desk, '开启窗口声音');
    await expect(phones[0].locator('.cam-stage')).toHaveAttribute('data-state', 'PROGRAM');
  } else {
    await expect(desk.getByRole('button', { name: '已核对微信画面与声音' })).toBeEnabled();
    await click(desk, '查看共用窗口');
    assert.equal(desk.context().pages().length, 2);
    await click(desk, '开启窗口声音');
    await click(desk, '已核对微信画面与声音');
    await click(desk, '我已在视频号确认开播');
    await expect(desk.getByText('已确认 1 / 2', { exact: true })).toBeVisible();
    await click(desk, '已扫码并核对采集与声音');
    await click(desk, '我已在抖音确认开播');
    await expect(desk.getByText('已确认 2 / 2', { exact: true })).toBeVisible();
    await expect(desk.getByRole('button', { name: '关闭窗口', exact: true })).toBeDisabled();
    await shot(desk, 'capture');
    await click(desk, '返回导播台');
    await expect(phones[0].locator('.cam-stage')).toHaveAttribute('data-state', 'PROGRAM');
    await expect(desk.locator('.bc-state')).toHaveText('已核对 2/2');
  }
  const transports = await desk.evaluate(async () =>
    Promise.all(
      window.peers
        .filter((pc) => pc.connectionState !== 'closed')
        .map(async (pc) => {
          const stats = await pc.getStats();
          const ok = Array.from(stats.values()).some(
            (x) =>
              x.type === 'candidate-pair' &&
              x.state === 'succeeded' &&
              x.nominated &&
              stats.get(x.localCandidateId)?.candidateType !== 'relay' &&
              stats.get(x.remoteCandidateId)?.candidateType !== 'relay',
          );
          const frames = Array.from(stats.values()).some(
            (x) => x.type === 'inbound-rtp' && x.kind === 'video' && x.framesDecoded > 0,
          );
          return ok && frames && pc.connectionState === 'connected';
        }),
    ),
  );
  assert.deepEqual(transports, [true, true, true, true]);
  // Two independent consumers of the same clean output. Native window capture
  // in the two official Windows clients is a separate field acceptance step.
  assert.equal(await popup.evaluate(() => document.body.children.length), 1);
  await popup.evaluate(async () => {
    const video = document.querySelector('video');
    if (video.videoWidth !== 1920 || video.videoHeight !== 1080 || video.muted)
      throw Error('PGM size or mix');
    const audio = new AudioContext();
    await audio.resume();
    window.sinks = await Promise.all(
      [0, 1].map(async () => {
        const v = document.createElement('video'),
          stream = video.srcObject.clone();
        v.muted = true;
        v.srcObject = stream;
        await v.play();
        const analyser = audio.createAnalyser(),
          source = audio.createMediaStreamSource(stream);
        source.connect(analyser);
        const c = document.createElement('canvas');
        c.width = 1920;
        c.height = 1080;
        const g = c.getContext('2d', { willReadFrequently: true });
        const pixel = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
        return {
          v,
          source,
          read() {
            g.drawImage(v, 0, 0);
            const waveform = new Float32Array(1024);
            analyser.getFloatTimeDomainData(waveform);
            const glyph = g.getImageData(650, 906, 130, 100).data;
            let whites = 0;
            for (let i = 0; i < glyph.length; i += 4) if (glyph[i] > 175) whites++;
            return {
              pixel: pixel(960, 540),
              ad: pixel(1446, 124),
              score: whites,
              level: Math.max(...waveform),
              time: v.currentTime,
            };
          },
        };
      }),
    );
  });
  const read = () => popup.evaluate(() => window.sinks.map((s) => s.read()));
  const same = (a, b) => a.every((n, i) => Math.abs(n - b[i]) < 20);
  const check = async (slot) => {
    await expect
      .poll(async () => (await read()).every((s) => same(s.pixel, colors[slot - 1])), {
        timeout: 9000,
      })
      .toBe(true);
  };
  await check(1);
  const first = await read();
  console.log('PGM samples', first);
  assert(first.every((s) => (ceremony ? s.score === 0 : s.score > 50)));
  await expect
    .poll(async () => (await read()).every((s) => s.level > 0.001), { timeout: 8000 })
    .toBe(true);
  if (!ceremony) {
    home = 37;
    await expect
      .poll(async () => (await read()).every((s, i) => Math.abs(s.score - first[i].score) > 25), {
        timeout: 7500,
      })
      .toBe(true);
  }
  for (const slot of [2, 3, 4]) {
    await desk.locator('[data-source="' + slot + '"]').click();
    await desk
      .locator('.sd-cut button')
      .nth(slot === 3 ? 1 : 0)
      .click();
    await check(slot);
    console.log('Cut to', slot);
  }
  await expect(phones[3].locator('.cam-stage')).toHaveAttribute('data-state', 'PROGRAM');
  if (!ceremony) {
    await click(desk, '素材库');
    await click(desk, '立即上屏');
    await expect
      .poll(async () => (await read()).every((s) => s.ad[0] > 210 && s.ad[1] > 60))
      .toBe(true);
  }
  await shot(desk, 'desk-live');
  await shot(popup, 'pgm');
  if (!ceremony) {
    await click(desk, '撤下');
    await expect(desk.getByText('已上屏 1 次')).toBeVisible();
  }
  assert((await read()).every((s, i) => s.time > first[i].time));
  await click(phones[3], '申请退出');
  await click(phones[3], '确认退出');
  await check(1);
  await expect(desk.locator('.sd-air')).toHaveAttribute('data-source', '1');
  await popup.evaluate(() => window.sinks[0].v.srcObject.getTracks().forEach((t) => t.stop()));
  const before = (await read())[1].time;
  await expect.poll(async () => (await read())[1].time).toBeGreaterThan(before + 0.25);
  if (ceremony) {
    await click(desk, '关闭小程序入口');
    await expect(desk.getByRole('button', { name: '开启小程序入口' })).toBeEnabled();
    assert(!visible);
    assert(!popup.isClosed());
    await click(desk, '关闭节目窗口');
  } else {
    await click(desk, '结束直播');
    await expect(desk.getByRole('button', { name: '确认结束直播' })).toBeDisabled();
    await desk.getByLabel('Windows 微信直播已关闭或未开播').check();
    await expect(desk.getByRole('button', { name: '确认结束直播' })).toBeDisabled();
    await desk.getByLabel('抖音直播伴侣已关闭或未开播').check();
    await click(desk, '确认结束直播');
    await expect(desk.getByText('本场直播已结束')).toBeVisible();
  }
  await expect.poll(() => popup.isClosed()).toBe(true);
  assert.deepEqual(errors, []);
  console.log(
    ceremony
      ? 'PASS opening / consent / 4 QR / 4 direct peers / 2 PGM consumers / no score / cuts / fallback / withdraw'
      : 'PASS 4 QR / 4 direct peers / 2 PGM consumers / score / ad / fallback / manual stop',
  );
} catch (e) {
  if (desk && !desk.isClosed()) await shot(desk, 'failure').catch(() => {});
  console.warn(errors.slice(0, 3));
  throw e;
} finally {
  await browser?.close();
  await server.close();
  stun.close();
}
