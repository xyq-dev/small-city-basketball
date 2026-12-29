// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApiClient } from '../api/client';
import type { EventRecord, EventRepository } from '../domain/types';
import CeremonyDirector from './CeremonyDirector';

const event: EventRecord = {
  id: 'cup',
  name: '渔网杯',
  status: 'DRAFT',
  version: 7,
  startDate: '2026-12-30',
  endDate: '2026-12-31',
  timezone: 'Asia/Shanghai',
  venueName: null,
  format: 'ROUND_ROBIN',
  createdAt: '2026-12-01',
  updatedAt: '2026-12-29',
  permissions: { canManageEvent: true, canEditDraft: true },
};
const directory = '/v1/orgs/org/events/';
const ok = (data: unknown) => Response.json({ data, meta: { requestId: 'test' } });

function mount(mode: 'draft' | 'conflict' | 'normal' = 'normal', id = 'cup') {
  const repository: EventRepository = {
    list: vi.fn(),
    create: vi.fn(),
    updateDraft: vi.fn(),
    get: async (id) => ({
      ...event,
      id,
      permissions: { canManageEvent: id !== 'forbidden', canEditDraft: true },
    }),
  };
  const writes: unknown[] = [];
  let enabled = false;
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    const path = String(url);
    if (path.endsWith('/ceremony-director')) return ok({ peers: [] });
    if (path.endsWith('/channel-profile'))
      return ok({
        ...(path.includes('/empty/')
          ? { eventId: 'empty', version: 0, enabled: false, name: '', finderUserName: '' }
          : {
              eventId: 'cup',
              version: 3,
              enabled: true,
              name: '本届主办',
              finderUserName: 'sphABC123',
            }),
        matches: [],
        templates: [],
      });
    if (!path.endsWith('/ceremony')) throw Error('Unexpected route');
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      writes.push(body);
      if (mode === 'conflict' || (mode === 'draft' && body.enabled && !body.openingOnly))
        return Response.json(
          { error: { code: mode === 'draft' ? 'CEREMONY_DRAFT_CONFIRM' : 'VERSION_CONFLICT' } },
          { status: 409 },
        );
      enabled = body.enabled;
    }
    return ok({
      enabled,
      expiresAt: enabled ? new Date(Date.now() + 8 * 3600000).toISOString() : null,
    });
  });
  const view = render(
    <MemoryRouter initialEntries={['/events/' + id + '/ceremony-director']}>
      <Link to="/events/empty/ceremony-director">切换本届</Link>
      <Routes>
        <Route
          path="/events/:eventId/ceremony-director"
          element={
            <CeremonyDirector
              client={createApiClient({ fetcher })}
              orgId="org"
              repository={repository}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { ...view, fetcher, writes };
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('RTCPeerConnection', class {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('无本届管理权限时不申请机位或入口', async () => {
  const { fetcher } = mount('normal', 'forbidden');
  expect(await screen.findByText('当前账号没有访问权限')).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
});

it('未配置也能彩排，切换赛事释放上一届机位，不加载比赛包装', async () => {
  const { fetcher, unmount } = mount();
  await screen.findByText('已关闭');
  fireEvent.click(screen.getByText('切换本届'));
  expect(await screen.findByText(/请先保存视频号/)).toBeVisible();
  expect(screen.getByText('开启小程序入口')).toBeDisabled();
  expect(screen.getByText('打开节目窗口')).toBeDisabled();
  expect(screen.queryByText(/比分|VS/)).toBeNull();
  fireEvent.click(screen.getByText('手机接入'));
  expect(await screen.findByText('开幕式现场')).toBeInTheDocument();
  expect(screen.getAllByText('生成接入码')).toHaveLength(4);
  unmount();
  const calls = fetcher.mock.calls;
  expect(calls.every(([path]) => String(path).startsWith(directory))).toBe(true);
  for (const id of ['cup', 'empty']) {
    const commands = calls
      .filter(([url]) => url === directory + id + '/ceremony-director')
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(commands[0].type).toBe('POLL');
    expect(commands.at(-1)).toMatchObject({ type: 'CLOSE', directorId: commands[0].directorId });
  }
});

it('草稿独立公示需二次确认赛事和账号，使用已保存的双版本，关闭不附带授权', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  const { writes } = mount('draft');
  await screen.findByText('已关闭');
  fireEvent.click(screen.getByText('开启小程序入口'));
  await waitFor(() =>
    expect(confirm).toHaveBeenCalledWith(
      expect.stringMatching(/渔网杯.*本届主办.*sphABC123.*8 小时/),
    ),
  );
  expect(writes).toEqual([{ enabled: true, expectedVersion: 3 }]);
  fireEvent.click(screen.getByText('开启小程序入口'));
  await screen.findByText('已开启');
  expect(writes.at(-1)).toEqual({
    enabled: true,
    expectedVersion: 3,
    openingOnly: true,
    expectedEventVersion: 7,
  });
  fireEvent.click(screen.getByText('关闭小程序入口'));
  await screen.findByText('已关闭');
  expect(writes.at(-1)).toEqual({ enabled: false, expectedVersion: 3 });
  expect(confirm).toHaveBeenCalledTimes(2);
});

it('版本冲突不得当作二次公示确认，彩排继续可用', async () => {
  const confirm = vi.spyOn(window, 'confirm');
  const { writes } = mount('conflict');
  await screen.findByText('已关闭');
  fireEvent.click(screen.getByText('开启小程序入口'));
  await screen.findByText(/请核对已保存的视频号/);
  expect(writes).toHaveLength(1);
  expect(confirm).not.toHaveBeenCalled();
  expect(screen.getByText('手机接入')).toBeEnabled();
  expect(screen.getByText('开启小程序入口')).toBeDisabled();
  fireEvent.click(screen.getByText('重新读取'));
  expect(await screen.findByText('已关闭')).toBeVisible();
});
