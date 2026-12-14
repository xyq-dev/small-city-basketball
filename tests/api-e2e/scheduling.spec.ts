import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import type {
  CourtData,
  EntryData,
  EventData,
  EventRegistrationData,
  EventSchedulingData,
  MatchReschedulingData,
  ScheduleRevisionData,
  ScheduledMatchData,
  SessionData,
  TeamData,
} from '@small-city-basketball/contracts';

const origin = 'http://127.0.0.1:4273';
async function write<T>(
  request: APIRequestContext,
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
): Promise<T> {
  const response = await request.fetch(`${origin}${path}`, {
    method,
    headers: { Origin: origin },
    data: body,
  });
  expect(response.ok(), `${method} ${path}: HTTP ${response.status()}`).toBe(true);
  return (await response.json()).data as T;
}
async function read<T>(request: APIRequestContext, path: string): Promise<T> {
  const response = await request.get(`${origin}${path}`);
  expect(response.ok(), `${path}: HTTP ${response.status()}`).toBe(true);
  return (await response.json()).data as T;
}

async function openSchedulingTool(page: Page, title: string) {
  const summary = page.locator('summary').filter({ hasText: title });
  await expect(summary).toBeVisible();
  const details = summary.locator('..');
  if ((await details.getAttribute('open')) === null) await summary.click();
  await expect(details).toHaveAttribute('open', '');
}

async function openFixtureAllocation(page: Page, label: string) {
  const startsAt = page.getByLabel(`${label} 开始时间`, { exact: true });
  const details = page.locator('details.uir-allocation-details').filter({ has: startsAt });
  await expect(details).toBeVisible();
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
  await expect(startsAt).toBeVisible();
}

test('冻结名单排赛发布、单场改期与版本冲突恢复使用真实数据库', async ({
  page,
  playwright,
}, testInfo) => {
  test.setTimeout(90000);
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const session = await write<SessionData>(page.request, 'POST', '/v1/auth/register', {
    email: `schedule-owner-${suffix}@example.test`,
    password: `Schedule-owner-${suffix}`,
    displayName: '排赛验证员',
    organizationName: `排赛验证机构-${suffix}`,
  });
  const root = `/v1/orgs/${session.organizations[0]!.id}`;
  const leader = await playwright.request.newContext({ baseURL: origin });
  let phase = 'preparing frozen registration';
  const progress = (value: string) => {
    phase = value;
    console.log(`[scheduling:${testInfo.project.name}] ${value}`);
  };
  try {
    const participant = await write<SessionData>(leader, 'POST', '/v1/auth/register-participant', {
      email: `schedule-leader-${suffix}@example.test`,
      password: `Schedule-leader-${suffix}`,
      displayName: '排赛合成领队',
    });
    const event = await write<EventData>(page.request, 'POST', `${root}/events`, {
      name: `排赛验证赛事-${suffix}`,
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      timezone: 'Asia/Shanghai',
      format: 'ROUND_ROBIN',
    });
    const eventPath = `${root}/events/${event.id}`;
    let registration = await write<EventRegistrationData>(
      page.request,
      'PUT',
      `${eventPath}/registration-rules`,
      {
        expectedVersion: event.version,
        minPlayers: 1,
        maxPlayers: 3,
        zeroAndDoubleZeroDistinct: true,
        requireIdentity: false,
        requireInsurance: false,
      },
    );
    async function command(
      type: 'OPEN_REGISTRATION' | 'CLOSE_REGISTRATION' | 'FREEZE_REGISTRATION',
    ) {
      registration = await write<EventRegistrationData>(
        page.request,
        'POST',
        `${eventPath}/registration-commands`,
        { type, expectedVersion: registration.event.version },
      );
    }
    await command('OPEN_REGISTRATION');
    for (let index = 1; index <= 3; index += 1) {
      let team = await write<TeamData>(page.request, 'POST', `${root}/teams`, {
        name: `赛程合成队${index}`,
      });
      team = await write<TeamData>(page.request, 'PUT', `${root}/teams/${team.id}/members`, {
        expectedVersion: team.version,
        members: [{ name: `赛程合成球员${index}` }],
      });
      await write(page.request, 'PUT', `${root}/teams/${team.id}/grants/${participant.user.id}`, {
        status: 'ACTIVE',
      });
      let entry = await write<EntryData>(leader, 'POST', `${eventPath}/entries`, {
        teamId: team.id,
      });
      const entryPath = `${root}/entries/${entry.id}`;
      entry = await write<EntryData>(leader, 'PUT', `${entryPath}/roster`, {
        expectedVersion: entry.version,
        players: [{ memberId: team.members[0]!.id, jerseyNo: String(index) }],
      });
      entry = await write<EntryData>(leader, 'POST', `${entryPath}/commands`, {
        type: 'SUBMIT',
        expectedVersion: entry.version,
      });
      await write(page.request, 'POST', `${entryPath}/commands`, {
        type: 'APPROVE',
        expectedVersion: entry.version,
      });
    }
    registration = await read<EventRegistrationData>(page.request, `${eventPath}/registration`);
    await command('CLOSE_REGISTRATION');
    await command('FREEZE_REGISTRATION');
    const frozen = structuredClone(registration.freeze);
    expect(frozen?.entries).toHaveLength(3);

    progress('frozen registration prepared');
    await page.goto('/courts');
    await page.getByRole('button', { name: '创建场地', exact: true }).click();
    await page.getByLabel('场地名称', { exact: true }).fill(`合成共享球场-${suffix}`);
    await page.getByRole('button', { name: '保存场地', exact: true }).click();
    await expect(page.getByText(`合成共享球场-${suffix}`, { exact: true })).toBeVisible();
    const courts = await read<CourtData[]>(page.request, `${root}/courts`);
    expect(courts).toHaveLength(1);
    const court = courts[0]!;

    await page.goto(`/events/${event.id}/scheduling`);
    await page.getByLabel('每场占用分钟', { exact: true }).fill('60');
    await page.getByLabel('最少休息分钟', { exact: true }).fill('30');
    await page.getByLabel('最小日期间隔', { exact: true }).fill('0');
    await page.getByLabel('窗口1场地', { exact: true }).selectOption(court.id);
    await page.getByLabel('窗口1开始时间', { exact: true }).fill('2026-12-01T09:00');
    await page.getByLabel('窗口1结束时间', { exact: true }).fill('2026-12-01T18:00');
    await page.getByRole('button', { name: '生成单循环对阵', exact: true }).click();
    await expect(page.getByRole('button', { name: '保存全部安排', exact: true })).toBeVisible();
    const workspace = await read<EventSchedulingData>(page.request, `${eventPath}/scheduling`);
    expect(workspace.currentRevision).not.toBeNull();
    const revisionPath = `${root}/schedule-revisions/${workspace.currentRevision!.id}`;
    const generated = await read<ScheduleRevisionData>(page.request, revisionPath);
    expect(generated.fixtures).toHaveLength(3);
    expect(generated.rounds).toHaveLength(3);
    expect(generated.rounds.every((round) => round.byeEntryId !== null)).toBe(true);
    expect(generated.source).toEqual(frozen);
    progress('round robin generated');

    // TMX01: the authoritative preview goes through the real HTTP API and PG,
    // but preview/adoption must leave the stored draft and publication alone.
    await openSchedulingTool(page, '服务端优化建议与恢复');
    await page.getByRole('button', { name: '服务端补排预演', exact: true }).click();
    const serverPreview = page.getByRole('region', {
      name: '服务端排程预演结果',
      exact: true,
    });
    await expect(serverPreview).toBeVisible();
    expect(await read<ScheduleRevisionData>(page.request, revisionPath)).toEqual(generated);
    // The driver runs each project separately and clears test-results between
    // them; keep only this synthetic UI capture outside that transient folder.
    await page.screenshot({
      path: `artifacts/tmx01/${testInfo.project.name}-server-preview.png`,
      fullPage: true,
    });
    await serverPreview.getByRole('button', { name: '采用服务端建议到本地', exact: true }).click();
    for (const fixture of generated.fixtures) {
      const label = `第${fixture.roundNo}轮第${fixture.positionNo}场`;
      await expect(page.getByLabel(`${label} 场地`, { exact: true })).toHaveValue(court.id);
      await expect(page.getByLabel(`${label} 开始时间`, { exact: true })).not.toHaveValue('');
    }
    await expect(page.getByRole('button', { name: '服务端补排预演', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: '全稿均衡预演', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: '检查赛程冲突', exact: true })).toBeDisabled();
    expect(await read<ScheduleRevisionData>(page.request, revisionPath)).toEqual(generated);
    expect(
      (await read<EventSchedulingData>(page.request, `${eventPath}/scheduling`)).publication,
    ).toBeNull();
    await page.getByRole('button', { name: '取消本地修改', exact: true }).click();
    await expect(serverPreview).not.toBeVisible();

    await page.getByRole('button', { name: '全稿均衡预演', exact: true }).click();
    await expect(serverPreview).toBeVisible();
    await serverPreview.getByRole('button', { name: '采用服务端建议到本地', exact: true }).click();
    await expect(page.getByRole('group', { name: '确认全稿替换', exact: true })).toBeVisible();
    for (const fixture of generated.fixtures) {
      const label = `第${fixture.roundNo}轮第${fixture.positionNo}场`;
      await expect(page.getByLabel(`${label} 场地`, { exact: true })).toHaveValue('');
    }
    await page.getByRole('button', { name: '确认替换本地草稿安排', exact: true }).click();
    expect(await read<ScheduleRevisionData>(page.request, revisionPath)).toEqual(generated);
    await page.getByRole('button', { name: '取消本地修改', exact: true }).click();
    progress('server preview and explicit adoption left PG unchanged; full replacement confirmed');

    // Suggestions preserve dirty inputs, and neither preview nor adoption may
    // publish or persist allocations before the explicit existing save action.
    const firstFixture = generated.fixtures[0]!;
    const firstLabel = `第${firstFixture.roundNo}轮第${firstFixture.positionNo}场`;
    await openFixtureAllocation(page, firstLabel);
    await page.getByLabel(`${firstLabel} 场地`, { exact: true }).selectOption(court.id);
    await page.getByLabel(`${firstLabel} 开始时间`, { exact: true }).fill('2026-12-01T09:00');
    await expect(page.getByRole('button', { name: '服务端补排预演', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: '全稿均衡预演', exact: true })).toBeDisabled();
    await openSchedulingTool(page, '生成排赛建议');
    await page.getByRole('button', { name: '生成排时建议', exact: true }).click();
    const suggestions = page.getByRole('region', { name: '排时建议预览', exact: true });
    await expect(suggestions).toBeVisible();
    await expect(
      suggestions.getByRole('heading', { name: '建议2场 · 保留1场 · 未排0场' }),
    ).toBeVisible();
    expect(await read<ScheduleRevisionData>(page.request, revisionPath)).toEqual(generated);
    await suggestions.getByRole('button', { name: '采用2场建议到本地', exact: true }).click();
    await expect(page.getByLabel(`${firstLabel} 开始时间`, { exact: true })).toHaveValue(
      '2026-12-01T09:00',
    );
    for (const fixture of generated.fixtures) {
      const label = `第${fixture.roundNo}轮第${fixture.positionNo}场`;
      await expect(page.getByLabel(`${label} 场地`, { exact: true })).toHaveValue(court.id);
      await expect(page.getByLabel(`${label} 开始时间`, { exact: true })).not.toHaveValue('');
    }
    expect(await read<ScheduleRevisionData>(page.request, revisionPath)).toEqual(generated);
    expect(
      (await read<EventSchedulingData>(page.request, `${eventPath}/scheduling`)).publication,
    ).toBeNull();
    await page.getByRole('button', { name: '保存全部安排', exact: true }).click();
    await expect
      .poll(async () => (await read<ScheduleRevisionData>(page.request, revisionPath)).version)
      .toBeGreaterThan(generated.version);
    await expect(page.getByText(/3场\s*已有保存安排/)).toBeVisible();
    const suggestedSaved = await read<ScheduleRevisionData>(page.request, revisionPath);
    expect(suggestedSaved.fixtures.every((fixture) => fixture.courtId && fixture.startsAt)).toBe(
      true,
    );
    expect(suggestedSaved.fixtures[0]!.startsAt).toBe('2026-12-01T01:00:00.000Z');
    expect(
      (await read<EventSchedulingData>(page.request, `${eventPath}/scheduling`)).publication,
    ).toBeNull();
    progress('suggestions preserved local input; preview/adopt stayed local until explicit save');

    // Save a real conflict first; the server must still reject publication.
    for (const fixture of generated.fixtures) {
      const label = `第${fixture.roundNo}轮第${fixture.positionNo}场`;
      await openFixtureAllocation(page, label);
      await page.getByLabel(`${label} 场地`, { exact: true }).selectOption(court.id);
      await page.getByLabel(`${label} 开始时间`, { exact: true }).fill('2026-12-01T09:00');
    }
    await page.getByRole('button', { name: '保存全部安排', exact: true }).click();
    await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
    const conflicting = await read<ScheduleRevisionData>(page.request, revisionPath);
    const blocked = await page.request.post(`${origin}${revisionPath}/publish`, {
      headers: { Origin: origin },
      data: {
        expectedEventVersion: conflicting.eventVersion,
        expectedRevisionVersion: conflicting.version,
      },
    });
    expect(blocked.status()).toBe(409);
    expect(
      (await read<EventSchedulingData>(page.request, `${eventPath}/scheduling`)).publication,
    ).toBeNull();
    progress('conflicting publication rejected');

    for (const [index, fixture] of generated.fixtures.entries()) {
      const label = `第${fixture.roundNo}轮第${fixture.positionNo}场`;
      await openFixtureAllocation(page, label);
      await page
        .getByLabel(`${label} 开始时间`, { exact: true })
        .fill(`2026-12-01T${String(9 + index * 2).padStart(2, '0')}:00`);
    }
    await page.getByRole('button', { name: '保存全部安排', exact: true }).click();
    await page.getByRole('button', { name: '检查赛程冲突', exact: true }).click();
    await page.getByRole('button', { name: '发布正式赛程', exact: true }).click();
    await page.getByRole('button', { name: '确认发布正式赛程', exact: true }).click();
    await expect(page.getByRole('heading', { name: '正式赛程', exact: true })).toBeVisible();
    const published = await read<EventSchedulingData>(page.request, `${eventPath}/scheduling`);
    expect(published.event.status).toBe('SCHEDULED');
    expect(published.publication?.matchCount).toBe(3);
    expect(published.capabilities.canGenerate).toBe(false);
    expect(published.capabilities.canRedraw).toBe(false);
    const saved = await read<ScheduleRevisionData>(page.request, revisionPath);
    expect(saved.status).toBe('PUBLISHED');
    expect(saved.capabilities.canEditAllocations).toBe(false);
    const matches = await read<ScheduledMatchData[]>(page.request, `${eventPath}/matches`);
    expect(matches).toHaveLength(3);
    expect(
      matches.every((match) => match.status === 'SCHEDULED' && match.courtId === court.id),
    ).toBe(true);
    expect(matches.map((match) => match.startsAt).sort()).toEqual([
      '2026-12-01T01:00:00.000Z',
      '2026-12-01T03:00:00.000Z',
      '2026-12-01T05:00:00.000Z',
    ]);

    const target = matches[0]!;
    const recordButton = `第${target.roundNo}轮第${target.positionNo}场 改期与记录`;
    const changedReason = '合成现场调整开赛时间';
    await page.getByRole('button', { name: recordButton, exact: true }).click();
    let panel = page.getByRole('region', { name: '单场改期与记录', exact: true });
    await expect(panel).toBeVisible();
    await panel.getByLabel('改期开赛时间（UTC+8）', { exact: true }).fill('2026-12-01T11:00');
    await panel.getByLabel('改期原因', { exact: true }).fill(changedReason);
    await panel.getByRole('button', { name: '核对改期', exact: true }).click();
    await panel.getByRole('button', { name: '确认改期', exact: true }).click();
    await expect(panel.getByRole('region', { name: '改期冲突', exact: true })).toBeVisible();
    expect((await read<ScheduledMatchData[]>(page.request, `${eventPath}/matches`))[0]!.id).toBe(
      target.id,
    );
    await panel.getByLabel('改期开赛时间（UTC+8）', { exact: true }).fill('2026-12-01T15:00');
    await panel.getByRole('button', { name: '核对改期', exact: true }).click();
    await panel.getByRole('button', { name: '确认改期', exact: true }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByText('正式安排已更新，改期记录已保存', { exact: true })).toBeVisible();
    let workbench = await read<MatchReschedulingData>(
      page.request,
      `${root}/matches/${target.id}/rescheduling`,
    );
    expect(workbench.match.startsAt).toBe('2026-12-01T07:00:00.000Z');
    expect(workbench.history).toHaveLength(1);
    expect(workbench.history[0]!.reason).toBe(changedReason);
    expect(
      (await read<ScheduledMatchData[]>(page.request, `${eventPath}/matches`)).at(-1)!.id,
    ).toBe(target.id);
    expect((await read<ScheduleRevisionData>(page.request, revisionPath)).fixtures).toEqual(
      saved.fixtures,
    );
    progress(
      'rescheduling conflict rejected then current plan updated without rewriting publication',
    );

    await page.getByRole('button', { name: recordButton, exact: true }).click();
    panel = page.getByRole('region', { name: '单场改期与记录', exact: true });
    await expect(panel.getByLabel('改期开赛时间（UTC+8）', { exact: true })).toHaveValue(
      '2026-12-01T15:00',
    );
    await panel.getByLabel('改期开赛时间（UTC+8）', { exact: true }).fill('2026-12-01T16:00');
    await panel.getByLabel('改期原因', { exact: true }).fill('并发核对后调整');
    await write<MatchReschedulingData>(
      page.request,
      'POST',
      `${root}/matches/${target.id}/reschedule-commands`,
      {
        type: 'RESCHEDULE',
        expectedEventVersion: workbench.event.version,
        expectedMatchVersion: workbench.match.version,
        courtId: court.id,
        startsAt: '2026-12-01T17:00:00+08:00',
        reason: '另一位合成管理员调整',
      },
    );
    await panel.getByRole('button', { name: '核对改期', exact: true }).click();
    await panel.getByRole('button', { name: '确认改期', exact: true }).click();
    await expect(panel.getByText('提交已锁定，输入仍保留', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: '核对改期', exact: true })).toBeDisabled();
    await expect(panel.getByLabel('改期开赛时间（UTC+8）', { exact: true })).toHaveValue(
      '2026-12-01T16:00',
    );
    await panel.getByRole('button', { name: '重新读取当前安排', exact: true }).click();
    await expect(panel.getByRole('button', { name: '核对改期', exact: true })).toBeDisabled();
    await panel.getByRole('button', { name: '已核对最新安排，继续编辑', exact: true }).click();
    await panel.getByRole('button', { name: '核对改期', exact: true }).click();
    await panel.getByRole('button', { name: '确认改期', exact: true }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByText('正式安排已更新，改期记录已保存', { exact: true })).toBeVisible();
    workbench = await read<MatchReschedulingData>(
      page.request,
      `${root}/matches/${target.id}/rescheduling`,
    );
    expect(workbench.match.startsAt).toBe('2026-12-01T08:00:00.000Z');
    expect(workbench.history).toHaveLength(3);
    expect(workbench.history[0]!.reason).toBe('并发核对后调整');
    expect(
      (await read<EventSchedulingData>(page.request, `${eventPath}/scheduling`)).publication,
    ).toEqual(published.publication);
    progress('stale-version form retained, explicitly reloaded and applied with fresh versions');
    await page.reload();
    await expect(page.getByRole('heading', { name: '正式赛程', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '保存全部安排', exact: true })).toHaveCount(0);
    expect((await read<ScheduleRevisionData>(page.request, revisionPath)).source).toEqual(frozen);
    expect((await read<ScheduleRevisionData>(page.request, revisionPath)).pairingHash).toBe(
      generated.pairingHash,
    );
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(errors).toEqual([]);
    progress('published schedule retained after reload');
  } catch (cause) {
    console.error(`[scheduling:${testInfo.project.name}] failed at ${phase}: ${String(cause)}`);
    throw cause;
  } finally {
    await leader.dispose().catch(() => console.error('[scheduling] API context cleanup failed'));
  }
});
