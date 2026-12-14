import { createRequire, stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
const root =
  process.env.UIR01_ROOT ||
  fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\/$/, '');
const req = createRequire(root + '/package.json');
const { chromium } = req('playwright');
const { expect } = req('@playwright/test');
const source = await fs.readFile(root + '/apps/admin/src/scheduling/test-fixtures.ts', 'utf8');
const { court, revision, overview, currentOverview } = await import(
  'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64')
);
const output = process.env.UIR01_OUT || '/tmp/uir01-independent-browser';
await fs.mkdir(output, { recursive: true });
const vite = spawn(
  'npm',
  [
    'run',
    'dev',
    '--workspace',
    '@small-city-basketball/admin',
    '--',
    '--host',
    '127.0.0.1',
    '--port',
    '4292',
    '--strictPort',
  ],
  {
    cwd: root,
    env: { ...process.env, VITE_DATA_MODE: 'api' },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
let serverLog = '';
vite.stdout.on('data', (d) => (serverLog += d));
vite.stderr.on('data', (d) => (serverLog += d));
const stop = () => {
  try {
    process.kill(-vite.pid, 'SIGTERM');
  } catch {}
};
process.on('exit', stop);
let ready = false;
for (let i = 0; i < 100; i++) {
  try {
    const r = await fetch('http://127.0.0.1:4292');
    if (r.ok) {
      ready = true;
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}
if (!ready) throw new Error('Vite not ready: ' + serverLog);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE || '/tmp/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const results = [];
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
const cap = {
  canEditRoster: false,
  canSubmit: false,
  canWithdraw: false,
  canReview: true,
  canApprove: true,
  canRequestChanges: true,
  canReject: true,
};
const entry = (id, name) => ({
  id,
  orgId: 'org-a',
  eventId: 'event-a',
  teamId: 'team-' + id,
  teamName: name,
  status: 'SUBMITTED',
  version: 4,
  rosterRevisionId: 'roster-' + id,
  lastSubmittedBy: 'independent-submitter',
  latestReviewReason: null,
  rules,
  players: [
    { memberId: id + '-1', name: '合成队员甲', jerseyNo: '7' },
    { memberId: id + '-2', name: '合成队员乙', jerseyNo: '12' },
  ],
  history: [],
  createdAt: court.createdAt,
  updatedAt: court.createdAt,
  capabilities: { ...cap },
});
async function makePage(width, mode) {
  const context = await browser.newContext({
    viewport: { width, height: width === 1440 ? 900 : 844 },
    baseURL: 'http://127.0.0.1:4292',
    isMobile: width < 860,
    hasTouch: width < 860,
  });
  const page = await context.newPage();
  const state = {
    entries: [entry('entry-a', '石鼓青锋'), entry('entry-b', '祥山联队')],
    posts: [],
    receipts: [],
    conflict: false,
    slotClosed: false,
    closeAttempts: 0,
    errors: [],
  };
  let saved = structuredClone(revision);
  saved.fixtures = saved.fixtures.map((f, i) => ({
    ...f,
    courtId: court.id,
    startsAt: `2026-12-01T0${1 + i * 2}:00:00.000Z`,
    endsAt: `2026-12-01T0${2 + i * 2}:00:00.000Z`,
  }));
  const listing = {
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
    listingId: listing.id,
    startsAt: '2099-05-10T11:00:00.000Z',
    endsAt: '2099-05-10T13:00:00.000Z',
    status: 'OPEN',
    version: 2,
  };
  page.on('pageerror', (e) => state.errors.push(e.message));
  await page.route('**/v1/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    const fail = (status, code, message) =>
      route.fulfill({ status, json: { error: { code, message } } });
    let data = [],
      meta = { requestId: 'independent-acceptance', nextCursor: null };
    if (path === '/v1/auth/session')
      data = {
        user: {
          id: 'independent-user',
          email: 'independent@example.test',
          displayName: '独立合成审核员',
        },
        organizations: [{ id: 'org-a', name: '合成篮球机构', role: 'ORG_OWNER' }],
        teamContexts: [],
      };
    else if (path === '/v1/auth/capabilities')
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    else if (path === '/v1/orgs/org-a/events') {
      data = [{ ...overview.event, permissions: { canEditDraft: false } }];
      meta.capabilities = { canCreateEvent: false };
    } else if (path === '/v1/orgs/org-a/events/event-a/registration')
      data = {
        event: overview.event,
        rules,
        freeze: null,
        counts: {
          DRAFT: 0,
          SUBMITTED: 2,
          CHANGES_REQUESTED: 0,
          APPROVED: 0,
          REJECTED: 0,
          WITHDRAWN: 0,
        },
        capabilities: { canManageRules: false, canOpen: false, canClose: false, canFreeze: false },
      };
    else if (path === '/v1/orgs/org-a/events/event-a/entries') data = state.entries;
    else if (/^\/v1\/orgs\/org-a\/entries\/entry-[ab]$/.test(path))
      data = state.entries.find((e) => path.endsWith(e.id));
    else if (/^\/v1\/orgs\/org-a\/entries\/entry-[ab]\/commands$/.test(path)) {
      const body = request.postDataJSON(),
        e = state.entries.find((e) => path.includes('/' + e.id + '/'));
      state.posts.push({ path, body });
      if (mode === 'registration-conflict') {
        e.version = 5;
        e.status = 'APPROVED';
        e.capabilities = {
          ...cap,
          canReview: false,
          canApprove: false,
          canReject: false,
          canRequestChanges: false,
        };
        return fail(409, 'VERSION_CONFLICT', '合成并发：名单已由另一审核员处理');
      }
      e.status = body.type === 'REJECT' ? 'REJECTED' : 'APPROVED';
      e.version++;
      e.capabilities = { ...cap, canApprove: false, canReject: false, canRequestChanges: false };
      data = e;
    } else if (path === '/v1/orgs/org-a/courts') {
      data = [court];
      meta.capabilities = { canCreateCourt: false };
    } else if (path === '/v1/orgs/org-a/events/event-a/scheduling') data = currentOverview(saved);
    else if (path === '/v1/orgs/org-a/schedule-revisions/revision-a') data = saved;
    else if (path === '/v1/orgs/org-a/schedule-revisions/revision-a/validate')
      data = {
        revisionId: saved.id,
        expectedEventVersion: saved.eventVersion,
        expectedRevisionVersion: saved.version,
        valid: true,
        checkedAt: court.createdAt,
        conflicts: [],
      };
    else if (path === '/v1/orgs/org-a/schedule-revisions/revision-a/publish') {
      state.posts.push({ path, body: request.postDataJSON() });
      saved = { ...saved, version: 2, eventVersion: 12 };
      return fail(409, 'VERSION_CONFLICT', '合成并发：赛程版本已更新');
    } else if (path === '/v1/orgs/org-a/local-services')
      data = { listings: [listing], locationEnabled: false, paymentStatus: 'NOT_ENABLED' };
    else if (path === '/v1/orgs/org-a/local-services/listings/' + listing.id)
      data = {
        listing,
        capabilities: listing.capabilities,
        terms: '合成服务条款',
        slots: [
          {
            ...slot,
            status: state.slotClosed ? 'CLOSED' : 'OPEN',
            version: state.slotClosed ? 3 : 2,
          },
        ],
      };
    else if (path === '/v1/orgs/org-a/local-services/bookings') data = { items: [], limit: 200 };
    else if (
      path ===
      '/v1/local-services/listings/' + listing.id + '/slots/' + slot.id + '/close'
    ) {
      const body = request.postDataJSON();
      state.posts.push({ path, body });
      state.closeAttempts++;
      if (state.closeAttempts === 1) return fail(408, 'SYNTHETIC_TIMEOUT', '合成提交超时');
      state.slotClosed = true;
      data = { resourceType: 'LISTING', resourceId: listing.id, slotId: slot.id, version: 3 };
    } else if (path.startsWith('/v1/local-services/receipts/')) {
      state.receipts.push(path.split('/').at(-1));
      return fail(404, 'RESOURCE_NOT_FOUND', '暂未查到原操作');
    } else return fail(404, 'SYNTHETIC_UNCONFIGURED', '未配置合成路径 ' + path);
    await route.fulfill({ json: { data, meta } });
  });
  return { page, context, state };
}
async function shot(page, name) {
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    'page horizontal overflow',
  );
  await page.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' });
}
async function run(name, width, fn) {
  if (process.env.UIR01_ONLY_MENU === '1' && name !== 'mobile-resize-restore') return;
  const { page, context, state } = await makePage(width, name);
  try {
    await fn(page, state);
    assert.deepEqual(state.errors, []);
    results.push({ name, width, pass: true, posts: state.posts, receipts: state.receipts });
    console.log('PASS', name, width);
  } catch (e) {
    await page.screenshot({ path: output + '/FAILED-' + name + '-' + width + '.png' });
    results.push({ name, width, pass: false, error: e.message, posts: state.posts });
    console.log('FAIL', name, width, e.message);
  } finally {
    await context.close();
  }
}
for (const width of [1440, 390, 320, 430]) {
  await run('registration-second-team', width, async (page, state) => {
    await page.goto('/events/event-a/registration');
    await page.getByRole('radio', { name: '选择祥山联队的报名' }).check();
    await page.getByRole('link', { name: '审核所选报名', exact: true }).click();
    await expect(page).toHaveURL(/\/entries\/entry-b$/);
    await page.getByRole('button', { name: '拒绝报名', exact: true }).click();
    const panel = page.getByRole('region', { name: '报名操作确认' });
    await expect(panel).toContainText('祥山联队');
    await page.getByLabel('审核原因', { exact: true }).fill('   ');
    await expect(page.getByRole('button', { name: '确认拒绝报名', exact: true })).toBeDisabled();
    if (process.env.UIR01_GRAY === '1') {
      await expect(page.getByRole('button', { name: '确认拒绝报名', exact: true })).toHaveCSS(
        'background-color',
        'rgb(234, 240, 247)',
      );
      await expect(page.getByRole('button', { name: '确认拒绝报名', exact: true })).toHaveCSS(
        'color',
        'rgb(100, 116, 139)',
      );
      await panel.scrollIntoViewIfNeeded();
      await shot(page, 'second-team-disabled-' + width);
    }
    await page.getByLabel('审核原因', { exact: true }).fill('名单证据需要重新核对');
    await page.getByRole('button', { name: '取消', exact: true }).click();
    assert.equal(state.posts.length, 0);
    await page.getByRole('button', { name: '拒绝报名', exact: true }).click();
    await expect(page.getByLabel('审核原因', { exact: true })).toHaveValue('');
    await page.getByLabel('审核原因', { exact: true }).fill('名单证据需要重新核对');
    await panel.scrollIntoViewIfNeeded();
    await shot(page, 'second-team-confirm-' + width);
    await page.getByRole('button', { name: '确认拒绝报名', exact: true }).click();
    await expect(page.getByText('报名已拒绝', { exact: true })).toBeVisible();
    assert.deepEqual(state.posts, [
      {
        path: '/v1/orgs/org-a/entries/entry-b/commands',
        body: { type: 'REJECT', expectedVersion: 4, reason: '名单证据需要重新核对' },
      },
    ]);
  });
  await run('registration-conflict', width, async (page, state) => {
    await page.goto('/entries/entry-a');
    await page.getByRole('button', { name: '审核通过', exact: true }).click();
    await page.getByRole('button', { name: '确认审核通过', exact: true }).click();
    await expect(page.getByText('合成并发：名单已由另一审核员处理', { exact: true })).toBeVisible();
    await expect(page.getByText('报名已审核通过', { exact: true })).toHaveCount(0);
    assert.equal(state.posts.length, 1);
    const buttons = await page.getByRole('button').allTextContents();
    const reloadName = buttons.find((x) => /重新读取|刷新资料|重新加载/.test(x));
    assert.ok(reloadName, 'conflict reload missing');
    await page.getByRole('button', { name: reloadName.trim(), exact: true }).click();
    await expect(page.getByText(/当前账号没有独立审核操作/)).toBeVisible();
    await expect(page.getByRole('button', { name: '审核通过', exact: true })).toHaveCount(0);
    await expect(page.getByRole('region', { name: '报名操作确认' })).toHaveCount(0);
    await shot(page, 'registration-conflict-reloaded-' + width);
  });
  await run('publish-concurrency', width, async (page, state) => {
    await page.goto('/events/event-a/scheduling');
    await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
    await expect(page.getByText('当前版本检查通过', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
    const panel = page.getByRole('region', { name: '正式发布确认' });
    await expect(panel).toContainText('赛程版本 v1（赛事 v11）');
    await page.getByRole('button', { name: '取消', exact: true }).click();
    assert.equal(state.posts.length, 0);
    await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
    await panel.scrollIntoViewIfNeeded();
    await shot(page, 'publish-confirm-' + width);
    await page.getByRole('button', { name: '确认发布正式赛程', exact: true }).click();
    await expect(page.getByText('合成并发：赛程版本已更新', { exact: true })).toBeVisible();
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole('button', { name: '发布正式赛程', exact: true })).toBeDisabled();
    assert.deepEqual(state.posts, [
      {
        path: '/v1/orgs/org-a/schedule-revisions/revision-a/publish',
        body: { expectedEventVersion: 11, expectedRevisionVersion: 1 },
      },
    ]);
  });
  await run('close-408-404-retry', width, async (page, state) => {
    await page.goto('/yuwang');
    await page.getByRole('button', { name: '关闭此时段', exact: true }).click();
    const confirm = page.getByRole('button', { name: '确认关闭时段', exact: true });
    await page.getByLabel('我已核对关联预约及约赛的取消影响').check();
    await expect(confirm).toBeDisabled();
    if (process.env.UIR01_GRAY === '1') {
      await expect(confirm).toHaveCSS('background-color', 'rgb(234, 240, 247)');
      await expect(confirm).toHaveCSS('color', 'rgb(100, 116, 139)');
      await confirm.scrollIntoViewIfNeeded();
      await shot(page, 'close-disabled-' + width);
    }
    await page.getByLabel('关闭原因', { exact: true }).selectOption('场地暂不可用');
    await expect(confirm).toBeEnabled();
    await page.getByRole('button', { name: '保留时段', exact: true }).click();
    assert.equal(state.posts.length, 0);
    await page.getByRole('button', { name: '关闭此时段', exact: true }).click();
    await expect(page.getByLabel('关闭原因', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('我已核对关联预约及约赛的取消影响')).not.toBeChecked();
    await page.getByLabel('关闭原因', { exact: true }).selectOption('运营安排调整');
    await page.getByLabel('我已核对关联预约及约赛的取消影响').check();
    await confirm.scrollIntoViewIfNeeded();
    await shot(page, 'close-confirm-' + width);
    await confirm.click();
    await expect(
      page.getByText('操作结果尚未确认，请先核对原结果，勿重复建立新操作。', { exact: true }),
    ).toBeVisible();
    const id = state.posts[0].body.commandId;
    assert.equal(state.posts.length, 1);
    await page.reload();
    await expect(page.getByRole('region', { name: '原操作核对' })).toContainText(id);
    await expect(page.getByRole('button', { name: '使用原编号重试', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '核对原结果', exact: true }).click();
    await expect(page.getByRole('button', { name: '使用原编号重试', exact: true })).toBeVisible();
    assert.deepEqual(state.receipts, [id]);
    assert.equal(state.posts.length, 1);
    await shot(page, 'close-receipt-not-found-' + width);
    await page.getByRole('button', { name: '使用原编号重试', exact: true }).click();
    await expect(
      page.getByText('操作已确认，已重新读取场地与预约资料。', { exact: true }),
    ).toBeVisible();
    assert.equal(state.posts.length, 2);
    assert.deepEqual(state.posts[1], state.posts[0]);
    await expect(page.getByRole('button', { name: '关闭此时段', exact: true })).toHaveCount(0);
  });
  if (width < 860)
    await run('mobile-resize-restore', width, async (page, state) => {
      await page.goto('/entries/entry-a');
      await page.evaluate(() => (document.body.style.overflow = 'auto'));
      await page.getByRole('button', { name: '打开导航', exact: true }).click();
      assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden');
      await expect
        .poll(() =>
          page
            .getByRole('dialog', { name: '机构工作台导航' })
            .evaluate((el) => Math.round(el.getBoundingClientRect().left)),
        )
        .toBe(0);
      await shot(page, 'drawer-' + width);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByRole('dialog', { name: '机构工作台导航' })).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('auto');
      if (process.env.UIR01_NO_FOCUS_FRAME === '1')
        await page.evaluate(() => {
          window.requestAnimationFrame = () => 0;
        });
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole('button', { name: '打开导航', exact: true }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: '打开导航', exact: true })).toBeFocused();
      await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('auto');
      assert.equal(state.posts.length, 0);
    });
}
await browser.close();
await fs.writeFile(
  output + '/results.json',
  JSON.stringify(
    {
      head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
      workingTree: execFileSync('git', ['status', '--short'], {
        cwd: root,
        encoding: 'utf8',
      }).trim(),
      sourceBlobs: Object.fromEntries(
        [
          'apps/admin/src/App.tsx',
          'apps/admin/src/registration/registration.css',
          'apps/admin/src/yuwang/yuwang.css',
        ].map((path) => [
          path,
          execFileSync('git', ['hash-object', path], { cwd: root, encoding: 'utf8' }).trim(),
        ]),
      ),
      environment: 'Chromium158; synthetic API; local Vite4292',
      results,
    },
    null,
    2,
  ),
);
stop();
if (results.some((r) => !r.pass)) process.exitCode = 1;
