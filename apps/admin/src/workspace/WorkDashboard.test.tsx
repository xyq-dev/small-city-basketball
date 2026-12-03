// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkDashboard } from './WorkDashboard';
import { activeWorkspaceGroup, workspaceNavigation } from './navigation';
import { WorkspaceHub } from './WorkspaceHubs';
import { createApiClient } from '../api/client';
import type { WorkspaceConfiguration } from '../App';
import type { EventRecord } from '../domain/types';
import { booking, ok } from '../yuwang/test-fixtures';

const event: EventRecord = {
  id: 'event-a',
  name: '隔离赛事',
  startDate: '2026-12-01',
  endDate: '2026-12-09',
  timezone: 'Asia/Shanghai',
  venueName: null,
  format: 'ROUND_ROBIN',
  status: 'RUNNING',
  version: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const registration = {
  event,
  rules: null,
  freeze: null,
  counts: { DRAFT: 0, SUBMITTED: 3, APPROVED: 0, CHANGES_REQUESTED: 0, REJECTED: 0, WITHDRAWN: 0 },
  capabilities: { canManageRules: false, canOpen: false, canClose: false, canFreeze: false },
};
function workspace(fetcher: typeof fetch, org = 'org-a'): WorkspaceConfiguration {
  const client = createApiClient({ fetcher });
  return {
    mode: 'api',
    organizationName: org,
    userDisplayName: '合成审核员',
    role: 'ORG_OWNER',
    registration: {
      client,
      organizationId: org,
      userId: 'user-a',
      onSessionRefresh: async () => {},
    },
    yuwang: { client, organizationId: org, identityKey: org, recoveryScope: org },
    posterStudio: { scopeKey: org, canGenerateImages: false },
    storageSettings: { client, userId: 'user-a', identityKey: org, platformOperator: true },
  };
}
function view(config: WorkspaceConfiguration, events = [event]) {
  return (
    <MemoryRouter>
      <WorkDashboard workspace={config} events={events} loading={false} error="" reload={vi.fn()} />
    </MemoryRouter>
  );
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('UIR01 工作台只读统计与入口边界', () => {
  it('分源读取失败显示未读取，不把部分计数或失败伪装成0', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).includes('/registration')) throw new Error('无此赛事审核权限');
      if (String(url).includes('/scoring-matches')) return ok([]);
      return ok({ items: [], limit: 200 });
    });
    render(view(workspace(fetcher)));
    expect(await screen.findByLabelText('待审核报名：未读取')).toHaveTextContent('—');
    expect(await screen.findByLabelText('待确认赛果：0')).toHaveTextContent('00');
    expect(screen.getByText('部分待办尚未读取，请进入对应业务核对。')).toBeVisible();
    expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(
      true,
    );
  });
  it('预约列表到达服务上限时不展示不完整的今日总数', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      String(url).includes('/registration')
        ? ok(registration)
        : String(url).includes('/scoring-matches')
          ? ok([])
          : ok({
              items: Array.from({ length: 200 }, (_, index) => ({
                ...booking,
                id: `booking-${index}`,
              })),
              limit: 200,
            }),
    );
    render(view(workspace(fetcher)));
    await screen.findByLabelText('待审核报名：3');
    expect(await screen.findByLabelText('今日预约：未读取')).toHaveTextContent('—');
    expect(screen.getByText('列表已达上限，请进入预约核对')).toBeVisible();
  });
  it('切换机构后迟到的旧报名统计不会覆盖新机构', async () => {
    let release!: (response: Response) => void;
    const old = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const oldFetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).includes('/registration')
          ? old
          : String(url).includes('/scoring-matches')
            ? ok([])
            : ok({ items: [], limit: 200 }),
      );
    const nextFetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).includes('/registration')
          ? ok({ ...registration, counts: { ...registration.counts, SUBMITTED: 1 } })
          : String(url).includes('/scoring-matches')
            ? ok([])
            : ok({ items: [], limit: 200 }),
      );
    const mounted = render(view(workspace(oldFetcher)));
    await waitFor(() => expect(oldFetcher).toHaveBeenCalled());
    mounted.rerender(view(workspace(nextFetcher, 'org-b')));
    expect(await screen.findByLabelText('待审核报名：1')).toHaveTextContent('01');
    release(ok(registration));
    await old;
    expect(screen.queryByLabelText('待审核报名：3')).not.toBeInTheDocument();
    expect(nextFetcher.mock.calls.every(([url]) => String(url).startsWith('/v1/orgs/org-b/'))).toBe(
      true,
    );
  });
  it('七主分组映射保留深链；球队角色和非平台身份不暴露平台配置入口', () => {
    const config = workspace(vi.fn());
    expect(workspaceNavigation(config).map((item) => item.label)).toEqual([
      '工作台',
      '赛事中心',
      '球队与球员',
      '同城服务',
      '海报工具',
      '更多应用',
      '系统管理',
    ]);
    expect(activeWorkspaceGroup('/events/a/scheduling/history/r', false)).toBe('events');
    expect(activeWorkspaceGroup('/matches/a/scoring', false)).toBe('events');
    expect(activeWorkspaceGroup('/system/location', false)).toBe('system');
    expect(activeWorkspaceGroup('/entries/a', true)).toBe('teams');
    config.storageSettings!.platformOperator = false;
    config.role = 'REVIEWER';
    expect(workspaceNavigation(config).some((item) => item.group === 'system')).toBe(false);
    render(
      <MemoryRouter>
        <WorkspaceHub workspace={config} kind="system" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: '对象存储' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '机构会员与权益' })).not.toBeInTheDocument();
    expect(screen.getByText('当前账号没有平台配置权限')).toBeVisible();
    config.registration!.teamContext = {
      orgId: 'org-a',
      organizationName: '合成机构',
      teamId: 'team-a',
      teamName: '合成球队',
    };
    expect(workspaceNavigation(config).map((item) => item.to)).toEqual([
      '/',
      '/my-team',
      '/services',
      '/posters',
      '/applications',
    ]);
    config.storageSettings!.platformOperator = true;
    expect(workspaceNavigation(config).some((item) => item.to === '/system')).toBe(true);
  });
});
