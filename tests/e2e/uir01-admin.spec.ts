import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import type { EntryData, EventRegistrationData } from '@small-city-basketball/contracts';
import {
  court,
  currentOverview,
  officialMatches,
  overview,
  revision,
} from '../../apps/admin/src/scheduling/test-fixtures.js';

test.skip(process.env.SCB_UIR01_ADMIN_E2E !== '1', 'Uses an isolated API-mode synthetic harness.');

const rules = {
  id: 'rules-a',
  eventId: 'event-a',
  version: 2,
  minPlayers: 2,
  maxPlayers: 12,
  zeroAndDoubleZeroDistinct: true,
  requireIdentity: false,
  requireInsurance: false,
  createdAt: court.createdAt,
};
function syntheticEntry(id: string, teamName: string, returned = false): EntryData {
  return {
    id,
    orgId: 'org-a',
    eventId: 'event-a',
    teamId: `team-${id}`,
    teamName,
    status: returned ? 'CHANGES_REQUESTED' : 'SUBMITTED',
    version: 4,
    rosterRevisionId: `roster-${id}`,
    lastSubmittedBy: 'synthetic-submitter',
    latestReviewReason: returned ? '请核对本届球衣号码后重新提交' : null,
    rules,
    players: [
      { memberId: `${id}-p1`, name: '合成球员甲', jerseyNo: '7' },
      { memberId: `${id}-p2`, name: '合成球员乙', jerseyNo: '12' },
    ],
    history: [],
    createdAt: court.createdAt,
    updatedAt: court.createdAt,
    capabilities: {
      canEditRoster: false,
      canSubmit: false,
      canWithdraw: false,
      canReview: true,
      canApprove: !returned,
      canRequestChanges: !returned,
      canReject: true,
    },
  };
}

async function fixture(page: Page, readonly = false) {
  const entries = [
    syntheticEntry('entry-a', '石鼓青锋'),
    syntheticEntry('entry-b', '祥山联队', true),
  ];
  if (readonly)
    for (const entry of entries) {
      entry.capabilities = {
        ...entry.capabilities,
        canReview: false,
        canApprove: false,
        canRequestChanges: false,
        canReject: false,
      };
    }
  const registration: EventRegistrationData = {
    event: overview.event,
    rules,
    freeze: null,
    counts: {
      DRAFT: 0,
      SUBMITTED: 1,
      CHANGES_REQUESTED: 1,
      APPROVED: 0,
      REJECTED: 0,
      WITHDRAWN: 0,
    },
    capabilities: { canManageRules: false, canOpen: false, canClose: false, canFreeze: false },
  };
  let saved = structuredClone(revision);
  saved.fixtures = saved.fixtures.map((item, index) => ({
    ...item,
    courtId: court.id,
    startsAt: `2026-12-01T0${1 + index * 2}:00:00.000Z`,
    endsAt: `2026-12-01T0${2 + index * 2}:00:00.000Z`,
  }));
  let scheduling = currentOverview(saved);
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  let checks = 0;
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown;
    const meta: Record<string, unknown> = { requestId: 'synthetic-uir01', nextCursor: null };
    if (path === '/v1/auth/session')
      data = {
        user: { id: 'synthetic-reviewer', email: 'uir01@example.test', displayName: '合成审核员' },
        organizations: [{ id: 'org-a', name: '合成篮球机构', role: 'ORG_OWNER' }],
        teamContexts: [],
      };
    else if (path === '/v1/auth/capabilities')
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    else if (path === '/v1/orgs/org-a/events') {
      data = [{ ...overview.event, permissions: { canEditDraft: false } }];
      meta.capabilities = { canCreateEvent: false };
    } else if (path === '/v1/orgs/org-a/events/event-a/registration') data = registration;
    else if (path === '/v1/orgs/org-a/events/event-a/entries') data = entries;
    else if (/^\/v1\/orgs\/org-a\/entries\/entry-[ab]$/.test(path))
      data = entries.find((entry) => path.endsWith(entry.id));
    else if (/^\/v1\/orgs\/org-a\/entries\/entry-[ab]\/commands$/.test(path)) {
      const entry = entries.find((entry) => path.includes(`/${entry.id}/`))!;
      const body = request.postDataJSON() as Record<string, unknown>;
      writes.push({ path, body });
      entry.status =
        body.type === 'REJECT'
          ? 'REJECTED'
          : body.type === 'APPROVE'
            ? 'APPROVED'
            : 'CHANGES_REQUESTED';
      entry.version += 1;
      entry.latestReviewReason = typeof body.reason === 'string' ? body.reason : null;
      data = entry;
    } else if (path === '/v1/orgs/org-a/courts') {
      data = [court];
      meta.capabilities = { canCreateCourt: false };
    } else if (path === '/v1/orgs/org-a/events/event-a/scheduling') data = scheduling;
    else if (path === '/v1/orgs/org-a/schedule-revisions/revision-a') data = saved;
    else if (path === '/v1/orgs/org-a/schedule-revisions/revision-a/validate') {
      checks += 1;
      data = {
        revisionId: saved.id,
        expectedEventVersion: saved.eventVersion,
        expectedRevisionVersion: saved.version,
        valid: checks > 1,
        checkedAt: court.createdAt,
        conflicts:
          checks > 1
            ? []
            : [
                {
                  code: 'COURT_OVERLAP',
                  fixtureKeys: [saved.fixtures[0]!.fixtureKey],
                  external: true,
                },
              ],
      };
    } else if (path === '/v1/orgs/org-a/schedule-revisions/revision-a/publish') {
      writes.push({ path, body: request.postDataJSON() as Record<string, unknown> });
      saved = {
        ...saved,
        status: 'PUBLISHED',
        version: saved.version + 1,
        eventVersion: saved.eventVersion + 1,
      };
      scheduling = {
        ...currentOverview(saved),
        event: { ...overview.event, status: 'SCHEDULED', version: saved.eventVersion },
        publication: {
          id: 'publication-a',
          eventId: 'event-a',
          revisionId: saved.id,
          publicationHash: 'd'.repeat(64),
          publishedAt: court.createdAt,
          matchCount: 3,
        },
        capabilities: { canGenerate: false, canRedraw: false, canReadMatches: true },
      };
      data = scheduling;
    } else if (path === '/v1/orgs/org-a/events/event-a/matches') data = officialMatches(saved);
    else {
      await route.fulfill({
        status: 404,
        json: { error: { code: 'SYNTHETIC_ROUTE_NOT_FOUND', message: `未配置合成接口：${path}` } },
      });
      return;
    }
    await route.fulfill({ json: { data, meta } });
  });
  return writes;
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  if (page.viewportSize()!.width <= 430) {
    const breadcrumb = await page.locator('.uir-mobile-brand').boundingBox();
    expect(breadcrumb!.height).toBeLessThanOrEqual(30);
  }
}
async function capture(page: Page, info: TestInfo, name: string) {
  await noOverflow(page);
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
}

test('单选标签与独立明细，退回和拒绝原因门禁', async ({ page }, info) => {
  const writes = await fixture(page);
  await page.goto('/events/event-a/registration');
  const review = page.getByRole('button', { name: '审核所选报名', exact: true });
  await expect(review).toBeDisabled();
  await page
    .getByRole('region', { name: '球队报名审核', exact: true })
    .evaluate((node) => node.scrollIntoView({ block: 'start' }));
  await capture(page, info, 'registration-unselected');
  await page.getByText('石鼓青锋', { exact: true }).click();
  await expect(page.getByRole('radio', { name: '选择石鼓青锋的报名' })).toBeChecked();
  const choice = page.locator('.registration-entry-choice').first();
  const radioSize = await choice.locator('input').boundingBox();
  if (page.viewportSize()!.width <= 700) {
    expect(radioSize!.height).toBe(44);
    expect(radioSize!.width).toBe(44);
  } else {
    expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(radioSize!.height).toBe(20);
    expect(radioSize!.width).toBe(20);
  }
  await page.getByText('祥山联队', { exact: true }).click();
  await expect(page.getByRole('radio', { name: '选择石鼓青锋的报名' })).not.toBeChecked();
  await expect(page.getByRole('link', { name: '审核所选报名', exact: true })).toHaveAttribute(
    'href',
    '/entries/entry-b',
  );
  await capture(page, info, 'registration-selected');
  await page.getByRole('link', { name: '查看石鼓青锋的报名明细' }).click();
  await expect(page).toHaveURL('/entries/entry-a');
  await expect(page.getByRole('heading', { name: '石鼓青锋 · 报名名单' })).toBeVisible();
  await capture(page, info, 'registration-detail');
  await page.getByRole('button', { name: '退回修改', exact: true }).click();
  await expect(page.getByRole('button', { name: '确认退回修改', exact: true })).toBeDisabled();
  await page.getByRole('textbox', { name: '审核原因', exact: true }).fill('  ');
  await expect(page.getByRole('button', { name: '确认退回修改', exact: true })).toBeDisabled();
  await page.getByRole('textbox', { name: '审核原因', exact: true }).fill('请核对号码');
  await expect(page.getByRole('button', { name: '确认退回修改', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect(writes).toHaveLength(0);
  await page.getByRole('link', { name: '返回赛事报名', exact: true }).click();
  await page.getByText('祥山联队', { exact: true }).click();
  await page.getByRole('link', { name: '审核所选报名', exact: true }).click();
  await expect(page).toHaveURL('/entries/entry-b');
  await expect(page.getByRole('button', { name: '审核通过', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '退回修改', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '拒绝报名', exact: true }).click();
  const confirm = page.getByRole('region', { name: '报名操作确认' });
  await expect(confirm).toContainText('祥山联队');
  await expect(confirm).toContainText('报名名单 v4');
  await expect(page.getByRole('button', { name: '确认拒绝报名', exact: true })).toBeDisabled();
  await confirm.evaluate((node) => node.scrollIntoView({ block: 'start' }));
  await capture(page, info, 'registration-reject-empty');
  await page.getByRole('textbox', { name: '审核原因', exact: true }).fill('不满足本届报名条件');
  await page.getByRole('button', { name: '确认拒绝报名', exact: true }).click();
  await expect(page.getByText('报名已拒绝', { exact: true })).toBeVisible();
  expect(writes).toEqual([
    {
      path: '/v1/orgs/org-a/entries/entry-b/commands',
      body: { type: 'REJECT', expectedVersion: 4, reason: '不满足本届报名条件' },
    },
  ]);
});

test('排赛冲突禁发，确认显示真实版本且取消不发布', async ({ page }, info) => {
  const writes = await fixture(page);
  await page.goto('/events/event-a/scheduling');
  await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
  await expect(page.getByText('场地时间重叠', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '发布正式赛程', exact: true })).toBeDisabled();
  await capture(page, info, 'scheduling-conflict');
  await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
  await expect(page.getByText('当前版本检查通过', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
  const confirm = page.getByRole('region', { name: '正式发布确认' });
  await expect(confirm).toContainText('合成城市联赛');
  await expect(confirm).toContainText('赛程版本 v1（赛事 v11）');
  await expect(confirm).toContainText('否则会消耗本机构会员1届额度');
  await confirm.evaluate((node) => node.scrollIntoView({ block: 'start' }));
  await capture(page, info, 'scheduling-confirm');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect(writes).toHaveLength(0);
  await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
  await page.getByRole('button', { name: '确认发布正式赛程', exact: true }).click();
  await expect(page.getByRole('heading', { name: '正式赛程', exact: true })).toBeVisible();
  expect(writes).toEqual([
    {
      path: '/v1/orgs/org-a/schedule-revisions/revision-a/publish',
      body: { expectedEventVersion: 11, expectedRevisionVersion: 1 },
    },
  ]);
});

test('手机菜单关闭、焦点返回和路由切换恢复背景滚动', async ({ page }, info) => {
  test.skip(info.project.use.viewport!.width >= 860, 'Mobile drawer only.');
  await fixture(page);
  await page.goto('/entries/entry-a');
  const trigger = page.getByRole('button', { name: '打开导航', exact: true });
  await trigger.click();
  await expect(page.getByRole('button', { name: '关闭导航', exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await capture(page, info, 'mobile-menu');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  await trigger.click();
  await page
    .getByRole('button', { name: '关闭导航遮罩', exact: true })
    .click({ position: { x: info.project.use.viewport!.width - 10, y: 400 } });
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page
    .getByRole('dialog', { name: '机构工作台导航' })
    .getByRole('link', { name: '赛事中心', exact: true })
    .click();
  await expect(page).toHaveURL('/events');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  await noOverflow(page);
});

test('机构负责人身份不能覆盖报名资源无审核能力', async ({ page }, info) => {
  const writes = await fixture(page, true);
  await page.goto('/entries/entry-a');
  await expect(page.getByText(/当前账号没有独立审核操作/)).toBeVisible();
  for (const name of ['审核通过', '退回修改', '拒绝报名'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  await capture(page, info, 'registration-no-review-permission');
  expect(writes).toHaveLength(0);
});
