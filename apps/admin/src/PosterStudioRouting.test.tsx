// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionData } from '@small-city-basketball/contracts';
import RuntimeApp from './RuntimeApp';
import { createApiClient } from './api/client';

vi.mock('./poster-studio/PosterStudioPage', () => ({
  PosterStudioPage: ({
    scopeKey,
    canGenerateImages,
    onUnauthorized,
  }: {
    scopeKey: string;
    canGenerateImages: boolean;
    onUnauthorized?: () => void;
  }) => (
    <section>
      <h1>海报工作台已加载</h1>
      <output aria-label="草稿范围">{scopeKey}</output>
      <p>{canGenerateImages ? '可调用受控成图接口' : '仅本地海报工具'}</p>
      <button onClick={onUnauthorized}>模拟会话失效</button>
    </section>
  ),
}));

const session = (operator = false, role: 'ORG_OWNER' | 'REVIEWER' = 'ORG_OWNER'): SessionData => ({
  user: { id: 'poster-user', email: 'poster@example.test', displayName: '合成海报用户' },
  organizations: [
    { id: 'org-poster-a', name: '合成机构甲', role },
    { id: 'org-poster-b', name: '合成机构乙', role: 'ORG_ADMIN' },
  ],
  teamContexts: [],
  ...(operator ? { platformOperator: true } : {}),
});
const ok = (data: unknown) =>
  new Response(JSON.stringify({ data, meta: { requestId: 'poster-test' } }));
const denied = () =>
  new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: '请重新登录' } }), {
    status: 401,
  });
function clientFor(value: SessionData | null) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
    if (url === '/v1/auth/session') return value ? ok(value) : denied();
    if (url === '/v1/auth/capabilities')
      return ok({ canRegisterOrganization: false, canRegisterParticipant: false });
    if (url === '/v1/auth/logout') return ok({});
    return ok([]);
  });
  return { client: createApiClient({ fetcher }), fetcher };
}

beforeEach(() => {
  window.history.replaceState({}, '', '/posters');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('后台海报工作台的身份、路由与草稿范围', () => {
  it('匿名直达时保留登录门禁', async () => {
    render(<RuntimeApp mode="api" client={clientFor(null).client} />);
    expect(await screen.findByRole('button', { name: '登录工作台' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: '海报工作台已加载' })).not.toBeInTheDocument();
  });

  it('机构负责人可用本地工具，但不取得平台付费成图权限', async () => {
    window.history.replaceState({}, '', '/events');
    const { client, fetcher } = clientFor(session());
    render(<RuntimeApp mode="api" client={client} />);
    const posters = await screen.findByRole('link', { name: '海报工具' });
    expect(posters).toHaveAttribute('href', '/posters');
    await userEvent.setup().click(posters);
    expect(await screen.findByRole('heading', { name: '海报工作台已加载' })).toBeVisible();
    expect(screen.getByRole('link', { name: '海报工具' })).toHaveAttribute('href', '/posters');
    expect(screen.getByText('仅本地海报工具')).toBeVisible();
    expect(screen.getByLabelText('草稿范围')).toHaveTextContent(
      JSON.stringify(['poster-user', 'org-poster-a']),
    );
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('poster-studio/images'))).toBe(
      false,
    );
  });

  it('只读机构成员菜单和直达路由均拒绝', async () => {
    render(<RuntimeApp mode="api" client={clientFor(session(false, 'REVIEWER')).client} />);
    expect(
      await screen.findByRole('heading', { name: '当前身份无法使用海报工作台' }),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: '海报工具' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '海报工作台已加载' })).not.toBeInTheDocument();
  });

  it('切换机构更换草稿范围，不能沿用甲机构范围', async () => {
    render(<RuntimeApp mode="api" client={clientFor(session()).client} />);
    await screen.findByRole('heading', { name: '海报工作台已加载' });
    await userEvent.setup().selectOptions(screen.getByLabelText('切换机构'), 'org-poster-b');
    expect(await screen.findByLabelText('草稿范围')).toHaveTextContent(
      JSON.stringify(['poster-user', 'org-poster-b']),
    );
    expect(screen.getByLabelText('草稿范围')).not.toHaveTextContent('org-poster-a');
  });

  it('无机构平台管理员可直接打开赛程预演子路由', async () => {
    window.history.replaceState({}, '', '/posters/tournament');
    const value = { ...session(true), organizations: [] };
    render(<RuntimeApp mode="api" client={clientFor(value).client} />);
    expect(await screen.findByRole('heading', { name: '海报工作台已加载' })).toBeVisible();
    expect(screen.getByText('可调用受控成图接口')).toBeVisible();
    expect(screen.getByLabelText('草稿范围')).toHaveTextContent(
      JSON.stringify(['poster-user', 'platform']),
    );
  });

  it('无机构普通账号不能通过海报深链取得后台工具', async () => {
    render(
      <RuntimeApp mode="api" client={clientFor({ ...session(), organizations: [] }).client} />,
    );
    expect(
      await screen.findByRole('heading', { name: '当前身份无法使用海报工作台' }),
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: '海报工作台已加载' })).not.toBeInTheDocument();
  });

  it('成图接口报告401时卸载工具并返回登录', async () => {
    render(<RuntimeApp mode="api" client={clientFor(session(true)).client} />);
    await screen.findByRole('heading', { name: '海报工作台已加载' });
    await userEvent.setup().click(screen.getByRole('button', { name: '模拟会话失效' }));
    expect(await screen.findByRole('button', { name: '登录工作台' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: '海报工作台已加载' })).not.toBeInTheDocument();
  });

  it('主动登出卸载当前账号的海报工作台', async () => {
    render(<RuntimeApp mode="api" client={clientFor(session(true)).client} />);
    await screen.findByRole('heading', { name: '海报工作台已加载' });
    await userEvent.setup().click(screen.getByRole('button', { name: /退出/ }));
    expect(await screen.findByRole('button', { name: '登录工作台' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: '海报工作台已加载' })).not.toBeInTheDocument();
  });
});
