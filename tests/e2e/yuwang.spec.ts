import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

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

test.skip(process.env.SCB_YUWANG_E2E !== '1', 'Uses isolated API-mode court workspace harness.');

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

test('current organization courts, actual controls and custom 20:15 remain usable', async ({
  page,
}, info) => {
  const commands = await fixture(page);
  await page.goto('/yuwang');
  await expect(page.getByRole('heading', { name: '同城服务管理', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: court.title, exact: true })).toBeVisible();
  await expect(page.getByText('开放配置', { exact: true })).toBeVisible();
  await expect(page.getByText('暂无场地预约。')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await mkdir('test-results/yuwang-previews', { recursive: true });
  await page.screenshot({
    path: `test-results/yuwang-previews/${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByLabel('开放日期', { exact: true }).fill('2099-05-11');
  await page.getByLabel('开始时间', { exact: true }).fill('20:15');
  await page.getByLabel('结束时间', { exact: true }).fill('22:15');
  await page.getByRole('button', { name: '保存开放时段', exact: true }).click();
  await expect(page.getByText('操作已确认，已重新读取场地与预约资料。')).toBeVisible();
  expect(commands).toHaveLength(1);
  expect(commands[0]).toMatchObject({
    startsAt: '2099-05-11T12:15:00.000Z',
    endsAt: '2099-05-11T14:15:00.000Z',
    expectedVersion: 3,
  });
  await page.getByRole('button', { name: '查看预约 king-a' }).click();
  await expect(page.getByRole('region', { name: '预约详情' })).toContainText('线上付款未开通');
});

test('committed unknown write survives reload and receipt recovery never sends a second POST', async ({
  page,
}) => {
  const commands = await fixture(page, 'ORG_OWNER', true);
  await page.goto('/yuwang');
  await page.getByLabel('开放日期', { exact: true }).fill('2099-05-11');
  await page.getByLabel('开始时间', { exact: true }).fill('19:00');
  await page.getByLabel('结束时间', { exact: true }).fill('21:00');
  await page.getByRole('button', { name: '保存开放时段', exact: true }).click();
  await expect(
    page.getByText('操作结果尚未确认，请先核对原结果，勿重复建立新操作。'),
  ).toBeVisible();
  expect(commands).toHaveLength(1);
  const original = String(commands[0]?.commandId);
  await page.reload();
  await expect(page.getByText(original, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '保存开放时段', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '核对原结果', exact: true }).click();
  await expect(page.getByText('操作已确认，已重新读取场地与预约资料。')).toBeVisible();
  expect(commands).toHaveLength(1);
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.startsWith('scb.yuwang-slot-command.')),
    ),
  ).toEqual([]);
});

test('read-only organization member cannot open management through a direct link', async ({
  page,
}) => {
  await fixture(page, 'REVIEWER');
  await page.goto('/yuwang');
  await expect(page.getByRole('heading', { name: '当前身份无法管理场馆预约' })).toBeVisible();
  await expect(page.getByRole('button', { name: '保存开放时段', exact: true })).toHaveCount(0);
});

test('closing requires an explicit reason and impact confirmation; unknown result recovers the original operation', async ({
  page,
}, info) => {
  const commands = await fixture(page, 'ORG_OWNER', true);
  await page.goto('/yuwang');
  await page.getByRole('button', { name: '关闭此时段', exact: true }).click();
  const confirm = page.getByRole('button', { name: '确认关闭时段', exact: true });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('我已核对关联预约及约赛的取消影响').check();
  await expect(confirm).toBeDisabled();
  await page.getByLabel('关闭原因', { exact: true }).selectOption('临时维护安排');
  await expect(confirm).toBeEnabled();
  await page.getByLabel('我已核对关联预约及约赛的取消影响').uncheck();
  await expect(confirm).toBeDisabled();
  expect(commands).toHaveLength(0);
  await mkdir('test-results/uir01-previews', { recursive: true });
  await page.getByRole('region', { name: '确认关闭时段' }).scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/uir01-previews/${info.project.name}-close-unconfirmed.png`,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.getByLabel('我已核对关联预约及约赛的取消影响').check();
  await page.screenshot({
    path: `test-results/uir01-previews/${info.project.name}-close-confirmed.png`,
  });
  await confirm.click();
  await expect(
    page.getByText('操作结果尚未确认，请先核对原结果，勿重复建立新操作。'),
  ).toBeVisible();
  expect(commands).toHaveLength(1);
  const original = String(commands[0]?.commandId);
  await page.reload();
  await expect(page.getByRole('region', { name: '原操作核对' })).toContainText(original);
  await page.getByRole('button', { name: '核对原结果', exact: true }).click();
  await expect(page.getByText('操作已确认，已重新读取场地与预约资料。')).toBeVisible();
  await expect(page.getByRole('button', { name: '关闭此时段', exact: true })).toHaveCount(0);
  expect(commands).toHaveLength(1);
});
