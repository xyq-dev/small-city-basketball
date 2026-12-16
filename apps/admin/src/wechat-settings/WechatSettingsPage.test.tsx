// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RuntimeApp from '../RuntimeApp';
import { createApiClient } from '../api/client';
import WechatSettingsPage from './WechatSettingsPage';
import type { WechatConfiguration } from './api';

const appId = 'wxabcdef0011223344';
const secret = 'SYNTHETIC_WX_SECRET_42';
const path = '/v1/platform/wechat-credentials';
const empty: WechatConfiguration = {
  appId: null,
  version: 0,
  configured: false,
  source: 'NONE',
  updatedAt: null,
  canSave: true,
  agreementReady: false,
  wechatLogin: false,
  canRegister: false,
};
const saved: WechatConfiguration = {
  ...empty,
  appId,
  version: 1,
  source: 'ADMIN',
  configured: true,
  updatedAt: '2026-12-15T12:00:00Z',
};
const ok = (data: unknown) =>
  new Response(JSON.stringify({ data, meta: { requestId: 'wx-test' } }));
const error = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: secret } }), { status });

beforeEach(() => {
  window.history.replaceState({}, '', '/system/wechat');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function workspace(platformOperator: boolean, hasOrganization: boolean) {
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    if (url === '/v1/auth/session')
      return ok({
        user: { id: 'tester', email: 'tester@example.test', displayName: '测试员' },
        organizations: hasOrganization ? [{ id: 'org', name: '测试机构', role: 'ORG_OWNER' }] : [],
        teamContexts: [],
        platformOperator,
      });
    return ok(url === path ? empty : []);
  });
  render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
  return fetcher;
}
function editor(response: WechatConfiguration = empty) {
  const fetcher = vi.fn<typeof fetch>(async () => ok(response));
  const client = createApiClient({ fetcher });
  const view = (identityKey: string) => (
    <WechatSettingsPage
      client={client}
      userId="operator"
      platformOperator
      identityKey={identityKey}
    />
  );
  const { rerender } = render(view('current'));
  return { fetcher, changeIdentity: () => rerender(view('next')) };
}

describe('微信小程序凭据管理', () => {
  it('平台管理员可以通过系统管理进入，机构负责人无权代为配置', async () => {
    window.history.replaceState({}, '', '/system');
    workspace(true, true);
    const link = await screen.findByRole('link', { name: '微信小程序' });
    expect(link).toHaveAttribute('href', '/system/wechat');
    await userEvent.click(link);
    expect(await screen.findByLabelText(/AppSecret/)).toHaveAttribute('type', 'password');
    cleanup();
    window.history.replaceState({}, '', '/system/wechat');
    const fetcher = workspace(false, true);
    expect(
      await screen.findByRole('heading', { name: '仅平台管理员可配置微信小程序' }),
    ).toBeVisible();
    expect(screen.queryByLabelText(/AppSecret/)).not.toBeInTheDocument();
    expect(fetcher.mock.calls.some(([url]) => url === path)).toBe(false);
  });

  it('未加入机构的平台管理员可直接访问', async () => {
    workspace(true, false);
    expect(await screen.findByLabelText(/AppID/)).toBeEnabled();
  });

  it('仅提交一次密码，保存完成后 AppID 锁定且密钥不回显', async () => {
    const { fetcher } = editor();
    const app = await screen.findByLabelText(/AppID/);
    const field = screen.getByLabelText(/AppSecret/);
    expect(field).toHaveAttribute('autocomplete', 'new-password');
    const submit = screen.getByRole('button', { name: '核验并保存' });
    const user = userEvent.setup();
    await user.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent('AppID');
    await user.type(app, appId);
    await user.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent('AppSecret');
    expect(fetcher).toHaveBeenCalledTimes(1);
    await user.type(field, secret);
    let finish!: (value: Response) => void;
    fetcher.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await user.dblClick(submit);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(submit).toBeDisabled();
    expect(field).toHaveValue('');
    const [target, request] = fetcher.mock.calls[1];
    expect(target).toBe(path);
    expect(request).toMatchObject({
      method: 'PUT',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    });
    expect(JSON.parse(String(request?.body))).toEqual({
      appId,
      appSecret: secret,
      expectedVersion: 0,
    });
    finish(ok({ ...saved, appSecret: secret }));
    expect(await screen.findByRole('status')).toHaveTextContent('密钥已保存');
    expect(screen.getByLabelText(/AppID/)).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/AppSecret/)).toHaveValue('');
    expect(screen.getAllByText('未开启')).toHaveLength(2);
    expect(document.body.innerHTML).not.toContain(secret);
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(secret);
  });

  it('无服务端加密配置时禁止输入和提交', async () => {
    editor({ ...empty, canSave: false });
    expect(await screen.findByRole('alert')).toHaveTextContent('加密配置不可用');
    expect(screen.getByLabelText(/AppSecret/)).toBeDisabled();
    expect(screen.getByRole('button', { name: '核验并保存' })).toBeDisabled();
  });

  it('更换核验失败保留原状态，版本冲突时要求重新读取，不泄露错误原文', async () => {
    const { fetcher } = editor(saved);
    const field = await screen.findByLabelText(/AppSecret/);
    const user = userEvent.setup();
    const replace = screen.getByRole('button', { name: '核验并更换' });
    fetcher.mockResolvedValueOnce(error(422, 'WECHAT_CREDENTIALS_REJECTED'));
    await user.type(field, secret);
    await user.click(replace);
    expect(screen.getByRole('alert')).toHaveTextContent('核验未通过');
    expect(screen.getByText('已配置')).toBeVisible();
    expect(field).toHaveValue('');
    expect(document.body.textContent).not.toContain(secret);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
      appId,
      appSecret: secret,
      expectedVersion: 1,
    });
    fetcher.mockResolvedValueOnce(error(409, 'WECHAT_CONFIG_CHANGED'));
    await user.type(field, secret);
    await user.click(replace);
    expect(screen.queryByLabelText(/AppSecret/)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('其他管理员已更新');
    await user.click(screen.getByRole('button', { name: '重新读取配置' }));
    expect(await screen.findByLabelText(/AppSecret/)).toHaveValue('');
  });

  it('切换身份和离开页面时清除未提交密钥', async () => {
    const { changeIdentity } = editor({ ...empty, appId });
    const input = await screen.findByLabelText(/AppSecret/);
    expect(screen.getByLabelText(/AppID/)).toHaveAttribute('readonly');
    fireEvent.input(input, { target: { value: secret } });
    window.dispatchEvent(new Event('pagehide'));
    expect(input).toHaveValue('');
    fireEvent.input(input, { target: { value: secret } });
    changeIdentity();
    expect(await screen.findByLabelText(/AppSecret/)).toHaveValue('');
  });
});
