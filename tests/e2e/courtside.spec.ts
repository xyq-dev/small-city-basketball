import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
const nativeRoot = path.resolve('apps/wechat');
const { buildPreview } = createRequire(path.resolve('package.json'))(
  './apps/wechat/test/helpers/native-preview.cjs',
);
const { openData, consentData } = createRequire(path.resolve('package.json'))(
  './apps/wechat/test/helpers/mobile-fixture.cjs',
);
const event = {
  publicEventId: 'a'.repeat(43),
  name: '渔网杯 · 城市篮球赛（示例）',
  venueName: '石鼓文化体育中心',
  displayCity: '高州',
  startDate: '2026-12-20',
};
const listing = {
  id: 'court',
  title: '石鼓文化体育中心（示例）',
  kind: 'COURT',
  address: '高州市石鼓镇',
};
const sample = {
  user: { id: 'user', displayName: '示例球员', email: 'example@example.invalid' },
  organizations: [{ id: 'org1', name: '示例机构', role: 'ORG_OWNER' }],
  teamContexts: [],
};
async function fixture(page: Page) {
  let logged = false;
  const requests: string[] = [];
  await page.route('**/v1/**', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      p = u.pathname.slice(4);
    requests.push(p + u.search + (p === 'public/local-search' ? req.postData() : ''));
    let data: unknown,
      status = 200,
      nextCursor: string | null = null;
    if (p === 'public/directory') {
      const phase = u.searchParams.get('status');
      data =
        phase === 'HISTORY'
          ? []
          : phase === 'UPCOMING'
            ? [{ ...event, name: '下一场（示例）' }]
            : u.searchParams.has('cursor')
              ? [event, { ...event, publicEventId: 'b'.repeat(43), name: '第二场（示例）' }]
              : [event];
      if (phase === 'LIVE' && !u.searchParams.has('cursor')) nextCursor = 'page2';
    } else if (p === 'public/regions')
      data = { catalogVersion: 'test', regions: [{ id: 'region', name: '高州市' }] };
    else if (p === 'public/local-search') data = { items: [listing], nextCursor: null };
    else if (p === 'public/local-listings/court') data = { listing, slots: [], terms: '示例约定' };
    else if (p === 'public/search')
      data = {
        items: [{ publicKey: event.publicEventId, displayName: event.name, kind: 'EVENT' }],
        nextCursor: null,
      };
    else if (p === 'auth/session') {
      status = logged ? 200 : 401;
      data = logged ? sample : null;
    } else if (p === 'auth/login') {
      logged = true;
      data = sample;
    } else if (p === 'auth/logout') {
      logged = false;
      data = {};
    } else if (p === 'orgs/org1/teams')
      data = [{ id: 'team', orgId: 'org1', name: '青锋（示例）', members: [] }];
    else status = 404;
    await route.fulfill({ status, json: { data, meta: { nextCursor, requestId: 'cs-test' } } });
  });
  return requests;
}
for (const width of [320, 390, 430]) {
  test('五个主入口 ' + width, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile');
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fixture(page);
    await page.goto('/m');
    for (const [i, label] of ['首页', '赛事', '同城', '球队', '我的'].entries()) {
      const tab = page
        .getByRole('navigation', { name: '主导航' })
        .getByRole('link', { name: label, exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-current', 'page');
      await expect(
        page.getByText([event.name, event.name, listing.title, '登录查看球队', '登录球场'][i], {
          exact: true,
        }),
      ).toBeVisible();
      expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await page.locator('main').evaluate((el) => getComputedStyle(el).animationName)).toBe(
        'none',
      );
      if (width === 390)
        await page.screenshot({ path: info.outputPath('h5-' + i + '.png'), scale: 'css' });
    }
  });

  test('MINEUI03 协议居中与验证码禁用态 ' + width, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile');
    await page.setViewportSize({ width, height: 844 });
    for (const data of [openData, consentData, { ...consentData, phoneOpen: true }]) {
      const { phone } = buildPreview({
        root: nativeRoot,
        route: 'pages/account/index',
        width,
        height: 844,
        data: { ...data, loginOpen: true },
      });
      // Simulate the native defaults that Chromium's button renderer can mask.
      await page.setContent(
        phone.replace(
          '<style>',
          '<style>button{display:block}button:not([size="mini"])[disabled]{background:white}',
        ),
      );
      const links = page.locator('.mobile-link-row .mobile-legal-link');
      await expect(links).toHaveCount(2);
      for (const link of await links.all()) {
        await expect(link).toHaveCSS('display', /^(inline-)?flex$/);
        await expect(link).toHaveCSS('align-items', 'center');
        await expect(link).toHaveCSS('justify-content', 'center');
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      if ('phoneOpen' in data) {
        const sms = page.locator('.mobile-login .mobile-sms-button');
        await expect(sms).toBeDisabled();
        await expect(sms).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      }
    }
  });

  test('原生兼容预览与游客授权状态 ' + width, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile');
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [i, key] of ['home', 'watch', 'local', 'teams', 'account'].entries()) {
      const view = buildPreview({
        root: nativeRoot,
        route: 'pages/' + key + '/index',
        width,
        height: 844,
        data:
          key === 'home'
            ? {
                publicLoaded: true,
                publicLoading: false,
                publicEvents: [{ ...event, statusLabel: '进行中' }],
                contentHeight: 684,
              }
            : key === 'watch'
              ? {
                  dir: {
                    group: 'ALL',
                    items: [{ ...event, statusLabel: '进行中', dateLabel: event.startDate }],
                    loaded: true,
                    done: true,
                  },
                }
              : key === 'local'
                ? { items: [listing], loaded: true }
                : key === 'teams'
                  ? { loginRequired: true }
                  : { ...openData, contentHeight: 674 },
      });
      await page.setContent(view.phone);
      // TEAM01 replaces the redundant team title with first-screen actions.
      const title = page.locator(key === 'local' ? '.court-title' : '.figma-header__uir01-title');
      await expect(title).toBeVisible();
      await expect(title).toHaveText(['小城市篮球', '赛事日历', '同城服务', '球队', '我的'][i]);
      if (key === 'teams') {
        const actions = page.locator('.entry-actions button');
        await expect(actions).toHaveText(['创建球队', '扫码入队']);
        for (const button of await actions.all()) {
          await expect(button).toBeVisible();
          await expect(button).toBeInViewport({ ratio: 1 });
          expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        await expect(page.locator('.court-title')).toHaveCount(0);
      }
      if (key === 'account') {
        await expect(page.locator('.guest-name')).toContainText('小城市篮球');
        await expect(page.locator('.guest-enter')).toHaveText('授权登录');
        await expect(page.locator('.guest-enter')).toBeEnabled();
        await expect(page.locator('.guest-heading')).toHaveText(['我的篮球', '更多服务']);
        await expect(page.locator('.guest-hidden-count')).toHaveText(['--', '--', '--', '--']);
        for (const selector of ['.guest-logo', '.guest-banner .mobile-court']) {
          const image = page.locator(selector);
          await expect(image).toBeVisible();
          await expect
            .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
            .toBeGreaterThan(0);
        }
        const services = page.locator('.guest-service');
        await expect(services).toHaveText(['公开赛事', '球队广场', '观看直播', '近期赛程']);
        for (const guest of await services.all()) await guest.click({ trial: true });
        await expect(page.locator('.guest-policy')).toHaveText(['用户服务协议', '隐私政策']);
        await expect(page.locator('.mobile-auth-action')).toHaveCount(0);
        await expect(page.locator('.account-profile')).toHaveCount(0);
        await expect(page.locator('.court-title')).toHaveCount(0);
      }
      await expect(page.locator('.figma-nav__item')).toHaveCount(
        key === 'local' || key === 'teams' ? 0 : 4,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width === 390)
        await page.screenshot({ path: info.outputPath('wx-compat-' + i + '.png'), scale: 'css' });
    }

    const account = (data: Record<string, unknown>) =>
      buildPreview({
        root: nativeRoot,
        route: 'pages/account/index',
        width,
        height: 844,
        data: { contentHeight: 674, loginOpen: true, ...data },
      }).phone;
    await page.setContent(account(openData));
    await expect(page.locator('.figma-header__uir01-title')).toHaveText('小城市篮球');
    await expect(page.locator('.login-brand')).toHaveText('小城市篮球');
    await expect(page.locator('.login-brand img')).toBeVisible();
    await expect(page.locator('.mobile-welcome')).toHaveText('欢迎来到主场');
    await expect(page.locator('.mobile-welcome')).toBeVisible();
    await expect(page.locator('.mobile-auth-action')).toHaveText(['微信一键登录', '手机号登录']);
    for (const button of await page.locator('.mobile-auth-action').all()) {
      await expect(button).toBeVisible();
      await expect(button).toBeDisabled();
    }
    await expect(page.locator('.mobile-consent-check input')).not.toBeChecked();
    await expect(page.locator('.login-skip')).toHaveText('暂不登录');
    await expect(page.locator('.figma-nav__item, .account-guest-section')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width === 390)
      await page.screenshot({ path: info.outputPath('wx-compat-login.png'), scale: 'css' });

    await page.setContent(account(consentData));
    await expect(page.locator('.mobile-auth-action')).toHaveCount(2);
    await expect(page.locator('.mobile-tick')).toHaveClass(/is-checked/);
    await expect(page.locator('.mobile-avatar')).toBeVisible();
    await expect(page.locator('input[type=nickname]')).toBeVisible();
    for (const button of await page.locator('.mobile-auth-action').all()) {
      await expect(button).toBeEnabled();
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    await page.locator('.login-skip').click({ trial: true });

    await page.setContent(account({ ...openData, phoneAvailable: false }));
    await expect(page.locator('.mobile-auth-action')).toHaveText(['微信一键登录']);
    await expect(page.locator('.mobile-auth-action')).toBeDisabled();
    await expect(page.locator('.mobile-consent-check input')).not.toBeChecked();

    await page.setContent(account({ capabilityState: 'closed' }));
    await expect(page.locator('.mobile-auth-action')).toHaveCount(0);
    await expect(page.locator('.mobile-consent-check')).toHaveCount(0);
    await expect(page.getByText('注册协议暂未发布', { exact: true })).toBeVisible();
    await expect(page.locator('.login-skip')).toBeEnabled();
    await page.setContent(account({ capabilityState: 'closed', loginOpen: false }));
    await expect(page.locator('.guest-unavailable')).toContainText('注册协议暂未发布');
    await expect(page.getByText('公开赛事', { exact: true })).toBeVisible();
  });
}
test('选城、分页、阶段、搜索与详情返回', async ({ page }) => {
  const requests = await fixture(page);
  await page.goto('/m');
  await page.getByRole('button', { name: '全部地区' }).click();
  await page.getByRole('textbox', { name: '搜索地区' }).fill('高州');
  await page.getByRole('button', { name: '高州市' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect
    .poll(() =>
      requests.some((x) => x.includes('regionId=region') && x.includes('catalogVersion=test')),
    )
    .toBeTruthy();
  await page.getByRole('button', { name: '加载更多' }).click();
  await expect(page.getByText('第二场（示例）')).toBeVisible();
  await expect(page.getByText(event.name)).toHaveCount(1);
  await page.getByRole('button', { name: '历史赛事' }).click();
  await expect(page.getByText('暂无该阶段的公开赛事')).toBeVisible();
  await page.getByRole('button', { name: '即将开始' }).click();
  await expect(page.getByText('下一场（示例）')).toBeVisible();
  await page.getByRole('link', { name: '找球场' }).click();
  await page.getByText(listing.title).click();
  await expect(page.getByText('示例约定')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('combobox')).toHaveValue('COURT');
  await page.goBack();
  await page.getByRole('link', { name: /搜索公开赛事/ }).click();
  await page.getByRole('textbox', { name: '搜索关键词' }).fill('渔网');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await expect(page.getByRole('link', { name: /渔网杯/ })).toHaveAttribute(
    'href',
    '/watch/' + event.publicEventId,
  );
});
test('私有球队随会话读取和退出清除', async ({ page }) => {
  const requests = await fixture(page);
  await page.goto('/m/teams');
  await page.getByLabel('邮箱或用户名').fill('synthetic');
  expect(requests.some((p) => p.startsWith('orgs/'))).toBeFalsy();
  await page.getByLabel('密码', { exact: true }).fill('SyntheticOnly');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByText('青锋（示例）')).toBeVisible();
  await page.getByRole('link', { name: '我的', exact: true }).click();
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByText('登录球场')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('登录查看球队')).toBeVisible();
});
test('深色、错误恢复、地区选择可关闭并归还焦点', async ({ page }) => {
  await fixture(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.route('**/v1/public/directory*', (r) => r.fulfill({ status: 503, json: {} }));
  await page.goto('/m/events');
  await expect(page.getByRole('alert')).toContainText('读取未完成');
  await page.unroute('**/v1/public/directory*');
  await page.getByRole('button', { name: '重新读取' }).click();
  await expect(page.getByText(event.name)).toBeVisible();
  const trigger = page.locator('.cs-top').getByRole('button', { name: '全部地区' });
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.locator('.courtside')).toHaveCSS('color-scheme', 'dark');
});

test('滚动收拢底栏和标题，下拉可关闭面板', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 480 });
  await fixture(page);
  await page.goto('/m');
  await expect(page.getByText(event.name)).toBeVisible();
  const bar = page.locator('.cs-dock');
  await page.evaluate(() => window.scrollTo(0, 150));
  await expect(page.locator('.cs-top b')).toHaveText('球场首页');
  await expect(bar).toHaveCSS('width', '334px');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar).toHaveCSS('width', '358px');
  await page.getByRole('button', { name: '全部地区' }).click();
  await expect(page.getByText('高州市')).toBeVisible();
  const grip = page.locator('.cs-grip');
  await grip.hover();
  const b = (await grip.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(b.x + 80, b.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const type of ['local', 'search']) {
  test(type + ' 详情返回恢复分页、焦点和位置，重新核验结果', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 540 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let round = 0,
      reads = 0;
    const local = type === 'local';
    await page.route('**/v1/public/**', async (r) => {
      const u = new URL(r.request().url()),
        second =
          local && r.request().method() === 'POST'
            ? r.request().postDataJSON()?.cursor
            : u.searchParams.get('cursor');
      let data: unknown;
      if (u.pathname.includes('archives/'))
        data = {
          publicKey: 'item15',
          kind: 'TEAM',
          displayName: '合成条目15',
          authorizedSourceCount: 3,
          confirmedMatchCount: 4,
          recordedMatchCount: 0,
          points: null,
        };
      else if (u.pathname.includes('local-listings/'))
        data = { listing: { ...listing, id: 'item15' }, slots: [], terms: '合成约定' };
      else {
        if (second) expect(second).toBe('page' + round);
        reads++;
        const items = Array.from({ length: 10 }, (_, i) => {
          const k = i + (second ? 10 : 0);
          const title = '合成条目' + k;
          return local
            ? { id: 'item' + k, title, kind: 'COURT' }
            : { publicKey: 'item' + k, displayName: title, kind: 'TEAM' };
        });
        data = { items, nextCursor: second ? null : 'page' + round };
      }
      await r.fulfill({ json: { data, meta: { requestId: 'test' } } });
    });
    await page.goto(local ? '/m/local' : '/m/search?q=test');
    await page.getByRole('button', { name: '加载更多' }).click();
    const target = page.getByRole('link', { name: /合成条目15/ });
    await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const y = (await target.boundingBox())!.y;
    await target.click();
    await expect(page.locator('#cs-title')).toHaveText(local ? '服务详情' : '公开档案');
    if (!local) {
      await expect(page.getByText('授权来源 · 3')).toBeVisible();
      await expect(page.getByText('记录得分 · 未统计')).toBeVisible();
    }
    const before = reads;
    round++;
    await page.goBack();
    await expect(target).toBeFocused();
    await expect(page.locator('.cs-card')).toHaveCount(20);
    expect(reads - before).toBeGreaterThanOrEqual(2);
    expect(Math.abs((await target.boundingBox())!.y - y)).toBeLessThan(6);
  });
}
