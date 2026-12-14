import { test, expect } from '@playwright/test';
test('手机球场读取真实公开目录、同城列表与游客状态', async ({ page }) => {
  const get = (p: string) => page.waitForResponse((r) => new URL(r.url()).pathname === '/v1/' + p);
  const events = get('public/directory');
  await page.goto('/m');
  expect((await events).status()).toBe(200);
  await expect(
    page.locator('.cs-feed .cs-card,.cs-feed .cs-note[role=status]').first(),
  ).toBeVisible();
  const local = get('public/local-search');
  await page.getByRole('link', { name: '找球场' }).click();
  expect((await local).status()).toBe(200);
  await expect(
    page.locator('.cs-feed .cs-card,.cs-feed .cs-note[role=status]').first(),
  ).toBeVisible();
  await page.getByRole('link', { name: '球队', exact: true }).click();
  await expect(page.getByText('登录查看球队')).toBeVisible();
});
