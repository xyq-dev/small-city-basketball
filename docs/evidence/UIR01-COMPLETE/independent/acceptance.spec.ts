import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Independent UI assertions. API responses are explicitly synthetic; no credentials or real writes.
async function identity(page: Page, platformOperator = true) {
  const platformReads: string[] = [];
  const writes: string[] = [];
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (!['GET', 'HEAD'].includes(request.method())) writes.push(path);
    let data: unknown = [];
    if (path === '/v1/auth/session')
      data = {
        user: {
          id: 'independent-reviewer',
          email: 'reviewer@example.test',
          displayName: '独立验收员',
        },
        organizations: [{ id: 'independent-org', name: '合成验收机构', role: 'ORG_OWNER' }],
        teamContexts: [],
        platformOperator,
      };
    else if (path === '/v1/auth/capabilities')
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    else if (path === '/v1/platform/poster-studio/images') {
      await route.fulfill({ json: { configured: false, size: '1152x2048' } });
      return;
    } else if (path.startsWith('/v1/platform/location')) {
      platformReads.push(path);
      data = {
        canManage: true,
        keyConfigured: true,
        version: 7,
        draft: {
          version: 7,
          provider: 'AMAP',
          signatureEnabled: false,
          webKeyConfigured: true,
          privateKeyConfigured: false,
        },
        active: {
          provider: 'TENCENT',
          source: 'ENVIRONMENT',
          version: null,
          applied: false,
          status: 'UNCONFIGURED',
        },
        test: {
          id: 'test-seven',
          configVersion: 7,
          status: 'PASSED',
          checks: [],
          completedAt: '2026-12-03T00:00:00Z',
          message: '合成检测通过',
        },
      };
    }
    await route.fulfill({ json: { data, meta: { requestId: 'independent-ui-audit' } } });
  });
  return { platformReads, writes };
}

test('独立 B08 已通过旧版本不会在未保存修改后被误启用', async ({ page }, info) => {
  const tracked = await identity(page);
  await page.goto('/system/location');
  const activate = page.getByRole('button', { name: '启用配置', exact: true });
  const detect = page.getByRole('button', { name: '检测配置', exact: true });
  await expect(activate).toBeEnabled();
  await page.getByRole('radio', { name: '腾讯地图' }).check();
  await expect(activate).toBeDisabled();
  await expect(detect).toBeDisabled();
  await expect(page.getByText('腾讯地图', { exact: true }).first()).toBeVisible();
  await page.getByRole('radio', { name: '高德地图' }).check();
  await expect(activate).toBeEnabled();
  await page.getByRole('button', { name: '更换密钥', exact: true }).click();
  await expect(activate).toBeDisabled();
  await expect(detect).toBeDisabled();
  expect(tracked.writes).toEqual([]);
  await page.screenshot({
    path: info.outputPath('location-dirty-no-write.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('独立 B12 机构负责人直达平台设置仍被拒绝且不读取平台配置', async ({ page }, info) => {
  const tracked = await identity(page, false);
  await page.goto('/system/location');
  await expect(page.getByRole('heading', { name: '当前身份无法管理定位与地图' })).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: '主要导航' })
      .getByRole('link', { name: '系统管理', exact: true }),
  ).toHaveCount(0);
  expect(tracked.platformReads).toEqual([]);
  expect(tracked.writes).toEqual([]);
  await page.screenshot({
    path: info.outputPath('location-denied-no-read.png'),
    animations: 'disabled',
  });
});

test('独立 B05 海报工作台使用真实粗体字体且手机标题不串到赛程预演', async ({ page }, info) => {
  await identity(page);
  await page.goto('/posters');
  const title = page.getByRole('heading', { name: '赛事海报工作台', exact: true });
  await expect(title).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const styles = await title.evaluate((element) => ({
    family: getComputedStyle(element).fontFamily,
    weight: getComputedStyle(element).fontWeight,
  }));
  expect(styles.family).toContain('SCB UI SC');
  expect(styles.weight).toBe('700');
  await expect(page).toHaveTitle('海报制作 · 小城市篮球');
  if (page.viewportSize()!.width < 860)
    await expect(page.locator('.uir-mobile-brand')).toHaveText('海报制作');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.screenshot({
    path: info.outputPath('poster-font-and-label.png'),
    animations: 'disabled',
  });
});
