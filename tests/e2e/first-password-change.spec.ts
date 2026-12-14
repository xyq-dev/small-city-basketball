import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';

// This suite uses intercepted synthetic API responses, never a real PostgreSQL service.
test.skip(process.env.SCB_FIRST_PASSWORD_E2E !== '1', 'Uses the isolated API-mode AUTH01 config.');

const user = {
  id: 'auth01-synthetic-user',
  email: 'auth01@example.test',
  displayName: '合成验收管理员',
};
const restricted = { user, organizations: [], teamContexts: [], passwordChangeRequired: true };
const ordinary = {
  user,
  organizations: [{ id: 'auth01-synthetic-org', name: '合成验收机构', role: 'ORG_OWNER' }],
  teamContexts: [],
};
type HarnessState = {
  signedOut: boolean;
  restriction: boolean;
  oldTab: boolean;
  rejectPassword: boolean;
  requests: { path: string; method: string }[];
};
async function syntheticApi(page: Page, changes: Partial<HarnessState> = {}) {
  const state: HarnessState = {
    signedOut: false,
    restriction: true,
    oldTab: false,
    rejectPassword: false,
    requests: [],
    ...changes,
  };
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    state.requests.push({ path, method: request.method() });
    const error = async (status: number, code: string, message: string) => {
      await route.fulfill({ status, json: { error: { code, message } } });
    };
    let data: unknown = [];
    if (path === '/v1/auth/session') {
      if (state.signedOut) return error(401, 'UNAUTHENTICATED', '请重新登录');
      data = state.restriction ? restricted : ordinary;
    } else if (path === '/v1/auth/capabilities') {
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    } else if (path === '/v1/auth/change-password') {
      if (state.rejectPassword)
        return error(422, 'CURRENT_PASSWORD_INVALID', 'untrusted-secret-canary');
      state.signedOut = true;
      state.restriction = false;
      data = { changed: true };
    } else if (path === '/v1/auth/logout') {
      state.signedOut = true;
      data = null;
    } else if (path.includes('/orgs/') && state.oldTab) {
      state.restriction = true;
      return error(403, 'PASSWORD_CHANGE_REQUIRED', '请先设置新密码');
    }
    await route.fulfill({ json: { data, meta: { requestId: 'auth01-synthetic-ui' } } });
  });
  return state;
}
async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({
    path: testInfo.outputPath(`${name}.png`),
    fullPage: false,
    animations: 'disabled',
  });
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
}
async function fillPasswords(page: Page, confirmation = 'Abcdef') {
  await page.getByLabel('临时密码', { exact: true }).fill('Synthetic temporary 2026');
  await page.getByLabel('新密码', { exact: true }).fill('Abcdef');
  await page.getByLabel('确认新密码', { exact: true }).fill(confirmation);
}

test('受限会话刷新和业务深链均只显示强制改密页', async ({ page }, testInfo) => {
  const state = await syntheticApi(page);
  for (const path of ['/events/new', '/posters', '/platform/commerce', '/system/storage']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: '设置你的新密码' })).toBeVisible();
    await expect(page.getByText('临时密码仅用于首次验证，修改后才能进入工作台')).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.getByLabel('切换机构')).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByRole('heading', { name: '设置你的新密码' })).toBeVisible();
  await expect(page.getByRole('button', { name: '退出登录', exact: true })).toBeInViewport();
  await noOverflow(page);
  expect(state.requests.every(({ path }) => path === '/v1/auth/session')).toBe(true);
  await capture(page, testInfo, 'first-password-required');
});

test('字段校验、显示隐藏、安全错误和改密成功后正常重新登录', async ({ page }, testInfo) => {
  const state = await syntheticApi(page, { rejectPassword: true });
  await page.goto('/events/new');
  const submit = page.getByRole('button', { name: '设置新密码并重新登录' });
  for (const invalid of ['Abcde', 'abcdef', 'ABCDEF']) {
    await fillPasswords(page, invalid);
    await page.getByLabel('新密码', { exact: true }).fill(invalid);
    await submit.click();
    await expect(
      page.getByText('新密码需为6–128个字符，且包含英文大写和小写字母', { exact: true }),
    ).toBeVisible();
    expect(state.requests.some(({ path }) => path === '/v1/auth/change-password')).toBe(false);
  }
  await fillPasswords(page, 'Synthetic different password');
  await submit.click();
  await expect(page.getByText('两次输入的新密码不一致')).toBeVisible();
  expect(state.requests.some(({ path }) => path === '/v1/auth/change-password')).toBe(false);
  await page.getByRole('button', { name: '显示临时密码', exact: true }).click();
  await expect(page.getByLabel('临时密码', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: '隐藏临时密码', exact: true }).click();
  await page.getByLabel('确认新密码', { exact: true }).fill('Abcdef');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('临时密码不正确，请重新输入。');
  await expect(page.getByText('untrusted-secret-canary')).toHaveCount(0);
  await noOverflow(page);
  await capture(page, testInfo, 'first-password-error');
  state.rejectPassword = false;
  await submit.click();
  await expect(page.getByRole('heading', { name: '欢迎回到你的主场' })).toBeVisible();
  await expect(
    page.getByText('新密码已设置，所有旧会话已退出，请使用新密码重新登录。'),
  ).toHaveAttribute('role', 'status');
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('临时密码', { exact: true })).toHaveCount(0);
  expect(state.requests.some(({ path }) => path === '/v1/auth/login')).toBe(false);
  await capture(page, testInfo, 'first-password-success');
  await page.reload();
  await expect(page.getByRole('heading', { name: '欢迎回到你的主场' })).toBeVisible();
});

test('受限账号可以退出登录', async ({ page }) => {
  const state = await syntheticApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await expect(page.getByRole('heading', { name: '欢迎回到你的主场' })).toBeVisible();
  expect(state.requests.filter(({ path }) => path === '/v1/auth/logout')).toEqual([
    { path: '/v1/auth/logout', method: 'POST' },
  ]);
});

test('旧标签页业务请求遇到强制改密403会重读会话', async ({ page }) => {
  const state = await syntheticApi(page, { restriction: false, oldTab: true });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '设置你的新密码' })).toBeVisible();
  const blockedRequest = state.requests.findIndex(({ path }) => path.includes('/orgs/'));
  expect(blockedRequest).toBeGreaterThanOrEqual(0);
  expect(
    state.requests.slice(blockedRequest + 1).some(({ path }) => path === '/v1/auth/session'),
  ).toBe(true);
  await expect(page.getByLabel('切换机构')).toHaveCount(0);
});

test('普通账号继续使用工作台', async ({ page, isMobile }) => {
  const state = await syntheticApi(page, { restriction: false });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '设置你的新密码' })).toHaveCount(0);
  await expect(
    page.getByRole('heading', {
      name: isMobile ? '今日工作' : '今天，把比赛安排好',
      exact: true,
    }),
  ).toBeVisible();
  await expect.poll(() => state.requests.some(({ path }) => path.includes('/orgs/'))).toBe(true);
  expect(state.requests.some(({ path }) => path === '/v1/auth/change-password')).toBe(false);
});
