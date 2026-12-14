import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';

test.skip(
  process.env.SCB_POSTER_STUDIO_E2E !== '1',
  'Uses the isolated API-mode poster UI config.',
);

async function syntheticSession(page: Page, operator = true, role = 'ORG_OWNER') {
  const requests: { path: string; method: string }[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as Window & { copiedPoster?: string }).copiedPoster = value;
        },
      },
    });
  });
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    requests.push({ path, method: route.request().method() });
    if (path === '/v1/platform/poster-studio/images') {
      await route.fulfill({ json: { configured: false, size: '1152x2048' } });
      return;
    }
    let data: unknown = [];
    if (path === '/v1/auth/session')
      data = {
        user: {
          id: 'poster-ui-synthetic-user',
          email: 'poster-ui@example.test',
          displayName: '合成验收管理员',
        },
        organizations: [
          { id: 'poster-ui-org-a', name: '合成机构甲', role },
          { id: 'poster-ui-org-b', name: '合成机构乙', role: 'ORG_ADMIN' },
        ],
        teamContexts: [],
        ...(operator ? { platformOperator: true } : {}),
      };
    if (path === '/v1/auth/capabilities')
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    await route.fulfill({ json: { data, meta: { requestId: 'poster-ui-synthetic' } } });
  });
  return requests;
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
}

async function selectOrganization(page: Page, id: string) {
  if (await page.getByRole('button', { name: '打开导航', exact: true }).isVisible()) {
    await page.getByRole('button', { name: '打开导航', exact: true }).click();
  }
  await page.getByLabel('切换机构').selectOption(id);
  if (await page.getByRole('button', { name: '关闭导航', exact: true }).isVisible()) {
    await page.getByRole('button', { name: '关闭导航', exact: true }).click();
  }
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({
    path: testInfo.outputPath(`${name}.png`),
    fullPage: false,
    animations: 'disabled',
  });
}

async function editorSection(page: Page, name: '内容' | '样式与素材' | '输出') {
  const back = page.getByRole('button', { name: '返回编辑', exact: true });
  if (await back.isVisible()) await back.click();
  await page
    .getByRole('navigation', { name: '编辑区段' })
    .getByRole('button', { name, exact: true })
    .click();
}

test('海报编辑、下拉弹层、预览与提示词；无密钥不生成图片', async ({ page }, testInfo) => {
  const requests = await syntheticSession(page);
  const pageErrors: string[] = [];
  const isMobile = page.viewportSize()!.width < 700;
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('summary').filter({ hasText: '草稿操作' }).click();
  await expect(page.getByRole('button', { name: '清空草稿', exact: true })).toBeEnabled();
  await page.locator('summary').filter({ hasText: '草稿操作' }).click();
  await noOverflow(page);
  const templateControl = page.getByRole('button', { name: '更换模板', exact: true });
  const templateBounds = await templateControl.boundingBox();
  expect(templateBounds!.x).toBeGreaterThanOrEqual(0);
  await expect(page.getByLabel('球队名称 *', { exact: true })).toHaveCount(2);
  await capture(page, testInfo, 'poster-entry');
  await editorSection(page, '样式与素材');
  await page.getByRole('combobox', { name: '场景氛围' }).click();
  const custom = page.getByRole('option', { name: '自定义节日／假期' });
  await expect(custom).toBeVisible();
  expect(await custom.evaluate((element) => Boolean(element.closest('.scb-poster-studio')))).toBe(
    true,
  );
  await custom.click();
  await page.getByLabel('节日／假期名称').fill('社区篮球节');
  await editorSection(page, '内容');
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('合成青锋队');
  await page.getByLabel('比赛日期 *', { exact: true }).fill('2027-10-20');
  await editorSection(page, '输出');
  await page.getByRole('button', { name: '生成提示词', exact: true }).click();
  await expect(page.getByLabel('生成的图片海报提示词')).toHaveValue(/合成青锋队/);
  await expect(page.getByLabel('生成的 Remotion 视频提示词')).toHaveValue(/合成青锋队/);
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  await expect(page.getByRole('button', { name: '图片已复制 ✓', exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => (window as Window & { copiedPoster?: string }).copiedPoster),
  ).toContain('合成青锋队');
  await expect(page.getByRole('button', { name: '一键生成海报', exact: true })).toBeDisabled();
  expect(
    requests.filter(
      (request) => request.path.includes('poster-studio') && request.method === 'POST',
    ),
  ).toHaveLength(0);
  await editorSection(page, '内容');
  if (isMobile) {
    await page
      .locator('.scbp-mobile-dock')
      .getByRole('button', { name: '核对预览', exact: true })
      .click();
  }
  await page.getByLabel('结构预览').scrollIntoViewIfNeeded();
  await expect(page.getByLabel('结构预览')).toContainText('合成青锋队');
  await noOverflow(page);
  await capture(page, testInfo, 'poster-preview');
  await editorSection(page, '内容');
  await page.locator('summary').filter({ hasText: '草稿操作' }).click();
  await page.getByRole('button', { name: '清空草稿', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: '保留草稿', exact: true }).click();
  await expect(page.getByLabel('球队名称 *', { exact: true }).first()).toHaveValue('合成青锋队');
  expect(pageErrors).toEqual([]);
});

test('机构切换与刷新隔离草稿；机构负责人不检查付费服务', async ({ page }) => {
  const requests = await syntheticSession(page, false);
  await page.goto('/posters');
  const team = page.getByLabel('球队名称 *', { exact: true }).first();
  await expect(team).toHaveValue('青锋队');
  await team.fill('甲机构专属队');
  await expect(page.getByLabel('本机草稿')).toContainText('已保存到本设备');
  await selectOrganization(page, 'poster-ui-org-b');
  await expect(team).toHaveValue('青锋队');
  await team.fill('乙机构专属队');
  await expect(page.getByLabel('本机草稿')).toContainText('已保存到本设备');
  await selectOrganization(page, 'poster-ui-org-a');
  await expect(team).toHaveValue('甲机构专属队');
  await page.reload();
  await expect(team).toHaveValue('甲机构专属队');
  expect(requests.filter((request) => request.path.includes('poster-studio'))).toHaveLength(0);
  await noOverflow(page);
});

test('排赛随机分配、备份导出、抽签揭晓和返回海报', async ({ page }, testInfo) => {
  const requests = await syntheticSession(page, false);
  await page.goto('/posters');
  await page
    .getByRole('navigation', { name: '工作台导航' })
    .getByRole('link', { name: /赛程|赛事/ })
    .click();
  await expect(page.getByRole('heading', { name: '赛程预演', exact: true })).toBeVisible();
  await page.getByLabel('赛事名称', { exact: true }).fill('合成篮球邀请赛');
  await page.getByRole('button', { name: '球队与分组', exact: true }).click();
  await expect(page.getByLabel('参赛球队')).toBeEditable();
  await page.getByRole('button', { name: '生成完整赛程' }).click();
  await noOverflow(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await capture(page, testInfo, 'tournament-entry');
  await page.getByRole('button', { name: '随机分配场次', exact: true }).click();
  await expect(page.getByText(/随机分配与隔日安排已一起完成/)).toBeVisible();
  await page.evaluate(() => {
    const original = window.open;
    window.open = (...args: Parameters<typeof window.open>) => {
      const popup = original.apply(window, args);
      if (popup)
        popup.print = () => {
          popup.document.documentElement.dataset.posterPrintInvoked = 'true';
        };
      return popup;
    };
  });
  await page.locator('summary').filter({ hasText: '导出与备份' }).click();
  const popupEvent = page.waitForEvent('popup');
  await page.getByRole('button', { name: '打印 / 另存 PDF', exact: true }).click();
  const printPage = await popupEvent;
  await expect(printPage.locator('html')).toHaveAttribute('data-poster-print-invoked', 'true');
  await expect(
    printPage.getByRole('heading', { name: '合成篮球邀请赛', exact: true }),
  ).toBeVisible();
  await expect(printPage.locator('table tbody tr')).toHaveCount(16);
  await expect(printPage.locator('.sidebar')).toHaveCount(0);
  expect(await printPage.evaluate(() => window.opener)).toBeNull();
  await printPage.close();
  await expect(page.getByRole('button', { name: '打印 / 另存 PDF', exact: true })).toBeVisible();
  await noOverflow(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出赛事备份 JSON', exact: true }).click();
  expect((await download).suggestedFilename()).toContain('赛事备份.json');
  await page.getByRole('link', { name: '抽签舞台', exact: true }).click();
  await page.getByRole('button', { name: '揭晓舞台', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: '抽签舞台', exact: true, level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: '确认名单，开始抽签', exact: true }).click();
  await page.getByRole('checkbox', { name: '名单及规则已公开确认，锁定后不临时换队' }).check();
  await page.getByRole('button', { name: '确认锁定并开始', exact: true }).click();
  await page.getByRole('button', { name: '抽下一队', exact: true }).click();
  await noOverflow(page);
  await expect(page.getByText('第 1 支揭晓', { exact: true })).toBeVisible();
  await page
    .getByLabel('抽签舞台')
    .evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await capture(page, testInfo, 'draw-reveal');
  await page.getByRole('button', { name: '一键揭晓', exact: true }).click();
  await page.getByRole('button', { name: '结果与历史', exact: true }).click();
  const imageDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: '下载结果图片', exact: true }).click();
  const image = await imageDownload;
  expect(image.suggestedFilename()).toMatch(/\.png$/);
  const stream = await image.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const png = Buffer.concat(chunks);
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const decoded = await page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    return { width: bitmap.width, height: bitmap.height };
  }, png.toString('base64'));
  expect(decoded.width).toBeGreaterThan(0);
  expect(decoded.height).toBeGreaterThan(0);
  await page
    .getByRole('navigation', { name: '工作台导航' })
    .getByRole('link', { name: '海报制作', exact: true })
    .click();
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  expect(requests.some((request) => request.method !== 'GET')).toBe(false);
});

test('PS-R2: 移动端390底部停靠栏显示和交互', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'poster-mobile', 'Mobile viewport only');
  await syntheticSession(page);
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  const dock = page.locator('.scbp-mobile-dock');
  await expect(dock).toBeVisible();
  const outputBtn = dock.getByRole('button', { name: '输出', exact: true });
  const reviewBtn = dock.getByRole('button', { name: '核对预览', exact: true });
  await expect(outputBtn).toBeVisible();
  await expect(reviewBtn).toBeVisible();
  const dockBox = await dock.boundingBox();
  expect(dockBox).not.toBeNull();
  expect(dockBox!.height).toBeGreaterThanOrEqual(70);
  expect(dockBox!.height).toBeLessThanOrEqual(100);
  await noOverflow(page);
  await reviewBtn.click();
  await expect(page.getByLabel('结构预览')).toBeVisible();
  await capture(page, testInfo, 'mobile-dock-review');
});

test('PS-R2: 桌面端提示词生成和复制功能', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'poster-mobile', 'Desktop viewport only');
  await syntheticSession(page);
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await editorSection(page, '输出');
  await page.getByRole('button', { name: '生成提示词', exact: true }).click();
  await expect(page.getByLabel('生成的图片海报提示词')).toHaveValue(/青锋队/);
  await noOverflow(page);
  await capture(page, testInfo, 'desktop-output-section');
});

test('PS-R2: 模板选择对话框', async ({ page }, testInfo) => {
  await syntheticSession(page);
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: '更换模板', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const templateItems = page.locator('.scbp-template-card');
  await expect(templateItems.first()).toBeVisible();
  expect(await templateItems.count()).toBeGreaterThanOrEqual(10);
  await noOverflow(page);
  await capture(page, testInfo, 'template-selection');
});

test('PS-R2: 输出区生成按钮在桌面和手机都可操作', async ({ page }, testInfo) => {
  await syntheticSession(page);
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  const mobile = testInfo.project.name === 'poster-mobile';
  const dock = page.locator('.scbp-mobile-dock');
  const generate = page.getByRole('button', { name: '生成提示词', exact: true });
  if (mobile) {
    await expect(dock).toBeVisible();
    await expect(generate).toBeHidden();
  } else {
    await expect(dock).toBeHidden();
    await expect(generate).toBeVisible();
  }
  await editorSection(page, '输出');
  await expect(dock).toBeHidden();
  await expect(generate).toBeVisible();
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect(page.getByLabel('生成的图片海报提示词')).toHaveValue(/青锋队/);
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  await expect(page.getByRole('button', { name: '图片已复制 ✓', exact: true })).toBeVisible();
  await generate.scrollIntoViewIfNeeded();
  const shot = mobile ? 'mobile-390-output.png' : 'desktop-1440-output.png';
  await page.screenshot({
    path: `docs/design/ps-r2/previews/${shot}`,
    animations: 'disabled',
  });
});

test('PS-R2: 首屏截图', async ({ page }, testInfo) => {
  await syntheticSession(page);
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  const shot =
    testInfo.project.name === 'poster-mobile' ? 'mobile-390-editor.png' : 'desktop-1440-editor.png';
  await page.screenshot({
    path: `docs/design/ps-r2/previews/${shot}`,
    animations: 'disabled',
  });
  await noOverflow(page);
});

test('PS-R2: 搜索无模板时显示虚线空状态', async ({ page }) => {
  await syntheticSession(page);
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: '更换模板', exact: true }).click();
  await page.getByLabel('搜索海报模板').fill('没有这个模板');
  const empty = page.locator('.scbp-template-empty');
  await expect(empty).toBeVisible();
  await expect(empty).toContainText('没有找到匹配的模板');
  await expect(empty).toHaveClass(/scbp-state-empty/);
  expect(await empty.evaluate((element) => getComputedStyle(element).borderTopStyle)).toBe(
    'dashed',
  );
});

test('PS-R2: 复制失败提供手动复制', async ({ page }) => {
  await syntheticSession(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error('Clipboard access denied');
        },
      },
    });
    document.execCommand = () => false;
  });
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await editorSection(page, '输出');
  await page.getByRole('button', { name: '生成提示词', exact: true }).click();
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  const recovery = page.locator('.scbp-copy-recovery');
  await expect(recovery).toBeVisible();
  await expect(recovery).toContainText('未能复制，请选取下面的文本手动复制');
  await expect(recovery.getByLabel('手动复制提示词')).toHaveValue(/青锋队/);
});

test('PS-R2: 背景处理中禁用生成并显示骨架', async ({ page }, testInfo) => {
  await syntheticSession(page);
  await page.addInitScript(() => {
    window.createImageBitmap = () => new Promise<ImageBitmap>(() => undefined);
  });
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await editorSection(page, '样式与素材');
  await page.locator('#poster-background-file').setInputFiles({
    name: 'background.png',
    mimeType: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
  });
  await expect(page.getByText('正在优化背景图…')).toBeVisible();
  if (testInfo.project.name === 'poster-desktop') {
    await expect(page.getByLabel('预览加载中')).toBeVisible();
  }
  await editorSection(page, '输出');
  await expect(page.getByRole('button', { name: '生成提示词', exact: true })).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('背景图正在处理，请稍候。');
});
