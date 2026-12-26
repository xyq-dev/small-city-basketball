// Offline compatibility captures from the real WXML/WXSS and synthetic account states.
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../../../apps/wechat');
const { buildPreview } = require(path.join(root, 'test/helpers/native-preview.cjs'));
const { openData, consentData } = require(path.join(root, 'test/helpers/mobile-fixture.cjs'));
const login = { ...openData, loginOpen: true };
const agreed = { ...consentData, loginOpen: true };
const states = {
  guest: openData,
  login,
  agreed,
  sms: { ...agreed, phoneOpen: true },
  invite: { ...login, joiningClub: true, hasReturn: true },
  failed: { ...login, loginNotice: 'failed', message: '登录未完成', messageTone: 'error' },
  pending: { ...agreed, loginPhase: 'wechat', busy: true },
  retry: { loginOpen: true, capabilityState: 'unknown' },
  closed: { capabilityState: 'closed' },
  privacy: { ...agreed, agreement: 'privacy' },
  phoneOnly: { ...login, wechatAvailable: false },
  wechatOnly: { ...login, phoneAvailable: false },
};
async function capture() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const [width, height, safe] of [
      [320, 568, 12],
      [390, 844, 34],
      [430, 932, 34],
    ]) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.context().setOffline(true);
      for (const [name, data] of Object.entries(states)) {
        const { phone } = buildPreview({ root, route: 'pages/account/index', width, height, data });
        await page.setContent(
          phone.replace(
            '<style>',
            '<style>button:not([size="mini"]){width:184px;padding:8px 24px;margin:0 auto}',
          ),
        );
        await page.evaluate(async (safeBottom) => {
          await document.fonts.ready;
          await Promise.all(Array.from(document.images, (img) => img.decode()));
          const auth = document.querySelector('.account-content--auth');
          if (auth)
            auth.style.paddingBottom =
              parseFloat(getComputedStyle(auth).paddingBottom) + safeBottom + 'px';
          const nav = document.querySelector('.figma-nav');
          if (nav) {
            nav.style.height = 64 + safeBottom + 'px';
            nav.style.paddingBottom = safeBottom + 'px';
          }
        }, safe);
        const issues = await page.evaluate(
          ({ name, safe }) => {
            const errors = [];
            const scroll = document.querySelector('.account-scroll');
            const nav = document.querySelector('.figma-nav');
            if (!!nav !== ['guest', 'closed'].includes(name)) errors.push('navigation visibility');
            if (
              Math.abs(
                scroll.getBoundingClientRect().bottom - (innerHeight - (nav ? 64 + safe : 0)),
              ) > 1
            )
              errors.push('safe area');
            for (const el of document.querySelectorAll('.account-scroll *')) {
              if (
                el.clientWidth &&
                el.scrollWidth > el.clientWidth + 2 &&
                !el.matches('input,.account-sr-only')
              )
                errors.push('overflow: ' + el.className);
            }
            for (const el of document.querySelectorAll(
              '.account-scroll button,.mobile-consent-check',
            )) {
              if (el.clientHeight < 44 || el.clientWidth < 44)
                errors.push('small: ' + el.className);
            }
            if (
              name === 'guest' &&
              innerWidth >= 390 &&
              scroll.scrollHeight > scroll.clientHeight + 1
            )
              errors.push('guest needs scroll');
            if (
              name === 'login' &&
              Math.abs(
                document.querySelector('.login-brand').getBoundingClientRect().left -
                  document.querySelector('.mobile-login .is-wechat').getBoundingClientRect().left,
              ) > 1
            )
              errors.push('CTA alignment');
            return errors;
          },
          { name, safe },
        );
        const key = name + '-' + width;
        if (
          ['guest', 'login'].includes(name) ||
          (width === 390 && ['agreed', 'sms', 'invite', 'failed'].includes(name))
        )
          await page.screenshot({ path: path.join(__dirname, key + '.jpg'), quality: 95 });
        assert.deepEqual(issues, [], key);
        if (name === 'guest' && width === 320) {
          await page.locator('.account-scroll').evaluate((el) => {
            el.scrollTop = el.scrollHeight;
          });
          await page.screenshot({ path: path.join(__dirname, key + '-scroll.jpg'), quality: 95 });
        }
        const last = page.locator('.account-scroll button:not([disabled])').last();
        if (await last.count()) await last.click({ trial: true, timeout: 3000 });
        console.log(key, 'ok');
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
capture().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
