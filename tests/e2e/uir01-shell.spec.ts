import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import type { LocalBookingData, ScoringMatchSummary } from '@small-city-basketball/contracts';
const booking: LocalBookingData = {
  id: 'booking-a',
  listingId: 'court-listing-a',
  slotId: 'slot-a',
  status: 'CONFIRMED',
  version: 2,
  startsAt: '2099-05-10T11:00:00.000Z',
  endsAt: '2099-05-10T13:00:00.000Z',
  holdExpiresAt: null,
  title: '合成甲馆',
  kind: 'COURT',
  address: '合成机构甲场地',
  location: null,
  terms: '合成预约条款',
  reason: null,
  change: null,
  paymentStatus: 'NOT_ENABLED',
  canActAs: 'ADMIN',
};

test.skip(process.env.SCB_UIR01_SHELL_E2E !== '1', 'Isolated API-mode UIR01 shell harness.');
const now = '2026-12-03T08:00:00.000Z';
async function fixture(
  page: Page,
  state: 'ready' | 'empty' | 'error' | 'loading' | 'restricted' = 'ready',
) {
  await page.clock.setFixedTime(new Date(now));
  const events =
    state === 'empty'
      ? []
      : [
          {
            id: 'event-a',
            name: '青锋杯',
            startDate: '2026-12-01',
            endDate: '2026-12-09',
            timezone: 'Asia/Shanghai',
            venueName: '石鼓文化体育中心',
            format: 'ROUND_ROBIN',
            status: 'RUNNING',
            version: 1,
            createdAt: now,
            updatedAt: now,
            permissions: { canEditDraft: false },
          },
          {
            id: 'event-b',
            name: '周末联赛',
            startDate: '2026-12-01',
            endDate: '2026-12-09',
            timezone: 'Asia/Shanghai',
            venueName: '石鼓文化体育中心',
            format: 'ROUND_ROBIN',
            status: 'RUNNING',
            version: 1,
            createdAt: now,
            updatedAt: now,
            permissions: { canEditDraft: false },
          },
        ];
  const matches =
    state === 'empty'
      ? []
      : [
          {
            matchId: 'match-a',
            eventId: 'event-a',
            eventName: '青锋杯',
            homeTeamName: '石鼓青锋',
            awayTeamName: '沙田青年',
            courtName: '石鼓文化体育中心',
            startsAt: '2026-12-03T11:30:00.000Z',
            status: 'SCHEDULED',
            version: 1,
            score: null,
          },
          {
            matchId: 'match-b',
            eventId: 'event-b',
            eventName: '周末联赛',
            homeTeamName: '镇江篮协',
            awayTeamName: '高州长青',
            courtName: '石鼓文化体育中心',
            startsAt: '2026-12-03T12:15:00.000Z',
            status: 'SCHEDULED',
            version: 1,
            score: null,
          },
          ...['c', 'd'].map((id) => ({
            matchId: `match-${id}`,
            eventId: 'event-b',
            eventName: '周末联赛',
            homeTeamName: '合成甲队',
            awayTeamName: '合成乙队',
            courtName: '石鼓文化体育中心',
            startsAt: '2026-12-02T12:15:00.000Z',
            status: 'PENDING_CONFIRMATION',
            version: 2,
            score: { home: 12, away: 14 },
          })),
        ];
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown;
    if (path === '/v1/auth/session')
      data = {
        user: { id: 'user-a', email: 'uir01@example.test', displayName: '英群' },
        platformOperator: state !== 'restricted',
        organizations: [
          {
            id: 'org-a',
            name: '石鼓篮球',
            role: state === 'restricted' ? 'REVIEWER' : 'ORG_OWNER',
          },
        ],
        teamContexts: [],
      };
    else if (path === '/v1/auth/capabilities')
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    else if (path === '/v1/orgs/org-a/fan-media/library')
      data = { role: 'admin', items: [], nextCursor: null };
    else if (path === '/v1/orgs/org-a/fan-media/projects')
      data = { projects: [{ id: 'project-a', version: 1, name: '剪辑验收', shots: [] }] };
    else if (path === '/v1/orgs/org-a/fan-media/workbench')
      data = { packs: [], events: [], downloads: [] };
    else if (path === '/v1/orgs/org-a/fan-media/intake')
      data = { receivesHere: true, canEdit: false };
    else if (path === '/v1/orgs/org-a/events') {
      if (state === 'loading') return;
      if (state === 'error') {
        await route.fulfill({
          status: 503,
          json: { error: { code: 'UNAVAILABLE', message: '隔离用例：服务读取失败' } },
        });
        return;
      }
      data = events;
    } else if (/\/events\/event-[ab]\/registration$/.test(path))
      data = {
        event: events[path.includes('event-a') ? 0 : 1],
        rules: null,
        freeze: null,
        counts: {
          DRAFT: 0,
          SUBMITTED: path.includes('event-a') ? 3 : 0,
          APPROVED: 0,
          CHANGES_REQUESTED: 0,
          REJECTED: 0,
          WITHDRAWN: 0,
        },
        capabilities: { canManageRules: false, canOpen: false, canClose: false, canFreeze: false },
      };
    else if (path === '/v1/orgs/org-a/scoring-matches') data = matches;
    else if (path === '/v1/orgs/org-a/local-services/bookings')
      data = {
        items:
          state === 'empty'
            ? []
            : [
                {
                  ...booking,
                  title: '石鼓文化体育中心晚场',
                  startsAt: '2026-12-03T12:00:00.000Z',
                  endsAt: '2026-12-03T14:00:00.000Z',
                },
              ],
        limit: 200,
      };
    else {
      await route.fulfill({
        status: 404,
        json: { error: { code: 'HARNESS_NOT_FOUND', message: `未配置合成接口 ${path}` } },
      });
      return;
    }
    await route.fulfill({
      json: {
        data,
        meta: {
          requestId: 'synthetic-shell-review',
          nextCursor: null,
          capabilities: { canCreateEvent: state !== 'restricted' },
        },
      },
    });
  });
}
async function adjudicationFixture(page: Page) {
  await fixture(page);
  const match = (matchId: string, status: ScoringMatchSummary['status']): ScoringMatchSummary => ({
    matchId,
    eventId: 'event-a',
    eventName: '合成裁定赛事',
    homeTeamName: `${matchId}主队`,
    awayTeamName: `${matchId}客队`,
    courtName: '合成裁定球场',
    startsAt: '2026-12-03T09:00:00.000Z',
    status,
    version: 2,
    score: null,
  });
  const matches: ScoringMatchSummary[] = [
    match('normal-scheduled', 'SCHEDULED'),
    match('normal-pending', 'PENDING_CONFIRMATION'),
    { ...match('approved-forfeit', 'SCHEDULED'), adjudication: { kind: 'FORFEIT' } },
    { ...match('cancelled-scheduled', 'SCHEDULED'), adjudication: { kind: 'CANCELLED' } },
    { ...match('cancelled-ready', 'READY'), adjudication: { kind: 'CANCELLED' } },
    // Defensive presentation cases: the DTO decoder accepts these independent
    // fields, although the current server rejects adjudications after starting.
    { ...match('cancelled-pending', 'PENDING_CONFIRMATION'), adjudication: { kind: 'CANCELLED' } },
    { ...match('forfeit-pending', 'PENDING_CONFIRMATION'), adjudication: { kind: 'FORFEIT' } },
  ];
  await page.route('**/v1/orgs/org-a/scoring-matches**', async (route) => {
    await route.fulfill({
      json: {
        data: matches,
        meta: { requestId: 'synthetic-adjudication-review', nextCursor: null },
      },
    });
  });
}

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('700 28px "SCB UI SC"'))).toBe(true);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: 'disabled' });
}
test('B01 裁定赛程四宽可见性与待确认边界', async ({ page }, info) => {
  await adjudicationFixture(page);
  await page.goto('/');
  await expect(page.getByLabel('待确认赛果：1')).toBeVisible();
  const pendingDetail = page.getByText('1 场比赛等待赛果确认', { exact: true });
  // Mobile B01 keeps the metric visible and omits the desktop priority list.
  if (page.viewportSize()!.width <= 860) await expect(pendingDetail).toBeHidden();
  else await expect(pendingDetail).toBeVisible();
  const today = page.locator('.uir-today');
  await expect(today.locator('.uir-match-row')).toHaveCount(4);
  await expect(today.getByRole('link', { name: '进入记分', exact: true })).toHaveAttribute(
    'href',
    '/matches/normal-scheduled/scoring',
  );
  await expect(today.getByRole('link', { name: '确认赛果', exact: true })).toHaveAttribute(
    'href',
    '/matches/normal-pending/scoring',
  );
  for (const id of ['cancelled-scheduled', 'cancelled-ready', 'cancelled-pending']) {
    await expect(today.getByText(`${id}主队 VS ${id}客队`, { exact: true })).toHaveCount(0);
    await expect(page.locator(`a[href="/matches/${id}/scoring"]`)).toHaveCount(0);
  }
  const forfeit = today.locator('.uir-match-row').filter({ hasText: 'approved-forfeit主队' });
  const decisionLink = forfeit.getByRole('link', { name: '查看弃权裁定', exact: true });
  await decisionLink.scrollIntoViewIfNeeded();
  await expect(decisionLink).toBeVisible();
  await expect(decisionLink).toBeInViewport();
  await expect(decisionLink).toHaveAttribute('href', '/matches/approved-forfeit/scoring');
  await expect(forfeit.getByRole('link', { name: '进入记分', exact: true })).toHaveCount(0);
  if (page.viewportSize()!.width <= 860)
    await expect(forfeit.locator(':scope > span').nth(1)).toBeHidden();
  else await expect(forfeit.getByText('合成裁定球场 · 弃权裁定', { exact: true })).toBeVisible();
  await expect(today.getByRole('link', { name: '查看弃权裁定', exact: true })).toHaveCount(2);
  await capture(page, info, 'dashboard-adjudication-visible');
  await page.screenshot({
    path: info.outputPath('dashboard-adjudication-full.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('素材库沿用工作台导航，专注模式退出后恢复相同菜单', async ({ page }, info) => {
  await fixture(page);
  await page.goto('/');
  const mobile = page.viewportSize()!.width <= 860;
  const sidebar = page.locator('#workspace-navigation');
  const nav = sidebar.getByRole('navigation', { name: '主要导航' });
  const library = nav.getByRole('link', { name: '素材库', exact: true });
  const openMenu = async () => {
    if (mobile) await page.getByRole('button', { name: '打开导航' }).click();
    await expect.poll(async () => (await sidebar.boundingBox())?.x).toBe(0);
  };
  await openMenu();
  await expect(library).toBeVisible();
  const dimensions = async () => [
    (await sidebar.boundingBox())!.width,
    (await library.boundingBox())!.width,
    (await library.boundingBox())!.height,
  ];
  const standard = await dimensions();
  await library.click();
  await expect(page.getByTestId('fan-workbench')).toBeVisible();
  await expect(page.getByRole('combobox', { name: '切换项目' })).toHaveValue('project-a');
  if (!mobile) {
    await sidebar.locator('.sidebar-bottom').hover();
    expect(await dimensions()).toEqual(standard);
  }
  await page.getByRole('button', { name: '专注模式' }).click();
  await expect(sidebar).toBeHidden();
  await page.getByRole('button', { name: '退出专注' }).click();
  await openMenu();
  await expect(library).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link')).toHaveCount(8);
  expect(await dimensions()).toEqual(standard);
  await expect(sidebar.locator('.sidebar-brand svg, nav svg')).toHaveCount(0);
  if (!mobile) {
    await expect(sidebar.getByText('管理工作台', { exact: true })).toBeVisible();
    expect((await page.getByTestId('fan-workbench').boundingBox())!.x).toBe(standard[0]);
  }
  await capture(page, info, 'library-navigation');
  await nav.getByRole('link', { name: '工作台', exact: true }).click();
  await expect(page.getByLabel('待审核报名：3')).toBeVisible();
});

test('B01/B07真实接口合同的合成数据布局、B04入口与B12键盘闭环', async ({ page }, info) => {
  await fixture(page);
  await page.goto('/');
  for (const font of ['scb-ui-regular.woff2', 'scb-ui-bold.woff2']) {
    const response = await page.request.get(`/fonts/${font}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('font');
  }
  await expect(page.getByLabel('待审核报名：3')).toBeVisible();
  await expect(page.getByLabel('待确认赛果：2')).toBeVisible();
  await expect(page.getByText('石鼓青锋 VS 沙田青年', { exact: true })).toBeVisible();
  await capture(page, info, 'dashboard-ready');
  if (page.viewportSize()!.width === 1440) {
    expect((await page.locator('.sidebar').boundingBox())!.width).toBe(224);
    expect((await page.locator('.topbar').boundingBox())!.height).toBe(72);
    expect((await page.locator('.main-content').boundingBox())!.x).toBe(224);
    await expect(page.getByRole('navigation', { name: '主要导航' }).getByRole('link')).toHaveCount(
      8,
    );
  } else {
    const trigger = page.getByRole('button', { name: '打开导航' });
    await trigger.click();
    const drawer = page.getByRole('dialog', { name: '机构工作台导航' });
    await expect(drawer).toBeVisible();
    await expect(page.getByRole('button', { name: '关闭导航', exact: true })).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(0);
    await capture(page, info, 'drawer-ready');
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('link', { name: /账号与安全/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: '关闭导航', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
    await trigger.click();
    await page
      .getByRole('button', { name: '关闭导航遮罩' })
      .click({ position: { x: page.viewportSize()!.width - 5, y: 200 } });
    await expect(trigger).toBeFocused();
    await trigger.click();
  }
  await page
    .getByRole('navigation', { name: '主要导航' })
    .getByRole('link', { name: '系统管理', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: '系统管理与扩展功能' })).toBeVisible();
  await expect(page.getByRole('link', { name: '对象存储', exact: true })).toHaveAttribute(
    'href',
    '/system/storage',
  );
  await expect(page.getByRole('link', { name: '定位与地图', exact: true })).toHaveAttribute(
    'href',
    '/system/location',
  );
  await expect(page.getByRole('link', { name: '跨城调度', exact: true })).toHaveAttribute(
    'href',
    '/dispatch',
  );
  await capture(page, info, 'system-hub');
});
for (const state of ['empty', 'error', 'loading', 'restricted'] as const)
  test(`工作台 ${state} 状态`, async ({ page }, info) => {
    await fixture(page, state);
    await page.goto('/');
    if (state === 'empty') await expect(page.getByLabel('待审核报名：0')).toBeVisible();
    if (state === 'error') {
      await expect(page.getByRole('alert')).toContainText('服务读取失败');
      await expect(page.getByRole('button', { name: '重新加载', exact: true })).toBeVisible();
    }
    if (state === 'loading') await expect(page.getByRole('status')).toContainText('正在读取工作台');
    if (state === 'restricted') {
      await expect(page.getByLabel('待审核报名：3')).toBeVisible();
      await expect(page.getByRole('link', { name: '创建赛事', exact: true })).toHaveCount(0);
      await page.goto('/system');
      await expect(page.getByText('当前账号没有平台配置权限')).toBeVisible();
      await expect(page.getByRole('link', { name: '对象存储', exact: true })).toHaveCount(0);
    }
    await capture(page, info, `dashboard-${state}`);
  });

test('FANUI12 按比赛日筛选、播放、批量选择和回收站确认', async ({ page }, info) => {
  await fixture(page);
  // Isolated playback fixture. No real uploads, COS requests or production mutations.
  const video = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:rate=10:duration=2',
    '-c:v',
    'libvpx',
    '-threads',
    '1',
    '-deadline',
    'realtime',
    '-f',
    'webm',
    'pipe:1',
  ]);
  const day = '2026-12-31';
  const items = ['突破上篮', '三分远投', '快攻反击', '开幕式现场', '赛前动员', '全场视角'].map(
    (name, i) => ({
      id: String(i),
      filename: name + '.mp4',
      archiveName: name + '.mp4',
      day,
      basis: 'capture',
      pending: i === 3,
      duplicate: false,
      inUse: i === 2,
      archiveEventId: 'event-a',
      archiveMatchId: i === 3 ? null : i < 3 ? 'm1' : 'm2',
      tags: [],
      kind: 'video',
      uploadedAt: '2027-01-01T01:12Z',
      capturedAt: new Date(Date.parse('2026-12-31T11:36Z') + i * 600000).toISOString(),
      contributorName: ['阿杰', '小林', '阿强', '小陈', '晓东', '大伟'][i],
      source: 'DIRECT',
      status: i === 3 ? 'pending_review' : 'accepted',
      cosStored: true,
      canReview: true,
      width: 1920,
      height: 1080,
      durationMs: 2000,
      byteLength: video.length,
      contentType: 'video/webm',
      homeTeamName: i < 3 ? '黄坡' : i > 3 ? '泗水' : '',
      awayTeamName: i < 3 ? '金塘' : i > 3 ? '青锋' : '',
      canDownloadForEditing: true,
    }),
  );
  const writes: unknown[] = [];
  await page.route('**/fan-media/**', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      path = u.pathname.split('/').at(-1);
    const ok = (data: unknown) => route.fulfill({ json: { data, meta: { requestId: 'fanui12' } } });
    if (path === 'workbench')
      return ok({ archiveEnabled: true, events: [], downloads: [], packs: [] });
    if (path === 'preview' || path === 'preview-proxy')
      return route.fulfill({ body: video, contentType: 'video/webm' });
    if (path === 'trash' && req.method() === 'POST') {
      writes.push(req.postDataJSON());
      return ok({ action: 'trash', count: 2 });
    }
    if (path === 'trash') return ok({ items: [], total: 0 });
    if (path !== 'archive') return route.fallback();
    const author = u.searchParams.get('contributor');
    const rows = author ? items.filter((a) => a.id === author) : items;
    return ok({
      items: rows,
      total: rows.length,
      day,
      globalPending: 1,
      counts: { all: 6, pending: 1, review: 1, duplicate: 0, accepted: 5, trash: 0 },
      days: [{ day, count: 6, videos: 6, matches: 2 }],
      events: [{ id: 'event-a', name: '第三届石鼓镇渔网杯' }],
      teams: ['黄坡', '金塘', '泗水', '青锋'],
      matches: [
        {
          id: 'm1',
          eventId: 'event-a',
          day,
          home: '黄坡',
          away: '金塘',
          startsAt: '2026-12-31T11:30Z',
        },
      ],
      contributors: items.map((a) => ({ id: a.id, name: a.contributorName })),
    });
  });
  await page.goto('/fan-library');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const select = (name: string) =>
    page.getByRole('checkbox', { name: '选择 ' + name + '.mp4', exact: true });
  await expect(button('比赛日归档')).toHaveAttribute('aria-pressed', 'true');
  await expect(select('突破上篮')).toBeVisible();
  const player = page.getByLabel('原片预览').locator('video');
  await expect
    .poll(() => player.evaluate((el: HTMLVideoElement) => el.readyState))
    .toBeGreaterThanOrEqual(1);
  await player.evaluate(async (el: HTMLVideoElement) => {
    el.muted = true;
    await el.play();
  });
  await expect
    .poll(() => player.evaluate((el: HTMLVideoElement) => el.currentTime))
    .toBeGreaterThan(0);
  await player.evaluate((el: HTMLVideoElement) => el.pause());
  await select('突破上篮').check();
  await select('三分远投').check();
  await expect(button('批量下载原片')).toBeEnabled();
  await capture(page, info, 'fanui12-archive');
  const choose = async (name: string, value: string) => {
    const request = page.waitForRequest(
      (req) =>
        req.url().includes('/fan-media/archive?') &&
        Array.from(new URL(req.url()).searchParams.values()).includes(value),
    );
    await page.getByRole('combobox', { name }).selectOption(value);
    await request;
  };
  await choose('筛选球队', '黄坡');
  await expect(select('突破上篮')).not.toBeChecked();
  await choose('筛选场次', 'm1');
  await choose('筛选投稿人', '1');
  await expect(select('突破上篮')).toHaveCount(0);
  await expect(select('三分远投')).toBeVisible();
  await button('素材管理').click();
  await select('突破上篮').check();
  await select('三分远投').check();
  await button('移入回收站').click();
  const modal = page.getByRole('dialog', { name: '移入回收站' });
  await expect(modal.getByText(/保留 30 天/)).toBeVisible();
  await expect(button('确认移入')).toBeDisabled();
  await modal.getByRole('combobox', { name: '移入原因' }).selectOption('重复投稿');
  await capture(page, info, 'fanui12-trash');
  await modal.getByText('取消', { exact: true }).click();
  expect(writes).toHaveLength(0);
  await button('移入回收站').click();
  await modal.getByRole('combobox', { name: '移入原因' }).selectOption('重复投稿');
  await button('确认移入').click();
  await expect(modal).toHaveCount(0);
  expect(writes).toEqual([{ action: 'trash', ids: ['0', '1'], reason: '重复投稿' }]);
  await page.goto('about:blank');
});
