// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionData } from '@small-city-basketball/contracts';
import RuntimeApp from './RuntimeApp';
import { createApiClient } from './api/client';

vi.mock('./yuwang/YuwangWorkspacePage', () => ({
  YuwangWorkspacePage: ({
    organizationId,
    identityKey,
  }: {
    organizationId: string;
    identityKey: string;
  }) => (
    <section>
      <h1>场馆预约测试入口</h1>
      <output aria-label="机构范围">{organizationId}</output>
      <output aria-label="身份范围">{identityKey}</output>
    </section>
  ),
}));
const session = (
  role: 'ORG_OWNER' | 'ORG_ADMIN' | 'EVENT_MANAGER' | 'REVIEWER' = 'ORG_OWNER',
): SessionData => ({
  user: { id: 'court-user', email: 'court@example.test', displayName: '合成场馆用户' },
  organizations: [
    { id: 'court-org-a', name: '合成场馆甲', role },
    { id: 'court-org-b', name: '合成场馆乙', role: 'ORG_ADMIN' },
  ],
  teamContexts: [],
});
function client(value: SessionData | null) {
  return createApiClient({
    fetcher: vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (url === '/v1/auth/session' && !value)
        return new Response(
          JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: '请登录' } }),
          { status: 401 },
        );
      const data =
        url === '/v1/auth/session'
          ? value
          : url === '/v1/auth/capabilities'
            ? { canRegisterOrganization: false, canRegisterParticipant: false }
            : [];
      return new Response(JSON.stringify({ data, meta: { requestId: 'yuwang-routing' } }));
    }),
  });
}
beforeEach(() => {
  window.history.replaceState({}, '', '/yuwang');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe('场馆预约沿用现有身份与机构边界', () => {
  it('匿名深链进入登录，不加载场馆模块', async () => {
    render(<RuntimeApp mode="api" client={client(null)} />);
    expect(await screen.findByRole('button', { name: '登录工作台' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: '场馆预约测试入口' })).not.toBeInTheDocument();
  });
  it.each(['ORG_OWNER', 'ORG_ADMIN'] as const)('%s可见菜单且模块只收到当前机构', async (role) => {
    window.history.replaceState({}, '', '/events');
    render(<RuntimeApp mode="api" client={client(session(role))} />);
    const service = await screen.findByRole('link', { name: '同城服务' });
    expect(service).toHaveAttribute('href', '/yuwang');
    await userEvent.setup().click(service);
    expect(await screen.findByRole('heading', { name: '场馆预约测试入口' })).toBeVisible();
    expect(service).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText('机构范围')).toHaveTextContent('court-org-a');
  });
  it.each(['EVENT_MANAGER', 'REVIEWER'] as const)('%s不能凭深链取得场馆管理入口', async (role) => {
    render(<RuntimeApp mode="api" client={client(session(role))} />);
    expect(await screen.findByRole('heading', { name: '当前身份无法管理场馆预约' })).toBeVisible();
    const service = screen.getByRole('link', { name: '同城服务' });
    expect(service).toHaveAttribute('href', '/services');
    expect(screen.queryByRole('heading', { name: '场馆预约测试入口' })).not.toBeInTheDocument();
    await userEvent.setup().click(service);
    expect(await screen.findByRole('heading', { name: '同城服务' })).toBeVisible();
    expect(screen.queryByRole('link', { name: '球场与开放时段' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '预约记录' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '场馆预约测试入口' })).not.toBeInTheDocument();
  });
  it('切换机构更换完整身份范围，卸载前一机构页面', async () => {
    render(<RuntimeApp mode="api" client={client(session())} />);
    await screen.findByRole('heading', { name: '场馆预约测试入口' });
    const old = screen.getByLabelText('身份范围').textContent;
    await userEvent.setup().selectOptions(screen.getByLabelText('切换机构'), 'court-org-b');
    expect(await screen.findByLabelText('机构范围')).toHaveTextContent('court-org-b');
    expect(screen.getByLabelText('身份范围').textContent).not.toBe(old);
    expect(screen.getByLabelText('身份范围')).not.toHaveTextContent('court-org-a');
  });
});
