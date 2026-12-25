const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch(
    process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
  );
  try {
    const page = await browser.newPage();
    const failures = [];
    page.on('pageerror', (err) => failures.push(err.message));
    page.on('request', (r) => {
      if (!r.url().startsWith('file:')) failures.push('unexpected network request');
    });
    page.setDefaultTimeout(3200);
    const file = pathToFileURL(resolve(process.argv[2] || 'index.html')).href;
    const click = (sel) => page.locator(sel).first().click();
    const check = async (sel, txt) =>
      assert((await page.locator(sel).innerText()).includes(txt), sel + ' should contain ' + txt);
    const position = async (sel = '#list') => {
      const bad = await page.locator(sel).evaluate((el) => el.scrollWidth - el.clientWidth);
      assert(bad <= 1, sel + ' overflow ' + bad);
    };
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(file);
      await click('#desk .arrow');
      await click('#desk [data-act=desk]');
      await position('#desk .scroll');
      await click('[data-act=counter]');
      await page.fill('#counter', '290.55');
      await click('#reply');
      await check('#desk', '¥290.55');
      await click('[data-act=tab][data-i="0"]');
      await click('[data-act=agree]');
      await click('#reply');
      await check('#desk', '等领队转预约');
      await check('#desk', '¥580.00');
      await click('#desk .edit');
      await position('#price .scroll');
      await click('#submit');
      await check('#toast', '确认已成年');
      await page.fill('#fee', '0');
      assert(await page.isDisabled('#submit'));
      await page.fill('#fee', '12.333');
      assert(await page.isDisabled('#submit'));
      await page.fill('#fee', '0.05');
      await check('#preview', '¥0.06');
      await page.fill('#fee', '900.00');
      await page.fill('#travel', '30.00');
      await page.fill('#stay', '70.00');
      await check('#preview', '¥1080.00');
      await click('[data-act=day][data-i="1"]');
      await page.selectOption('#begin', '22:00');
      assert(await page.isDisabled('#submit'));
      await check('#preview', '结束时间');
      await page.selectOption('#begin', '18:00');
      await page.check('#adult');
      await click('#submit');
      await check('#submit', '等待审核');
      await click('nav [data-view="0"]');
      await check('#desk', '等待审核');
      await click('nav [data-view="2"]');
      await position();
      await position('#selection');
      await click('[data-act=detail]');
      await check('#sheet', '¥605.00');
      await position('#sheet');
      await click('#sheet [data-act=offer]');
      await page.fill('#bid0', '280.00');
      await check('#bidSum', '¥583.00');
      await click('#bidSubmit');
      await check('#sheet', '赛事邀请');
      await click('.close');
      await click('[data-act=filter][data-i="5"]');
      assert.equal(await page.locator('.player').count(), 2);
      await page.fill('#query', '不存在');
      await check('#list', '暂无匹配');
      await click('#list [data-act=all]');
      for (let i = 2; i < 6; i++) await click('[data-act=pick][data-i="' + i + '"]');
      await check('#toast', '最多选 5 人');
      await check('#selection', '已选 5 人');
      await click('[data-act=detail]');
      await check('#sheet', '¥1370.00');
      await click('.close');
      await click('#reset');
      await check('#desk', '待回复 2');
      assert.deepEqual(failures, []);
      console.log(width, 'OK');
    }
    await page.setViewportSize({ width: 1270, height: 948 });
    await page.goto(file);
    for (const id of ['desk', 'price', 'market']) {
      assert.equal((await page.locator('#' + id).boundingBox()).width, 390);
      await position('#' + id + ' .scroll');
    }
    assert.deepEqual(failures, []);
    console.log('desktop 3 × 390 OK');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
