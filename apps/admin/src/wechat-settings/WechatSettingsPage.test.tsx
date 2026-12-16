// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RuntimeApp from '../RuntimeApp';
import { createApiClient } from '../api/client';
import WechatSettingsPage from './WechatSettingsPage';
import type { ConsoleConfig, Policy, WechatConfiguration } from './api';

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

const policy: Policy = {
  operatorName: '合成运营主体',
  contact: 'privacy@basketball.invalid',
  version: 'v2.0',
  effectiveDate: '2024-01-01',
  terms: '服务协议正文，仅供界面测试。'.repeat(10),
  privacy: '隐私政策正文，仅供界面测试。'.repeat(10),
};
const enabled: ConsoleConfig = {
  ...saved,
  agreementReady: true,
  console: {
    revision: 3,
    draft: null,
    published: { ...policy, version: 'v1', digest: 'a'.repeat(64) },
    publishedAt: '2024-02-01T00:00:00Z',
    checkedAt: null,
    checkFresh: false,
    checkStatus: null,
    registrationAllowed: true,
  },
};
const button = (name: string) => screen.getByRole('button', { name });
const inDialog = (name: string) => within(screen.getByRole('dialog')).getByRole('button', { name });
const toggle = (name: string) => screen.getByRole('switch', { name });
function expectCommand(call: Parameters<typeof fetch>, action: string, body: object) {
  expect(call[0]).toBe(path + '/' + action);
  expect(call[1]).toMatchObject({
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'same-origin',
  });
  expect(JSON.parse(String(call[1]?.body))).toEqual({ expectedVersion: 1, ...body });
}

describe('微信登录设置', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
    };
  });
  it('先保存草稿，审核明确勾选后才能发布，发布不改变开关', async () => {
    const config = {
      ...enabled,
      agreementReady: false,
      console: { ...enabled.console, published: null, publishedAt: null },
    };
    const { fetcher } = editor(config);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '编辑协议' }));
    const draft = { ...policy, terms: '<b>测试纯文本</b>' + policy.terms };
    for (const [field, value] of Object.entries(draft)) {
      fireEvent.change(document.getElementById('wx-' + field)!, { target: { value } });
    }
    await user.click(inDialog('预览'));
    expect(screen.getByText(draft.terms)).toBeVisible();
    expect(inDialog('确认发布')).toBeDisabled();
    expect(screen.queryByRole('checkbox')).toBeNull();
    await user.click(inDialog('返回编辑'));
    fetcher.mockResolvedValueOnce(
      ok({ ...config, console: { ...config.console, draft, revision: 4 } }),
    );
    await user.click(inDialog('保存草稿'));
    expectCommand(fetcher.mock.calls[1], 'draft', { expectedRevision: 3, policy: draft });
    await user.click(inDialog('预览并发布'));
    expect(inDialog('确认发布')).toBeDisabled();
    const agree = screen.getByRole('checkbox');
    expect(agree).not.toBeChecked();
    await user.click(agree);
    fetcher.mockResolvedValueOnce(
      ok({
        ...enabled,
        console: {
          ...enabled.console,
          published: { ...draft, digest: 'b'.repeat(64) },
          revision: 5,
        },
      }),
    );
    await user.click(inDialog('确认发布'));
    expectCommand(fetcher.mock.calls[2], 'publish', { expectedRevision: 4, approved: true });
    expect(screen.getByText(/注册协议已发布/)).toBeVisible();
    expect(toggle('微信登录')).toBeDisabled();
    expect(toggle('新用户自动注册')).toBeDisabled();
    await user.click(button('查看已发布版本'));
    expect(screen.getByText(draft.privacy)).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it.each([
    ['版本号已使用', { version: 'v1' }],
    ['未生效', { effectiveDate: '2999-12-31' }],
    ['内容相同', { privacy: policy.terms }],
    ['草稿不完整', { contact: '' }],
    ['存在占位文本', { operatorName: '待确认' }],
  ])('%s时可预览但不能发布', async (_, patch) => {
    const { fetcher } = editor({
      ...enabled,
      console: { ...enabled.console, draft: { ...policy, ...patch } },
    });
    await userEvent.click(await screen.findByRole('button', { name: '预览并发布' }));
    expect(inDialog('确认发布')).toBeDisabled();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('并发冲突时保留输入，拒绝覆盖；放弃本地更改需本人确认', async () => {
    const { fetcher } = editor(enabled);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '起草新版本' }));
    const version = screen.getByLabelText('协议版本号');
    expect(version).toHaveValue('');
    await user.type(version, 'v3');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await user.click(inDialog('取消'));
    expect(version).toHaveValue('v3');
    fetcher.mockResolvedValueOnce(error(409, 'WECHAT_CONFIG_CHANGED'));
    await user.click(inDialog('保存草稿'));
    expect(screen.getByRole('alert')).toHaveTextContent(/其他管理员/);
    expect(document.body.innerHTML).not.toContain(secret);
    expect(version).toHaveValue('v3');
    expect(version).toHaveAttribute('readonly');
    await user.click(inDialog('重新读取配置'));
    expect(fetcher).toHaveBeenCalledTimes(2);
    confirm.mockReturnValue(true);
    await user.click(inDialog('重新读取配置'));
    expect(await screen.findByRole('button', { name: '起草新版本' })).toBeEnabled();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('仅测试已保存凭据，分开确认登录和注册，关闭登录同步关闭注册', async () => {
    const { fetcher } = editor(enabled);
    const user = userEvent.setup();
    const field = await screen.findByLabelText(/AppSecret/);
    fireEvent.input(field, { target: { value: secret } });
    const connected = {
      ...enabled,
      console: {
        ...enabled.console,
        checkStatus: 'OK',
        checkedAt: new Date().toISOString(),
        checkFresh: true,
        revision: 4,
      },
    };
    fetcher.mockResolvedValueOnce(ok(connected));
    await user.click(button('检测连接'));
    expectCommand(fetcher.mock.calls[1], 'check', { expectedRevision: 3 });
    expect(toggle('新用户自动注册')).toBeDisabled();
    await user.click(toggle('微信登录'));
    expect(screen.getByRole('dialog')).toHaveTextContent(/个人邮箱自助注册/);
    await user.click(inDialog('取消'));
    expect(fetcher).toHaveBeenCalledTimes(2);
    const commands = [
      ['微信登录', true, false],
      ['新用户自动注册', true, true],
      ['微信登录', false, false],
    ] as const;
    for (const [i, [label, wechatLogin, canRegister]] of commands.entries()) {
      await user.click(toggle(label));
      fetcher.mockResolvedValueOnce(
        ok({
          ...connected,
          wechatLogin,
          canRegister,
          console: { ...connected.console, revision: 5 + i },
        }),
      );
      await user.click(inDialog(wechatLogin ? '确认开启' : '确认关闭'));
      expectCommand(fetcher.mock.calls[2 + i], 'switches', {
        expectedRevision: 4 + i,
        wechatLogin,
        canRegister,
      });
      expect(toggle('微信登录')).toHaveAttribute('aria-checked', String(wechatLogin));
      expect(toggle('新用户自动注册')).toHaveAttribute('aria-checked', String(canRegister));
    }
    expect(JSON.stringify(fetcher.mock.calls)).not.toContain(secret);
  });

  it.each([
    ['REJECTED', '凭据未通过核验'],
    ['UNAVAILABLE', '暂时无法连接微信'],
  ])('检测失败 %s 不开放登录或显示供应商原文', async (checkStatus, label) => {
    const { fetcher } = editor(enabled);
    fetcher.mockResolvedValueOnce(
      ok({
        ...enabled,
        console: {
          ...enabled.console,
          revision: 4,
          checkedAt: new Date().toISOString(),
          checkStatus,
          extra: secret,
        },
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: '检测连接' }));
    expect(screen.getByText(new RegExp(label))).toBeVisible();
    expect(toggle('微信登录')).toBeDisabled();
    expect(document.body.textContent).not.toContain(secret);
  });

  it('检测过期仍允许关闭，但禁止新开启注册', async () => {
    editor({
      ...enabled,
      wechatLogin: true,
      console: { ...enabled.console, checkedAt: '2024-01-01T00:00:00Z', checkStatus: 'OK' },
    });
    expect(await screen.findByRole('switch', { name: '微信登录' })).toBeEnabled();
    expect(toggle('新用户自动注册')).toBeDisabled();
    expect(screen.getByText(/请重新检测/)).toBeVisible();
  });

  it('服务端未允许注册时，即使已开启登录并通过检测也禁止注册', async () => {
    editor({
      ...enabled,
      wechatLogin: true,
      console: {
        ...enabled.console,
        checkedAt: new Date().toISOString(),
        checkStatus: 'OK',
        checkFresh: true,
        registrationAllowed: false,
      },
    });
    expect(await screen.findByRole('switch', { name: '新用户自动注册' })).toBeDisabled();
    expect(screen.getByText(/服务器未开放个人账号注册/)).toBeVisible();
  });
});
