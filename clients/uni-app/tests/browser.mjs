import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fixtures, matchId, eventId, game } from './fixtures.mjs';

const root = resolve('dist/build/h5');
const host = 'https://scb-test.invalid';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--disable-gpu'],
});
const results = resolve('test-results');
await mkdir(results, { recursive: true });
console.log('Chromium ' + browser.version());
try {
  for (const width of [390, 320, 430]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      isMobile: true,
      hasTouch: true,
      timezoneId: 'Asia/Shanghai',
      locale: 'zh-CN',
    });
    // Pin the synthetic game day for "today" and "next" without pausing polling.
    await page.clock.setFixedTime(new Date(game.serverTime));
    page.setDefaultTimeout(8000);
    let latest;
    const state = fixtures(),
      errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
        console.error(m.text().slice(0, 180));
    });
    await page.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (url.href === 'https://cdn.dcloud.net.cn/img/shadow-grey.png') return route.abort();
      if (url.origin !== host || request.method() !== 'GET') {
        errors.push('Unexpected request ' + url.href);
        return route.abort();
      }
      if (url.pathname.startsWith('/v1/public/')) {
        const res = state.respond(url.href);
        if (latest && res.body && url.pathname.endsWith('/matches/' + matchId))
          res.body.data = latest;
        return route.fulfill({
          status: res.code,
          json: res.body || { error: { code: 'NOT_AVAILABLE' } },
        });
      }
      if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
      const file = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
      assert.ok(file.startsWith(root));
      return route.fulfill({ path: file });
    });
    const at = (selector) => page.locator(selector + ':visible').last();
    const click = async (s) => {
      await at(s).tap();
    };
    const tab = async (text) => {
      await page.locator('.tabs uni-button:visible').filter({ hasText: text }).last().tap();
    };
    const has = async (t) =>
      page.getByText(t, { exact: true }).last().waitFor({ state: 'visible' });
    async function screen(name) {
      await page.waitForTimeout(380);
      await page.screenshot({ path: resolve(results, width + '-' + name + '.png') });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      assert.equal(overflow, false, 'horizontal overflow ' + name);
    }
    try {
      await page.goto(host + '/');
      await has('52 : 48');
      await screen('home');
      await click('.banner');
      await has('赛事主页');
      await has('52 : 48');
      await screen('event');
      await click('.all');
      await has('全部赛程');
      if (width === 390) {
        const choice = (text) =>
          page.locator('.choices uni-button:visible').filter({ hasText: text }).tap();
        await choice('进行中');
        await page.locator('.line:visible').filter({ hasText: '52 : 48' }).waitFor();
        assert.equal(await page.locator('.line:visible').count(), 1);
        await choice('已完赛');
        assert.equal(await page.locator('.line:visible').count(), 4);
        await page.locator('.lookup input:visible').fill('黄坡');
        await page.locator('.line:visible').filter({ hasText: '黄坡队' }).waitFor();
        assert.equal(await page.locator('.line:visible').count(), 1);
        await click('.lookup .link');
        await choice('关注');
        await page.locator('.section:visible').filter({ hasText: '还没有关注本届球队' }).waitFor();
        await choice('不限状态');
      }
      await page.locator('.date:visible').nth(2).tap();
      await tab('积分榜');
      await has('胜 / 平 / 负');
      await tab('晋级图');
      await has('半决赛');
      await tab('球队');
      await page.getByText('＋ 关注', { exact: true }).first().tap();
      await has('取消关注');
      await tab('视频');
      await page.locator('.panel .line:visible').filter({ hasText: 'VS' }).last().waitFor();
      await tab('赛程');
      await click('.current .cta');
      await at('.quarters').waitFor();
      await has('52 : 48');
      await has('21');
      await screen('match');
      if (width === 390) {
        latest = {
          ...game,
          version: 2,
          score: { home: 54, away: 48 },
          periods: null,
          solo: {
            mode: 'SYNC',
            plays: [{ side: 'HOME', period: 3, value: 2, home: 54, away: 48 }],
          },
        };
        await has('最近得分');
        await has('54 : 48');
        await has('暂无可核对的分节比分');
        latest = { ...game, version: 3 };
        await at('.quarters').waitFor();
        await has('52 : 48');
        assert.equal(await page.getByText('最近得分').count(), 0);
        latest = undefined;
      }
      await click('.watch');
      await page
        .getByText(/测试观赛频道/)
        .last()
        .waitFor();
      await click('.watch');
      await tab('比赛数据');
      await page.getByText('犯规').last().waitFor();
      await tab('比赛动态');
      await has('尚未发布比赛动态');
      await tab('阵容');
      await has('本场尚未公开球员名单');
      await tab('概况');
      await page.locator('.day .date:visible').nth(1).tap();
      await at('.day .tip').filter({ hasText: '18:00' }).waitFor();
      await page.locator('.day .line:visible').first().tap();
      await has('78 : 72');
      await click('.back');
      await has('赛事主页');
      await click('.back');
      await has('小城市篮球');
      if (width === 390) state.mode = 'offline';
      await tab('关注');
      if (width === 390) {
        await at('.error').waitFor();
        const before = state.requests.length;
        state.mode = 'ok';
        await page.getByText('看球队', { exact: true }).last().waitFor({ timeout: 16000 });
        assert.ok(state.requests.slice(before).some((path) => path.endsWith('/events/' + eventId)));
        assert.equal(await page.locator('.error:visible').count(), 0);
      }
      await has('看球队');
      await click('.item');
      await has('取消关注');
      await page.getByText('取消关注', { exact: true }).last().tap();
      await click('.back');
      await page.getByText('还没有已关注的公开球队').last().waitFor();
      await tab('全国');
      await has('52 : 48');
      await page.locator('.query input').fill('新春');
      await has('石鼓镇新春篮球赛');
      assert.equal(await page.getByText('高州市镇街篮球赛').count(), 0);
      await page.locator('.query input').fill('');
      await click('.area');
      await page.getByText('高州市', { exact: true }).last().tap();
      await page.locator('.sheet input').last().fill('石鼓镇');
      await click('.sheet .cta');
      await has('高州市·石鼓镇');
      await has('52 : 48');
      assert.ok(
        state.requests.some((p) => p.includes('regionId=') && p.includes('catalogVersion=')),
      );
      const eventLink = host + '/?case=bracket#/pages/event/index?event=' + eventId;
      state.mode = 'playins';
      await page.goto(eventLink + '&tab=bracket');
      await has('32 支球队');
      await has('P1 胜方');
      await has('B组第二 VS C组第三');
      assert.equal(await page.locator('.playin:visible').count(), 8);
      assert.equal(await page.getByText('暂无公开晋级对阵').count(), 0);
      await screen('playins');
      if (width === 390) {
        await tab('赛程');
        await click('.all');
        await page.locator('.lookup input:visible').fill('附加赛');
        await at('.playin').waitFor();
        assert.equal(await page.locator('.playin:visible').count(), 8);
        assert.equal(await page.locator('.playin[disabled]:visible').count(), 7);
        await tab('晋级图');
      }
      await page.locator('.playin:visible').first().tap();
      await has('78 : 72');
      state.mode = 'bye';
      await page.goto(eventLink.replace('case=bracket', 'case=bye') + '&tab=teams');
      await has('3 支球队');
      const bye = page.locator('.line:visible').filter({ hasText: '轮空测试队' });
      await bye.locator('.link').tap();
      await has('取消关注');
      await bye.locator('.team').tap();
      await has('暂无公开场次');
      await bye.locator('.link').tap();
      state.mode = 'ok';
      await page.goto(host + '/?case=reset');
      await has('52 : 48');
      if (width === 390) {
        state.mode = 'empty';
        await tab('全国');
        await page.getByText('暂无公开赛事').last().waitFor();
        await screen('empty');
        state.mode = 'offline';
        await tab('全国');
        await at('.error').waitFor();
        state.mode = 'ok';
        await click('.error uni-button');
        await has('52 : 48');
        await click('.spotlight .cta');
        await at('.quarters').waitFor();
        state.mode = 'gone';
        await page.getByText('公开链接已失效或内容已撤回').last().waitFor({ timeout: 7500 });
        assert.equal(await page.locator('.quarters:visible').count(), 0);
        await page.goto(host + '/?case=link#/pages/match/index?event=' + eventId + '&match=bad');
        await has('公开链接已失效或内容已撤回');
        assert.equal(state.requests.filter((p) => p.includes('/matches/bad')).length, 0);
      }
      assert.deepEqual(errors, []);
      assert.ok(state.requests.some((p) => p.includes('/matches/' + matchId)));
      console.log(
        'PASS',
        width,
        'px · home, event, match, days, tab panels, follows, region, search, back',
      );
    } catch (e) {
      await page.screenshot({ path: resolve(results, 'failure.png') });
      console.error(
        page.url(),
        (await page.locator('body').innerText()).slice(-480),
        errors,
        state.requests.slice(-6),
      );
      throw e;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
