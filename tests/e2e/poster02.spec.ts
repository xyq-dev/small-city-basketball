import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';

test.skip(process.env.SCB_POSTER02_E2E !== '1', 'Uses the isolated POSTER02 API-mode UI harness.');

type RequestRecord = { path: string; method: string };
type ImageInput = { prompt: string; quality: string; backgroundImage?: string };
type ClipboardWindow = Window & {
  poster02Copied?: string;
  poster02RestoreStorage?: () => void;
};
const imagePng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

async function harness(
  page: Page,
  options: {
    operator?: boolean;
    role?: string;
    clipboardBlocked?: boolean;
    configured?: boolean;
    firstCheckFails?: boolean;
    holdFirstImage?: boolean;
    failSecondImage?: boolean;
  } = {},
) {
  const requests: RequestRecord[] = [];
  const images: ImageInput[] = [];
  let checks = 0;
  let serviceBlocked = options.firstCheckFails === true;
  let releaseFirst = () => {};
  const firstResponse = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  await page.addInitScript(
    ({ blocked }) => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (value: string) => {
            if (blocked) throw new Error('Synthetic clipboard denied');
            (window as ClipboardWindow).poster02Copied = value;
          },
        },
      });
      if (blocked) document.execCommand = () => false;
    },
    { blocked: options.clipboardBlocked === true },
  );
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    requests.push({ path, method: request.method() });
    if (path === '/v1/platform/poster-studio/images') {
      if (request.method() === 'GET') {
        checks += 1;
        if (serviceBlocked) {
          await route.fulfill({
            status: 503,
            json: { error: { message: 'Synthetic check failed' } },
          });
        } else {
          await route.fulfill({
            json: { configured: options.configured === true, size: '1152x2048' },
          });
        }
      } else {
        images.push(request.postDataJSON() as ImageInput);
        if (options.holdFirstImage && images.length === 1) await firstResponse;
        if (options.failSecondImage && images.length === 2) {
          await route.fulfill({
            status: 502,
            json: { error: { code: 'SYNTHETIC_UPSTREAM_ERROR', message: '合成第二张响应失败' } },
          });
        } else {
          await route.fulfill({ contentType: 'image/png', body: imagePng });
        }
      }
      return;
    }
    let data: unknown = [];
    if (path === '/v1/auth/session') {
      data = {
        user: {
          id: 'poster02-user',
          email: 'poster02@example.test',
          displayName: '合成设计验收员',
        },
        organizations: [
          { id: 'poster02-org-a', name: '合成机构甲', role: options.role ?? 'ORG_OWNER' },
          { id: 'poster02-org-b', name: '合成机构乙', role: 'ORG_ADMIN' },
        ],
        teamContexts: [],
        ...(options.operator === false ? {} : { platformOperator: true }),
      };
    }
    if (path === '/v1/auth/capabilities') {
      data = { canRegisterOrganization: false, canRegisterParticipant: false };
    }
    await route.fulfill({ json: { data, meta: { requestId: 'poster02-synthetic' } } });
  });
  return {
    requests,
    images,
    releaseFirst,
    checks: () => checks,
    allowServiceCheck: () => {
      serviceBlocked = false;
    },
  };
}

async function ready(page: Page) {
  await page.goto('/posters');
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByLabel('本机草稿')).not.toContainText('正在恢复');
}

async function section(page: Page, name: '内容' | '样式与素材' | '输出') {
  const back = page.getByRole('button', { name: '返回编辑', exact: true });
  if (await back.isVisible()) await back.click();
  await page
    .getByRole('navigation', { name: '编辑区段' })
    .getByRole('button', { name, exact: true })
    .click();
}

async function chooseTemplate(page: Page, name: string) {
  await page.getByRole('button', { name: '更换模板', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '选择海报模板' });
  await expect(dialog).toBeVisible();
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await dialog.getByRole('button', { name: new RegExp(`^${escaped}`) }).click();
  await expect(dialog).toBeHidden();
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

async function shot(page: Page, info: TestInfo, name: string) {
  await noOverflow(page);
  if (name.startsWith('ai-')) await page.getByLabel('AI 海报图片生成').scrollIntoViewIfNeeded();
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: info.outputPath(`${name}.png`),
    fullPage: false,
    animations: 'disabled',
  });
}

function desktopOnly(page: Page) {
  test.skip(
    page.viewportSize()!.width !== 1440,
    'Special failure cases run once at desktop width.',
  );
}

test('one editor preserves values through content, style, output and mobile preview', async ({
  page,
}, info) => {
  const h = await harness(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await ready(page);
  await expect(page.getByLabel('球队名称 *', { exact: true })).toHaveCount(2);
  await page.getByLabel('赛事名称', { exact: true }).fill('青锋杯篮球赛');
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('石鼓青锋');
  await page.getByLabel('球队名称 *', { exact: true }).nth(1).fill('沙田青年');
  await page.getByLabel('比赛日期 *', { exact: true }).fill('2026-12-20');
  await page.getByLabel('开赛时间', { exact: true }).fill('19:30');
  await page.locator('summary').filter({ hasText: '更多信息' }).click();
  await page.getByLabel('赛事主题', { exact: true }).fill('以球会友，团结奋进');
  await page.locator('summary').filter({ hasText: '更多信息' }).click();
  const venueInput = page.getByLabel('比赛地点', { exact: true });
  await venueInput.click();
  await expect(venueInput).toBeFocused();
  await venueInput.fill('石鼓文化体育中心');
  await page.getByLabel('球服／队名字色 *', { exact: true }).first().fill('红色');
  await page.getByLabel('球服／队名字色 *', { exact: true }).nth(1).fill('蓝色');
  await page.getByRole('combobox', { name: '比赛强度，1至5星', exact: true }).click();
  await page.getByRole('option', { name: /5星/ }).click();
  await section(page, '样式与素材');
  await page.getByRole('checkbox', { name: /使用球队官方 Logo/ }).uncheck();
  await section(page, '内容');
  await shot(page, info, 'editor');
  const layout = await page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        fontSize: parseFloat(style.fontSize),
      };
    };
    return {
      viewport: { width: innerWidth, height: innerHeight },
      card: box(document.querySelector('[aria-label="海报编辑"]')!),
      fields: Array.from(
        document.querySelectorAll('#poster-section-content input:not([type="file"])'),
      )
        .filter((element) => element.checkVisibility())
        .map((element) => ({
          id: element.id,
          type: element.getAttribute('type') ?? 'text',
          value: (element as HTMLInputElement).value,
          label:
            element.getAttribute('aria-label') ??
            element.parentElement?.querySelector('label')?.textContent,
          ...box(element),
        })),
      venue: box(document.querySelector('#poster-venue')!),
      actions: box(document.querySelector('.scbp-editor-actions')!),
      sectionButtons: Array.from(document.querySelectorAll('[aria-label="编辑区段"] button')).map(
        box,
      ),
    };
  });
  await writeFile(info.outputPath('editor-layout.json'), JSON.stringify(layout, null, 2));
  for (const button of layout.sectionButtons) expect(button.height).toBeGreaterThanOrEqual(44);
  const nativeDateTime = layout.fields.filter((field) => ['date', 'time'].includes(field.type));
  expect(nativeDateTime).toHaveLength(2);
  for (const field of nativeDateTime) {
    // Native picker text needs room for its full value and built-in picker affordance.
    expect(field.width, `${field.type} full-value readable width`).toBeGreaterThanOrEqual(
      field.type === 'date' ? 150 : 140,
    );
    expect(field.fontSize).toBeGreaterThanOrEqual(16);
  }
  if (page.viewportSize()!.width < 860) {
    for (const field of layout.fields) {
      expect(field.fontSize).toBeGreaterThanOrEqual(16);
      expect(field.height).toBeGreaterThanOrEqual(44);
    }
    if (page.viewportSize()!.width >= 390) {
      expect(layout.venue.bottom).toBeLessThanOrEqual(layout.actions.y);
    }
    await page.getByRole('button', { name: '核对预览', exact: true }).click();
    await shot(page, info, 'default-preview');
    await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  }
  await page.getByRole('button', { name: '更换模板', exact: true }).click();
  await shot(page, info, 'template-choice');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '选择海报模板' })).toBeHidden();
  await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeFocused();
  await section(page, '样式与素材');
  await page.getByRole('combobox', { name: '场景氛围' }).click();
  await page.getByRole('option', { name: '自定义节日／假期' }).click();
  await page.getByLabel('节日／假期名称').fill('合成社区篮球节');
  await shot(page, info, 'style');
  await section(page, '输出');
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  expect(await page.evaluate(() => (window as ClipboardWindow).poster02Copied)).toContain(
    '石鼓青锋',
  );
  await expect(page.getByLabel('生成的 Remotion 视频提示词')).toHaveValue(/沙田青年/);
  await expect(page.getByLabel('生成的图片海报提示词')).toHaveValue(/周日/);
  await expect(page.getByLabel('AI 海报图片生成')).toContainText('未配置');
  await shot(page, info, 'output');
  await section(page, '内容');
  if (page.viewportSize()!.width < 860) {
    await page.getByRole('button', { name: '核对预览', exact: true }).click();
  }
  await expect(page.getByLabel('结构预览')).toContainText('石鼓青锋');
  await shot(page, info, 'preview');
  await section(page, '内容');
  await expect(page.getByLabel('球队名称 *', { exact: true }).first()).toHaveValue('石鼓青锋');
  await page.reload();
  await expect(page.getByLabel('球队名称 *', { exact: true }).first()).toHaveValue('石鼓青锋');
  expect(h.images).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('preliminary schedule and draw keep real export and reveal controls at every width', async ({
  page,
}, info) => {
  const h = await harness(page, { operator: false });
  await ready(page);
  await page
    .getByRole('navigation', { name: '工作台导航' })
    .getByRole('link', { name: /赛程|赛事/ })
    .click();
  await expect(
    page.getByRole('heading', { name: '赛程预演', exact: true, level: 1 }),
  ).toBeVisible();
  await page.getByLabel('赛事名称', { exact: true }).fill('合成V2赛事');
  await expect(page.getByLabel('赛事名称', { exact: true })).toHaveValue('合成V2赛事');
  await page.getByRole('button', { name: '球队与分组', exact: true }).click();
  await page.getByRole('button', { name: '生成完整赛程', exact: true }).click();
  await expect(page.getByRole('heading', { name: '合成V2赛事', exact: true })).toBeVisible();
  await shot(page, info, 'schedule');
  await page.locator('summary').filter({ hasText: '导出与备份' }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出赛事备份 JSON', exact: true }).click();
  const backup = await file;
  expect(backup.suggestedFilename()).toBe('合成V2赛事-赛事备份.json');
  const backupStream = await backup.createReadStream();
  const backupChunks: Buffer[] = [];
  for await (const chunk of backupStream!) backupChunks.push(Buffer.from(chunk));
  const backupText = Buffer.concat(backupChunks).toString('utf8');
  expect(JSON.parse(backupText).generated.config.name).toBe('合成V2赛事');
  await writeFile(info.outputPath('tournament-backup.json'), backupText);
  await page.getByRole('link', { name: '抽签舞台', exact: true }).click();
  await page.getByRole('button', { name: '揭晓舞台', exact: true }).click();
  await page.getByRole('button', { name: '确认名单，开始抽签', exact: true }).click();
  await page.getByRole('checkbox', { name: '名单及规则已公开确认，锁定后不临时换队' }).check();
  await page.getByRole('button', { name: '确认锁定并开始', exact: true }).click();
  await page.getByRole('button', { name: '抽下一队', exact: true }).click();
  await expect(page.getByText('第 1 支揭晓', { exact: true })).toBeVisible();
  await shot(page, info, 'draw-partial');
  await page.getByRole('button', { name: '一键揭晓', exact: true }).click();
  await page.getByRole('button', { name: '结果与历史', exact: true }).click();
  const image = page.waitForEvent('download');
  await page.getByRole('button', { name: '下载结果图片', exact: true }).click();
  const png = await image;
  expect(png.suggestedFilename()).toMatch(/\.png$/);
  const stream = await png.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(h.requests.some((request) => request.method !== 'GET')).toBe(false);
});

test('all twelve templates remain reachable without duplicated content fields', async ({
  page,
}, info) => {
  desktopOnly(page);
  await harness(page);
  await ready(page);
  const names = [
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
  ];
  for (const name of names) {
    await chooseTemplate(page, name);
    await expect(page.getByRole('button', { name: '更换模板', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: '编辑区段' })).toBeVisible();
    await noOverflow(page);
  }
  await chooseTemplate(page, '有奖赛事');
  await expect(page.getByLabel('奖项 *', { exact: true })).toHaveCount(1);
  await page.getByLabel('奖项 *', { exact: true }).fill('合成最佳球员');
  await page.getByLabel('奖品（含数量）*', { exact: true }).fill('合成篮球 1 个');
  await section(page, '输出');
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  expect(await page.evaluate(() => (window as ClipboardWindow).poster02Copied)).toContain(
    '合成最佳球员',
  );
  await shot(page, info, 'prize-output');
});

test('clipboard and fallback refusal preserve selectable prompt without false success', async ({
  page,
}, info) => {
  desktopOnly(page);
  await harness(page, { clipboardBlocked: true });
  await ready(page);
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('合成手工复制队');
  await section(page, '输出');
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  await expect(page.getByText(/复制失败|手动复制/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '图片已复制 ✓', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('生成的图片海报提示词')).toHaveValue(/合成手工复制队/);
  await shot(page, info, 'copy-refused');
});

test('unreadable saved draft never gets overwritten and explicit retry restores it', async ({
  page,
}, info) => {
  desktopOnly(page);
  await harness(page);
  await ready(page);
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('合成不可覆盖旧草稿队');
  await expect(page.getByLabel('本机草稿')).toContainText('已保存到本设备');
  await page.addInitScript(() => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (key.toLowerCase().includes('poster'))
        throw new DOMException('Synthetic storage denial', 'SecurityError');
      return original.call(this, key);
    };
    (window as ClipboardWindow).poster02RestoreStorage = () => {
      Storage.prototype.getItem = original;
    };
  });
  await page.reload();
  await expect(page.getByLabel('本机草稿')).toContainText('草稿读取失败');
  await expect(page.getByLabel('球队名称 *', { exact: true }).first()).toBeDisabled();
  await shot(page, info, 'draft-read-error');
  await page.evaluate(() => (window as ClipboardWindow).poster02RestoreStorage?.());
  await page.getByRole('button', { name: '重试读取', exact: true }).click();
  await expect(page.getByLabel('球队名称 *', { exact: true }).first()).toHaveValue(
    '合成不可覆盖旧草稿队',
  );
});

test('AI confirmation, retained results and remaining batch use original snapshot after edits', async ({
  page,
}, info) => {
  desktopOnly(page);
  const h = await harness(page, { configured: true, holdFirstImage: true, failSecondImage: true });
  await ready(page);
  await chooseTemplate(page, '双场／多场');
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('合成批次原始队');
  await page.getByRole('button', { name: '添加一场比赛', exact: true }).click();
  await page.getByLabel('球队名称 *', { exact: true }).nth(4).fill('合成第三场原始队');
  await page.getByLabel('球队名称 *', { exact: true }).nth(5).fill('合成第三场客队');
  await section(page, '输出');
  await expect(page.getByLabel('AI 海报图片生成')).toContainText('服务已配置');
  await page.getByRole('button', { name: /一键生成海报/ }).click();
  await expect(page.getByRole('region', { name: '确认 AI 成图' })).toBeVisible();
  expect(h.images).toHaveLength(0);
  await page.getByRole('button', { name: '开始生成 2 张', exact: true }).click();
  await expect.poll(() => h.images.length).toBe(1);
  await section(page, '内容');
  await page.getByLabel('球队名称 *', { exact: true }).nth(4).fill('合成后改队伍');
  await section(page, '样式与素材');
  await section(page, '输出');
  expect(h.images).toHaveLength(1);
  h.releaseFirst();
  await expect.poll(() => h.images.length).toBe(2);
  await expect(page.getByRole('link', { name: '下载 PNG 原图', exact: true })).toHaveCount(1);
  await expect(page.getByText('合成第二张响应失败')).toBeVisible();
  expect(h.images[0].prompt).toContain('合成批次原始队');
  expect(h.images[1].prompt).toContain('合成第三场原始队');
  expect(h.images[1].prompt).not.toContain('合成后改队伍');
  await page.setViewportSize({ width: 390, height: 844 });
  await section(page, '内容');
  await page.getByRole('button', { name: '核对预览', exact: true }).click();
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await section(page, '输出');
  await expect(page.getByRole('link', { name: '下载 PNG 原图', exact: true })).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(h.images).toHaveLength(2);
  await shot(page, info, 'ai-partial');
  await page.getByRole('button', { name: '继续生成剩余 1 张', exact: true }).click();
  expect(h.images).toHaveLength(2);
  await page.getByRole('button', { name: '继续生成 1 张', exact: true }).click();
  await expect.poll(() => h.images.length).toBe(3);
  expect(h.images[2]).toEqual(h.images[1]);
  await expect(page.getByRole('link', { name: '下载 PNG 原图', exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: '按最新信息重新生成', exact: true }).click();
  expect(h.images).toHaveLength(3);
  await page.getByRole('button', { name: '重新生成 2 张', exact: true }).click();
  await expect.poll(() => h.images.length).toBe(5);
  expect(h.images[4].prompt).toContain('合成后改队伍');
  await expect(page.getByRole('link', { name: '下载 PNG 原图', exact: true })).toHaveCount(2);
});

test('non-platform organization editor does not call platform image capability or generation', async ({
  page,
}, info) => {
  desktopOnly(page);
  const h = await harness(page, { operator: false, role: 'ORG_ADMIN' });
  await ready(page);
  await page.getByLabel('球队名称 *', { exact: true }).first().fill('合成普通机构队');
  await section(page, '输出');
  await expect(page.getByLabel('AI 海报图片生成')).toContainText('限平台管理员');
  await page.getByRole('button', { name: '复制图片提示词', exact: true }).click();
  expect(await page.evaluate(() => (window as ClipboardWindow).poster02Copied)).toContain(
    '合成普通机构队',
  );
  expect(
    h.requests.filter((request) => request.path.includes('poster-studio/images')),
  ).toHaveLength(0);
  await shot(page, info, 'ai-forbidden');
});

test('failed capability read stays distinct from missing configuration and only rechecks explicitly', async ({
  page,
}, info) => {
  desktopOnly(page);
  const h = await harness(page, { firstCheckFails: true });
  await ready(page);
  await section(page, '输出');
  await expect(page.getByLabel('AI 海报图片生成')).toContainText('检查失败');
  const initialChecks = h.checks();
  expect(initialChecks).toBeGreaterThan(0);
  await shot(page, info, 'ai-check-failed');
  h.allowServiceCheck();
  await page.getByRole('button', { name: '重新检查', exact: true }).click();
  await expect(page.getByLabel('AI 海报图片生成')).toContainText('未配置');
  expect(h.checks()).toBe(initialChecks + 1);
  expect(h.images).toHaveLength(0);
});
