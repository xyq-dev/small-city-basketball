/**
 * ACCOUNT03 static WXML/WXSS layout evidence. Requires Node >=22 and Chromium.
 * Run from the repository root: node scripts/capture-account03.mjs
 * CHROMIUM_BIN may override the chromium executable. Install CJK fonts for Chinese
 * rendering; Lambda headless shells may require their own Fontconfig directory.
 * For a later design, set ACCOUNT03_EVIDENCE_DIR and ACCOUNT03_CONTENT_HEIGHT
 * to preserve the originally archived V3 screenshots and use its current dock geometry.
 * Does not execute WeChat runtime, login, navigation or network API requests.
 */
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { buildPreview } = require(join(ROOT, 'apps/wechat/test/helpers/native-preview.cjs'));
const fixture = (name) =>
  JSON.parse(readFileSync(join(ROOT, 'tests/mini-program/fixtures', name + '.json'), 'utf8')).data;
const SIGNED_IN = fixture('c19-account-participant');
const GUEST = fixture('c10-account-wechat-disabled');
const states = {
  'signed-in': { ...SIGNED_IN },
  'guest-open': { ...GUEST, enabled: true, wechatState: 'open' },
  'guest-closed': { ...GUEST, enabled: false, wechatState: 'closed' },
};
const WIDTHS = [320, 390, 430],
  HEIGHT = 844,
  CONTENT_HEIGHT = Number(process.env.ACCOUNT03_CONTENT_HEIGHT || 670);
assert(
  Number.isInteger(CONTENT_HEIGHT) && CONTENT_HEIGHT > 0 && CONTENT_HEIGHT <= HEIGHT,
  'ACCOUNT03_CONTENT_HEIGHT must be an integer in 1..844',
);
const EVIDENCE = resolve(ROOT, process.env.ACCOUNT03_EVIDENCE_DIR || 'docs/evidence/ACCOUNT03');
const TEMP = mkdtempSync(join(tmpdir(), 'scb-account03-'));
const binary = process.env.CHROMIUM_BIN || 'chromium';
mkdirSync(EVIDENCE, { recursive: true });
const chrome = spawn(
  binary,
  [
    '--headless',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--hide-scrollbars',
    '--remote-debugging-port=0',
    '--user-data-dir=' + join(TEMP, 'profile'),
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
let socket;
const waitUntil = async (fn, err) => {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await delay(100);
  }
  throw Error(err);
};
try {
  const portFile = join(TEMP, 'profile', 'DevToolsActivePort');
  await waitUntil(() => existsSync(portFile), 'Chromium debugging port unavailable');
  const port = readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const page = pages.find((p) => p.type === 'page');
  assert(page?.webSocketDebuggerUrl, 'Chromium page unavailable');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    socket.addEventListener('open', ok, { once: true });
    socket.addEventListener('error', fail, { once: true });
  });
  const pending = new Map();
  let nextId = 0;
  socket.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data),
      cur = pending.get(msg.id);
    if (cur) {
      clearTimeout(cur.timer);
      pending.delete(msg.id);
      if (msg.error) cur.reject(Error(msg.error.message));
      else cur.resolve(msg.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error(method + ' timed out'));
      }, 15000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails)
      throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  const snapshotLayout = `(() => {
    const scroll = document.querySelector('.account-scroll');
    const content = document.querySelector('.account-content');
    const nav = document.querySelector('.figma-nav');
    const rect = el => {const r = el.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,right:r.right};};
    const text = el => el.innerText.trim().replace(/\\s+/g, ' ');
    const buttons = [...content.querySelectorAll('button:not([disabled])')].filter(e=>rect(e).w>0&&rect(e).h>0);
    const labels = [...content.querySelectorAll('label')].filter(e=>rect(e).w>0&&rect(e).h>0);
    const targets = [...buttons,...labels];
    const images = [...document.querySelectorAll('img')];
    const overflow = [...content.querySelectorAll('*')].filter(el => {
      const r=rect(el); return r.w>0 && r.h>0 && (r.x < -1 || r.right > innerWidth+1);
    }).map(e => ({name:e.className, text:text(e), rect:rect(e)}));
    const navItems = [...nav.querySelectorAll('button')].map(e => ({text:text(e),class:e.className,rect:rect(e)}));
    return {width:innerWidth,height:innerHeight,viewportScrollWidth:document.documentElement.scrollWidth,
      scrollWidth:scroll.scrollWidth, scrollClientWidth:scroll.clientWidth, scrollBottom:rect(scroll).bottom,
      contentWidth:content.scrollWidth, contentClientWidth:content.clientWidth,
      smallestTapHeight:Math.min(...targets.map(e=>rect(e).h)),
      targets:targets.map(e=>({text:text(e),...rect(e)})),overflow,
      images:images.length,failedImages:images.filter(e=>!e.complete||e.naturalWidth===0).map(e=>e.alt||e.className),
      nav:{position:getComputedStyle(nav).position,rect:rect(nav),items:navItems},text:text(content),
    };
  })()`;
  const results = [],
    failures = [];
  const capture = async (file) => {
    const screenshot = await send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false,
    });
    writeFileSync(join(EVIDENCE, file), Buffer.from(screenshot.data, 'base64'));
  };
  for (const width of WIDTHS)
    for (const [state, data] of Object.entries(states)) {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height: HEIGHT,
        deviceScaleFactor: 1,
        mobile: false,
        screenWidth: width,
        screenHeight: HEIGHT,
      });
      const file = join(TEMP, state + '-' + width + '.html');
      const preview = buildPreview({
        root: join(ROOT, 'apps/wechat'),
        route: 'pages/account/index',
        width,
        height: HEIGHT,
        data: { ...data, contentHeight: CONTENT_HEIGHT, uiPreview: false },
      });
      writeFileSync(file, preview.phone);
      const url = pathToFileURL(file).href;
      await send('Page.navigate', { url });
      await waitUntil(
        () =>
          evaluate(`document.readyState==='complete' && location.href===${JSON.stringify(url)}`),
        'Preview did not load',
      );
      await evaluate(
        '(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(e=>e.decode().catch(()=>{})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return true;})()',
      );
      const top = await evaluate(snapshotLayout);
      const screenshot = 'account-' + state + '-' + width + '.png';
      await capture(screenshot);
      await evaluate(
        '(async()=>{const s=document.querySelector(".account-scroll");s.scrollTop=s.scrollHeight;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return true;})()',
      );
      const bottom = await evaluate(snapshotLayout);
      if (width === 390 && state === 'signed-in') await capture('account-signed-in-390-bottom.png');
      const checks = {
        noHorizontalOverflow:
          top.viewportScrollWidth === width &&
          top.scrollWidth === top.scrollClientWidth &&
          top.contentWidth === top.contentClientWidth &&
          !top.overflow.length,
        contentTapHeight: top.smallestTapHeight >= 44,
        noBrokenImages: top.images > 0 && !top.failedImages.length,
        fourTabs: top.nav.items.map((x) => x.text).join('|') === '首页|赛事|直播|我的',
        accountActive:
          /\bis-active\b/.test(top.nav.items[3]?.class || '') &&
          top.nav.items.slice(0, 3).every((x) => !/\bis-active\b/.test(x.class)),
        navTapHeight: top.nav.items.every((x) => x.rect.h >= 44),
        textRendered:
          state === 'signed-in'
            ? top.text.includes('合成参与者') &&
              top.text.includes('我的事务') &&
              top.text.includes('上传素材')
            : top.text.includes(state === 'guest-open' ? '微信快捷登录' : '微信登录暂未开放') &&
              top.text.includes('邮箱登录') &&
              top.text.includes('同意用户协议与隐私说明'),
        fixedBottom:
          top.nav.position === 'fixed' &&
          Math.abs(top.nav.rect.bottom - HEIGHT) <= 1 &&
          Math.abs(top.nav.rect.y - bottom.nav.rect.y) <= 1,
        lastTargetVisible:
          Math.max(...bottom.targets.map((e) => e.bottom)) <= bottom.nav.rect.y + 1,
      };
      for (const [key, pass] of Object.entries(checks))
        if (!pass) failures.push(state + '@' + width + ': ' + key);
      results.push({
        width,
        state,
        screenshot,
        checks,
        top,
        bottom: {
          nav: bottom.nav,
          lastTargetBottom: Math.max(...bottom.targets.map((e) => e.bottom)),
        },
      });
      console.log(
        state,
        width,
        JSON.stringify(checks),
        'min tap',
        top.smallestTapHeight,
        'img',
        top.images,
        'nav',
        top.nav.rect,
        'end',
        Math.max(...bottom.targets.map((e) => e.bottom)),
      );
    }
  writeFileSync(
    join(EVIDENCE, 'layout-check.json'),
    JSON.stringify(
      {
        method:
          'native-preview WXML/WXSS in headless Chromium CDP (hide-scrollbars matches scroll-view show-scrollbar=false); synthetic fixtures; no runtime interactions or API',
        chromium: execFileSync(binary, ['--version'], { encoding: 'utf8' }).trim(),
        height: HEIGHT,
        contentHeight: CONTENT_HEIGHT,
        results,
        failures,
      },
      null,
      2,
    ) + '\n',
  );
  assert.equal(failures.length, 0, failures.join('\n'));
} finally {
  socket?.close();
  chrome.kill();
  await delay(300);
  rmSync(TEMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
