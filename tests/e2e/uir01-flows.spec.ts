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
    } else if (path === '/v1/orgs/org-a/teams') {
      data = ['石鼓青锋队', '沙田青年队', '镇江蓝协'].map((name, index) => ({
        id: `team-${index}`,
        name,
        orgId: 'org-a',
        version: 1,
        members: Array.from({ length: [12, 10, 13][index] }, (_, i) => ({
          id: `member-${index}-${i}`,
          name: `合成球员${i + 1}`,
        })),
        grants: [],
        capabilities: { canManage: false, canInvite: false },
        createdAt: court.createdAt,
        updatedAt: court.createdAt,
      }));
      meta.capabilities = { canCreateTeam: false };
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

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
}

test('B06 球队档案真实搜索与入口', async ({ page }, info) => {
  await fixture(page);
  await page.goto('/teams');
  await expect(page.getByText('石鼓青锋队', { exact: true })).toBeVisible();
  await capture(page, info, 'b06-team-directory');
  await page.getByLabel('搜索球队名称').fill('沙田');
  await expect(page.getByText('石鼓青锋队', { exact: true })).toHaveCount(0);
  await expect(page.getByText('沙田青年队', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '球员档案', exact: true })).toHaveAttribute(
    'href',
    '/players',
  );
  await expect(page.getByRole('link', { name: '服务预约', exact: true })).toHaveAttribute(
    'href',
    '/player-bookings-admin',
  );
  await page.getByLabel('搜索球队名称').fill('不存在球队');
  await expect(page.getByText('没有匹配的球队，请更换名称搜索。')).toBeVisible();
});

test('B09 单选详情与原因门禁', async ({ page }, info) => {
  const writes = await fixture(page);
  await page.goto('/events/event-a/registration');
  await expect(page.getByRole('button', { name: '审核所选报名', exact: true })).toBeDisabled();
  const choice = page.getByRole('radio', { name: '选择石鼓青锋的报名' });
  await expect(choice).toBeVisible();
  if (page.viewportSize()!.width <= 700) {
    const hitbox = await choice.boundingBox();
    expect(hitbox!.width).toBeGreaterThanOrEqual(44);
    expect(hitbox!.height).toBeGreaterThanOrEqual(44);
    // Hit the actual input outside the centered 20px marker, not an inert row.
    await choice.click({ position: { x: 3, y: hitbox!.height / 2 } });
  } else {
    const label = page.locator('.registration-entry-choice').filter({ has: choice });
    const hitbox = await label.boundingBox();
    expect(hitbox!.height).toBeGreaterThanOrEqual(44);
    await label.getByText('石鼓青锋', { exact: true }).click();
  }
  await expect(choice).toBeChecked();
  await capture(page, info, 'b09-selected');
  await page.getByRole('link', { name: '审核所选报名', exact: true }).click();
  await expect(page.getByRole('heading', { name: '石鼓青锋 · 报名名单' })).toBeVisible();
  await expect(
    page
      .getByRole('navigation', { name: '当前赛事工作区' })
      .getByRole('link', { name: '报名审核', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  if (page.viewportSize()!.width <= 700) {
    for (const name of ['审核通过', '退回修改', '拒绝报名']) {
      const metrics = await page
        .getByRole('button', { name, exact: true })
        .evaluate((button, label) => {
          const text = [...button.childNodes].find(
            (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() === label,
          );
          if (!text) throw new Error(`Missing visible action text: ${label}`);
          const range = document.createRange();
          range.selectNodeContents(text);
          return {
            height: button.getBoundingClientRect().height,
            lines: range.getClientRects().length,
            fits: button.scrollWidth <= button.clientWidth,
          };
        }, name);
      expect(metrics.height).toBeGreaterThanOrEqual(44);
      expect(metrics.lines).toBe(1);
      expect(metrics.fits).toBe(true);
    }
  }
  await capture(page, info, 'b09-detail');
  if (page.viewportSize()!.width <= 700) {
    await page.locator('.registration-entry-actions').scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('b09-detail-actions.png') });
  }
  await page.getByRole('button', { name: '拒绝报名', exact: true }).click();
  await expect(page.getByRole('button', { name: '确认拒绝报名', exact: true })).toBeDisabled();
  await page.getByRole('textbox', { name: '审核原因', exact: true }).fill('合成审核原因');
  await expect(page.getByRole('button', { name: '确认拒绝报名', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect(writes).toHaveLength(0);
  await page.getByRole('link', { name: '返回赛事报名', exact: true }).click();
  if (page.viewportSize()!.width <= 700)
    await page.getByRole('button', { name: '筛选', exact: true }).click();
  await page.getByRole('button', { name: '已通过', exact: true }).click();
  await expect(page.getByText('当前筛选下没有报名')).toBeVisible();
  await expect(page.getByRole('button', { name: '审核所选报名', exact: true })).toBeDisabled();
});

test('B02 B10 草稿冲突与发布确认', async ({ page }, info) => {
  const writes = await fixture(page);
  await page.goto('/events/event-a/scheduling');
  await expect(page.getByRole('heading', { name: '按轮安排比赛' })).toBeVisible();
  await capture(page, info, 'b02-draft');
  await page.locator('.uir-allocation-details summary').first().click();
  await expect(page.getByLabel('第1轮第1场 场地')).toBeVisible();
  await page.locator('.uir-allocation-details summary').first().click();
  await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
  await expect(page.getByText('场地时间重叠', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '发布正式赛程', exact: true })).toBeDisabled();
  await capture(page, info, 'b10-conflict');
  await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
  await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
  const confirm = page.getByRole('region', { name: '正式发布确认' });
  await expect(confirm).toContainText('赛程版本 v1（赛事 v11）');
  await expect(confirm).toContainText('否则会消耗本机构会员1届额度');
  await capture(page, info, 'b10-publish-confirm');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect(writes).toHaveLength(0);
  await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
  await page.getByRole('button', { name: '确认发布正式赛程', exact: true }).click();
  await expect(page.getByRole('heading', { name: '正式赛程', exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]?.body).toEqual({ expectedEventVersion: 11, expectedRevisionVersion: 1 });
});

for (const state of ['empty', 'error', 'forbidden', 'loading'] as const) {
  test(`B09 ${state} 状态`, async ({ page }, info) => {
    await fixture(page);
    if (state === 'empty')
      await page.route('**/v1/orgs/org-a/events/event-a/entries*', (route) =>
        route.fulfill({
          json: { data: [], meta: { nextCursor: null, requestId: 'synthetic-empty' } },
        }),
      );
    else if (state === 'loading')
      await page.route('**/v1/orgs/org-a/events/event-a/registration', () => new Promise(() => {}));
    else
      await page.route('**/v1/orgs/org-a/events/event-a/registration', (route) =>
        route.fulfill({
          status: state === 'forbidden' ? 403 : 503,
          json: {
            error: {
              code: state === 'forbidden' ? 'FORBIDDEN' : 'UNAVAILABLE',
              message:
                state === 'forbidden' ? '没有当前赛事访问权限' : '暂时无法读取报名，请稍后重试',
            },
          },
        }),
      );
    await page.goto('/events/event-a/registration');
    await expect(
      page.getByText(
        state === 'empty'
          ? '等待领队提交报名'
          : state === 'loading'
            ? '正在读取最新资料…'
            : state === 'forbidden'
              ? '当前账号没有访问权限'
              : '暂时无法读取',
        { exact: true },
      ),
    ).toBeVisible();
    await capture(page, info, `b09-${state}`);
  });
}

test('B09 提交中不重复写入，409保留原因供核对', async ({ page }, info) => {
  await fixture(page);
  let release: (() => void) | undefined;
  let commands = 0;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/orgs/org-a/entries/entry-a/commands', async (route) => {
    commands += 1;
    await pending;
    await route.fulfill({
      status: 409,
      json: { error: { code: 'VERSION_CONFLICT', message: '名单已由其他审核员更新，请重新核对' } },
    });
  });
  await page.goto('/entries/entry-a');
  await page.getByRole('button', { name: '拒绝报名', exact: true }).click();
  await page.getByRole('textbox', { name: '审核原因', exact: true }).fill('合成版本冲突核验');
  await page.getByRole('button', { name: '确认拒绝报名', exact: true }).click();
  await expect(page.getByText('正在提交本次操作，请勿重复提交。')).toBeVisible();
  await expect(page.getByRole('button', { name: '正在处理…', exact: true })).toBeDisabled();
  await capture(page, info, 'b09-submitting');
  release!();
  await expect(page.getByText('资料版本已变化', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: '审核原因', exact: true })).toHaveValue(
    '合成版本冲突核验',
  );
  await capture(page, info, 'b09-version-conflict');
  expect(commands).toBe(1);
});

test('B10 发布中锁定重复提交并显示服务器结果', async ({ page }, info) => {
  await fixture(page);
  let release: (() => void) | undefined;
  let commands = 0;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/orgs/org-a/schedule-revisions/revision-a/publish', async (route) => {
    commands += 1;
    await pending;
    await route.fulfill({
      status: 409,
      json: { error: { code: 'VERSION_CONFLICT', message: '赛程版本已变化，请重新读取核对' } },
    });
  });
  await page.goto('/events/event-a/scheduling');
  await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
  await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
  await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
  await page.getByRole('button', { name: '确认发布正式赛程', exact: true }).click();
  await expect(page.getByRole('button', { name: '正在发布…', exact: true })).toBeDisabled();
  await expect(page.getByRole('region', { name: '正式发布确认' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await capture(page, info, 'b10-submitting');
  release!();
  await expect(page.getByText('资料版本已变化', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '正式赛程', exact: true })).toHaveCount(0);
  expect(commands).toBe(1);
});
