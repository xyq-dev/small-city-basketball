import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
test.skip(
  process.env.SCB_UIR01_ADMIN_TOOLS_E2E !== '1',
  'Uses isolated API-mode admin tools fixtures.',
);
const court = {
  id: 'court-listing-a',
  title: '合成甲馆',
  address: '合成机构甲场地',
  kind: 'COURT',
  status: 'APPROVED',
  version: 3,
  published: true,
  capabilities: { canManage: true },
};
const slot = {
  id: 'slot-a',
  listingId: court.id,
  startsAt: '2099-05-10T11:00:00.000Z',
  endsAt: '2099-05-10T13:00:00.000Z',
  status: 'OPEN',
  version: 2,
};
const detail = {
  listing: court,
  capabilities: court.capabilities,
  terms: '合成场地服务条款',
  slots: [slot],
};
const workspace = { listings: [court], locationEnabled: false, paymentStatus: 'NOT_ENABLED' };
const booking = {
  id: 'booking-a',
  listingId: court.id,
  slotId: slot.id,
  status: 'CONFIRMED',
  version: 2,
  startsAt: slot.startsAt,
  endsAt: slot.endsAt,
  holdExpiresAt: null,
  title: court.title,
  kind: 'COURT',
  address: court.address,
  location: null,
  terms: '合成预约条款',
  reason: null,
  change: null,
  paymentStatus: 'NOT_ENABLED',
  canActAs: 'ADMIN',
};

async function fixture(page: Page, role = 'ORG_OWNER', unknownAfterCommit = false) {
  const commands: Record<string, unknown>[] = [];
  const receipts = new Map<string, unknown>();
  const slots = [{ ...slot }];
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown = [];
    if (path === '/v1/auth/session')
      data = {
        user: {
          id: 'court-e2e-user',
          email: 'court-e2e@example.test',
          displayName: '合成验收管理员',
        },
        organizations: [{ id: 'court-e2e-org', name: '合成场馆机构', role }],
        teamContexts: [],
      };
    else if (path === '/v1/auth/capabilities')
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    else if (path === '/v1/orgs/court-e2e-org/local-services') data = workspace;
    else if (path === `/v1/orgs/court-e2e-org/local-services/listings/${court.id}`)
      data = { ...detail, slots };
    else if (path === '/v1/orgs/court-e2e-org/local-services/bookings')
      data = {
        items: [
          { ...booking, status: slots[0]?.status === 'CLOSED' ? 'CANCELLED' : booking.status },
        ],
        limit: 200,
      };
    else if (
      path === `/v1/local-services/listings/${court.id}/slots` &&
      request.method() === 'POST'
    ) {
      const body = request.postDataJSON() as Record<string, unknown>;
      commands.push(body);
      data = { resourceType: 'LISTING', resourceId: court.id, slotId: 'new-slot-a', version: 3 };
      receipts.set(String(body.commandId), data);
      slots.push({
        ...slot,
        id: 'new-slot-a',
        startsAt: String(body.startsAt),
        endsAt: String(body.endsAt),
        version: 1,
      });
      if (unknownAfterCommit) {
        await route.fulfill({
          status: 500,
          json: { error: { code: 'TEST_LOST_RESPONSE', message: '合成已提交但响应丢失' } },
        });
        return;
      }
    } else if (
      path === `/v1/local-services/listings/${court.id}/slots/${slot.id}/close` &&
      request.method() === 'POST'
    ) {
      const body = request.postDataJSON() as Record<string, unknown>;
      commands.push(body);
      data = { resourceType: 'LISTING', resourceId: court.id, slotId: slot.id, version: 3 };
      receipts.set(String(body.commandId), data);
      slots[0] = { ...slot, status: 'CLOSED', version: 3 };
      if (unknownAfterCommit) {
        await route.fulfill({
          status: 500,
          json: { error: { code: 'TEST_LOST_RESPONSE', message: '合成关闭已提交但响应丢失' } },
        });
        return;
      }
    } else if (path.startsWith('/v1/local-services/receipts/')) {
      data = receipts.get(path.split('/').at(-1)!);
      if (!data) {
        await route.fulfill({
          status: 404,
          json: { error: { code: 'RESOURCE_NOT_FOUND', message: '未找到回执' } },
        });
        return;
      }
    }
    await route.fulfill({ json: { data, meta: { requestId: 'synthetic-yuwang-e2e' } } });
  });
  return commands;
}

async function shot(page: Page, info: TestInfo, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' });
}

test('B03 and B11 keep real controls and recover the original operation', async ({
  page,
}, info) => {
  const commands = await fixture(page, 'ORG_OWNER', true);
  await page.goto('/yuwang');
  await expect(page.getByRole('heading', { name: '同城服务管理' })).toBeVisible();
  await expect(page.getByRole('button', { name: '关闭此时段' })).toBeVisible();
  await shot(page, info, 'b03-default');
  await page.getByRole('button', { name: '裁判', exact: true }).click();
  await expect(page.getByText('裁判：机构管理暂未接入')).toBeVisible();
  await page.getByRole('button', { name: '球场与场地', exact: true }).click();
  await page.getByRole('button', { name: '关闭此时段' }).click();
  const close = page.getByRole('region', { name: '确认关闭时段' });
  await close.scrollIntoViewIfNeeded();
  await expect(close.getByRole('button', { name: '确认关闭时段' })).toBeDisabled();
  await shot(page, info, 'b11-reason-empty');
  await page.getByLabel('关闭原因', { exact: true }).selectOption('临时维护安排');
  await expect(close.getByRole('button', { name: '确认关闭时段' })).toBeDisabled();
  await page.getByLabel('我已核对关联预约及约赛的取消影响').check();
  await expect(close.getByRole('button', { name: '确认关闭时段' })).toBeEnabled();
  await shot(page, info, 'b11-confirmed');
  await close.getByRole('button', { name: '确认关闭时段' }).click();
  await expect(page.getByRole('heading', { name: '请先核对原操作' })).toBeVisible();
  await page.getByRole('region', { name: '原操作核对' }).scrollIntoViewIfNeeded();
  await shot(page, info, 'b11-unknown');
  expect(commands).toHaveLength(1);
  await page.getByRole('button', { name: '核对原结果' }).click();
  await expect(page.getByRole('region', { name: '原操作核对' })).toHaveCount(0);
  expect(commands).toHaveLength(1);
});

async function platform(page: Page, denied = false, readError = false) {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as Window & { copiedTools?: string }).copiedTools = value;
        },
      },
    }),
  );
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/v1/platform/poster-studio/images') {
      await route.fulfill({ json: { configured: false, size: '1152x2048' } });
      return;
    }
    let data: unknown = [];
    if (path === '/v1/auth/session')
      data = {
        user: { id: 'tools-operator', email: 'tools@example.test', displayName: '合成验收管理员' },
        organizations: [{ id: 'tools-org', name: '合成机构', role: 'ORG_OWNER' }],
        teamContexts: [],
        platformOperator: !denied,
      };
    else if (path === '/v1/auth/capabilities')
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    else if (path.startsWith('/v1/platform/location')) {
      if (readError) {
        await route.fulfill({
          status: 503,
          json: { error: { code: 'TEST_ERROR', message: '合成配置读取失败' } },
        });
        return;
      }
      data = {
        canManage: true,
        keyConfigured: true,
        version: 1,
        draft: {
          version: 1,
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
          id: 'test-a',
          configVersion: 1,
          status: 'FAILED',
          checks: [{ key: 'CREDENTIALS', status: 'FAILED', message: '高德 Key 无效或已回收' }],
          completedAt: '2026-12-03T00:00:00Z',
          message: '高德 Key 无效或已回收',
        },
      };
    }
    await route.fulfill({ json: { data, meta: { requestId: 'synthetic-tools' } } });
  });
}

test('B08 and B13 show active Tencent separately from failed Amap draft', async ({
  page,
}, info) => {
  await platform(page);
  await page.goto('/system/location');
  await expect(page.getByRole('heading', { name: '定位与地图', exact: true })).toBeVisible();
  await expect(page.getByText('当前配置检测失败，无法启用')).toBeVisible();
  await expect(page.getByRole('button', { name: '启用配置' })).toBeDisabled();
  await shot(page, info, 'b08-b13-failed');
  await page.getByRole('button', { name: '更换密钥' }).click();
  await expect(page.getByLabel('Web 服务 Key 新值')).toBeVisible();
  await page.getByRole('button', { name: '清除密钥' }).click();
  await expect(page.getByText('保存草稿后才会清除；当前服务不会自动切换。')).toBeVisible();
});

test('B08 read error keeps an explicit retry state', async ({ page }, info) => {
  await platform(page, false, true);
  await page.goto('/system/location');
  await expect(page.getByText('暂时无法读取配置。')).toBeVisible();
  await expect(page.getByRole('button', { name: '重新读取状态' })).toBeEnabled();
  await shot(page, info, 'b08-error');
});

async function posterSection(page: Page, name: '内容' | '样式与素材' | '输出') {
  const back = page.getByRole('button', { name: '返回编辑', exact: true });
  if (await back.isVisible()) await back.click();
  await page
    .getByRole('navigation', { name: '编辑区段' })
    .getByRole('button', { name, exact: true })
    .click();
}

async function posterTemplate(page: Page, name: string) {
  await page.getByRole('button', { name: '更换模板', exact: true }).click();
  await page
    .getByRole('dialog', { name: '选择海报模板' })
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

async function posterPreview(page: Page) {
  if (page.viewportSize()!.width < 860) {
    await posterSection(page, '内容');
    await page.getByRole('button', { name: '核对预览', exact: true }).click();
  }
  return page.getByLabel('结构预览');
}

test('B05 unique editor supplies templates, real preview and copied outputs', async ({
  page,
}, info) => {
  await platform(page);
  await page.goto('/posters');
  await expect(page).toHaveTitle('海报制作 · 小城市篮球');
  if (page.viewportSize()!.width < 860)
    await expect(page.locator('.uir-mobile-brand')).toHaveText('海报制作');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible();
  await page.getByLabel('赛事名称', { exact: true }).fill('渔网杯篮球赛');
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('石鼓青锋');
  await page.getByLabel('球队名称 *', { exact: true }).nth(1).fill('沙田青年');
  await expect(page.getByLabel('球队名称 *', { exact: true })).toHaveCount(2);
  await shot(page, info, 'b05-editor');
  const preview = await posterPreview(page);
  await expect(preview).toContainText('石鼓青锋');
  await expect(preview).toContainText('沙田青年');
  await posterSection(page, '输出');
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  expect(
    await page.evaluate(() => (window as Window & { copiedTools?: string }).copiedTools),
  ).toContain('石鼓青锋');
  await posterSection(page, '内容');
  await expect(page.getByLabel('球队名称 *', { exact: true }).first()).toHaveValue('石鼓青锋');
  await page.getByRole('button', { name: '更换模板', exact: true }).click();
  const templates = page.getByRole('dialog', { name: '选择海报模板' });
  for (const name of [
    '单场预告',
    '公益赛预告',
    '有奖赛事',
    '双场／多场',
    '阵容名单',
    '临赛提醒',
    '实时赛况',
    '终场战报',
    '比分公益战报',
    '公益助学海报',
    '爱心赞助海报',
    '比赛变更通知',
  ]) {
    await expect(templates.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: '抽签舞台', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: '抽签舞台', exact: true, level: 1 }),
  ).toBeVisible();
  await shot(page, info, 'b05-draw');
});

test('B03 loading, empty and failed reads never substitute example business data', async ({
  page,
}, info) => {
  await fixture(page);
  let release: () => void = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/orgs/court-e2e-org/local-services', async (route) => {
    await waiting;
    await route.fulfill({
      json: {
        data: { listings: [], locationEnabled: false, paymentStatus: 'NOT_ENABLED' },
        meta: { requestId: 'empty-courts' },
      },
    });
  });
  await page.goto('/yuwang');
  await expect(page.getByText('正在读取机构场地与预约…')).toBeVisible();
  await shot(page, info, 'b03-loading');
  release();
  await expect(
    page.getByText('当前没有场地供给。请先建立机构场地，并在同城服务中完善供给与审核。'),
  ).toBeVisible();
  await shot(page, info, 'b03-empty');
  await page.route('**/v1/orgs/court-e2e-org/local-services', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: 'SYNTHETIC_UNAVAILABLE', message: '合成场地读取失败' } },
    }),
  );
  await page.reload();
  await expect(page.getByRole('button', { name: '刷新并核对' })).toBeVisible();
  await shot(page, info, 'b03-error');
});

test('B05 multi-match fields drive preview and both outputs without leaking single-match data', async ({
  page,
}, info) => {
  await platform(page);
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('仅单场主队');
  await posterTemplate(page, '双场／多场');
  const teams = page.getByLabel('球队名称 *', { exact: true });
  await expect(teams.first()).toHaveValue('青锋队');
  await teams.nth(0).fill('新山城队');
  await teams.nth(1).fill('河畔青年');
  await page.getByLabel('第一场比赛日期 *', { exact: true }).fill('2027-04-08');
  await page.getByLabel('开赛时间（默认晚上 7:30）', { exact: true }).nth(0).fill('18:20');
  await teams.nth(2).fill('新湖滨队');
  await teams.nth(3).fill('东岸青年');
  await page.getByLabel('第二场比赛日期 *', { exact: true }).fill('2027-04-12');
  await page.getByLabel('开赛时间（默认晚上 7:30）', { exact: true }).nth(1).fill('20:45');
  await expect(teams).toHaveCount(4);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, info, 'b05-multi-editor');
  const preview = await posterPreview(page);
  for (const value of [
    '新山城队',
    '河畔青年',
    '新湖滨队',
    '东岸青年',
    '2027年4月8日',
    '2027年4月12日',
    '18:20',
    '20:45',
  ])
    await expect(preview).toContainText(value);
  await shot(page, info, 'b05-multi-preview');
  await posterSection(page, '输出');
  for (const name of ['复制图片提示词', '复制视频提示词']) {
    await page.getByRole('button', { name, exact: true }).click();
    const copied = await page.evaluate(
      () => (window as Window & { copiedTools?: string }).copiedTools ?? '',
    );
    for (const value of [
      '新山城队',
      '河畔青年',
      '新湖滨队',
      '东岸青年',
      '2027年4月8日',
      '2027年4月12日',
      '18:20',
      '20:45',
    ])
      expect(copied).toContain(value);
    for (const obsolete of ['仅单场主队', '青锋队', '青年队', '渔网杯外援', '恒讯队'])
      expect(copied).not.toContain(obsolete);
  }
  await posterSection(page, '内容');
  await page.getByRole('button', { name: '删除第二场', exact: true }).click();
  await expect(teams).toHaveCount(2);
  await expect(teams.first()).toHaveValue('新山城队');
  await teams.first().fill('回退后山城队');
  await posterTemplate(page, '单场预告');
  await expect(teams.first()).toHaveValue('仅单场主队');
  await posterTemplate(page, '双场／多场');
  await expect(teams.first()).toHaveValue('回退后山城队');
  await posterSection(page, '输出');
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  const copiedAfterRemoval = await page.evaluate(
    () => (window as Window & { copiedTools?: string }).copiedTools ?? '',
  );
  expect(copiedAfterRemoval).toContain('回退后山城队');
  expect(copiedAfterRemoval).not.toContain('新湖滨队');
  expect(copiedAfterRemoval).not.toContain('仅单场主队');
});
