// Render only synthetic page data through the repository's WXML/WXSS compatibility preview.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { buildPreview } = require('../../../apps/wechat/test/helpers/native-preview.cjs');
const { openData, consentData } = require('../../../apps/wechat/test/helpers/mobile-fixture.cjs');

const states = {
  start: openData,
  agreed: consentData,
  sms: { ...consentData, phoneOpen: true },
  failed: { ...openData, loginNotice: 'failed' },
  pending: { ...consentData, busy: true, loginPhase: 'wechat' },
  retry: { capabilityState: 'unknown' },
  invite: { ...consentData, joiningClub: true },
  closed: { capabilityState: 'closed' },
};
const root = path.resolve(__dirname, '../../../apps/wechat');

async function capture() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const [width, height] of [
      [390, 844],
      [320, 690],
      [430, 932],
    ]) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
      for (const [name, data] of Object.entries(states)) {
        const { phone } = buildPreview({
          root,
          route: 'pages/account/index',
          width,
          height,
          data: { ...data, user: null, loading: false, contentHeight: height - 94 - 76 },
        });
        await page.setContent(phone);
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map((image) => image.decode()));
        });
        const label = name + width;
        const issues = await page.evaluate(() => {
          const problems = [];
          const scroller = document.querySelector('.account-scroll');
          const bottom = document.querySelector('.figma-nav').getBoundingClientRect().top;
          if (scroller.getBoundingClientRect().bottom > bottom + 1) problems.push('tab overlap');
          for (const e of scroller.querySelectorAll('*')) {
            if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2 && !e.matches('input'))
              problems.push(e.className + ' overflow');
          }
          for (const e of scroller.querySelectorAll(
            '.mobile-login button,.mobile-guest-link,.mobile-consent-check',
          )) {
            if (e.offsetHeight < 44 || e.offsetWidth < 44)
              problems.push(e.className + ' undersized');
          }
          return problems;
        });
        assert.deepEqual(issues, [], label);
        const shot = (suffix) =>
          page.screenshot({ path: path.join(__dirname, label + suffix + '.jpg'), quality: 92 });
        if (
          name === 'agreed' ||
          (width === 390 && ['start', 'sms', 'failed', 'pending', 'retry', 'invite'].includes(name))
        )
          await shot('');
        const guests = page.locator('.mobile-guest-link');
        if (name !== 'pending') {
          assert.equal(await guests.count(), 2, label);
          await page.locator('.account-scroll').evaluate((s) => {
            s.scrollTop = s.scrollHeight;
          });
          for (const guest of await guests.all()) await guest.click({ trial: true, timeout: 2500 });
          if (width === 320 && name === 'agreed') await shot('-scroll');
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
capture().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
