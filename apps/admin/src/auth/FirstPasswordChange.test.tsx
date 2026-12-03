// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RuntimeApp from '../RuntimeApp';
import { createApiClient } from '../api/client';

const restricted = {
  user: {
    id: 'first-password-user',
    email: 'first-password@example.test',
    displayName: '合成管理员',
  },
  organizations: [],
  teamContexts: [],
  passwordChangeRequired: true,
};
const ordinary = {
  ...restricted,
  passwordChangeRequired: false,
  organizations: [{ id: 'first-password-org', name: '合成机构', role: 'ORG_OWNER' }],
};
function ok(data: unknown) {
  return new Response(JSON.stringify({ data, meta: { requestId: 'first-password-test' } }));
}
function fail(status: number, code: string, message = 'untrusted-secret-canary') {
  return new Response(JSON.stringify({ error: { code, message } }), { status });
}
function fill(
  current = 'Synthetic temporary 2026',
  next = 'Synthetic replacement 2026',
  confirm = next,
) {
  fireEvent.change(screen.getByLabelText('临时密码'), { target: { value: current } });
  fireEvent.change(screen.getByLabelText('新密码', { exact: true }), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('确认新密码'), { target: { value: confirm } });
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  window.history.replaceState({}, '', '/');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('first-login password gate', () => {
  it.each(['/events/new', '/posters', '/platform/commerce', '/system/storage', '/players'])(
    'renders only the password gate after loading a restricted session at %s',
    async (path) => {
      window.history.replaceState({}, '', path);
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok(restricted));
      render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
      expect(await screen.findByRole('heading', { name: '设置你的新密码' })).toBeVisible();
      expect(screen.getByText('临时密码仅用于首次验证，修改后才能进入工作台')).toBeVisible();
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('工作空间')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '个人 ID / 邀请' })).not.toBeInTheDocument();
      expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/v1/auth/session']);
    },
  );

  it('accepts a restricted login without showing business data or writing credentials to storage', async () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem');
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (url === '/v1/auth/session') return fail(401, 'UNAUTHENTICATED');
      if (url === '/v1/auth/capabilities')
        return ok({ canRegisterOrganization: false, canRegisterParticipant: false });
      return ok(restricted);
    });
    render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/邮箱或用户名/), 'admin');
    await user.type(screen.getByLabelText('密码', { exact: true }), 'Synthetic temporary 2026');
    await user.click(screen.getByRole('button', { name: '登录工作台' }));
    expect(await screen.findByRole('heading', { name: '设置你的新密码' })).toBeVisible();
    expect(screen.getByLabelText('临时密码')).toHaveValue('');
    expect(storage).not.toHaveBeenCalled();
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('/orgs/'))).toBe(false);
  });

  it('checks length, reuse and confirmation; permits paste and password-manager autocomplete', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok(restricted));
    render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
    await screen.findByRole('heading', { name: '设置你的新密码' });
    const submit = screen.getByRole('button', { name: '设置新密码并重新登录' });
    fill('temporary', 'short', 'short');
    fireEvent.click(submit);
    expect(screen.getByText('新密码需为12–128个字符')).toBeVisible();
    fill('same password 2026', 'same password 2026');
    fireEvent.click(submit);
    expect(screen.getByText('新密码不能与临时密码相同')).toBeVisible();
    fill('temporary', 'Synthetic replacement 2026', 'different password 2026');
    fireEvent.click(submit);
    expect(screen.getByText('两次输入的新密码不一致')).toBeVisible();
    expect(screen.getByLabelText('临时密码')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('新密码', { exact: true })).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('新密码', { exact: true }));
    await user.paste('Synthetic pasted password 2026');
    expect(screen.getByLabelText('新密码', { exact: true })).toHaveValue(
      'Synthetic pasted password 2026',
    );
    await user.click(screen.getByRole('button', { name: '显示临时密码' }));
    expect(screen.getByLabelText('临时密码')).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: '隐藏临时密码' }));
    expect(screen.getByLabelText('临时密码')).toHaveAttribute('type', 'password');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('locks duplicate submissions and sign-out during a change, preserves fixed safe errors, then clears session on success', async () => {
    let resolve: (value: Response) => void = () => {};
    let attempts = 0;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (url === '/v1/auth/session') return ok(restricted);
      if (url === '/v1/auth/capabilities')
        return ok({ canRegisterOrganization: false, canRegisterParticipant: false });
      if (url === '/v1/auth/change-password') {
        attempts += 1;
        if (attempts > 1) return ok({ changed: true });
        return new Promise<Response>((done) => {
          resolve = done;
        });
      }
      return ok(null);
    });
    render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
    await screen.findByRole('heading', { name: '设置你的新密码' });
    fill();
    const submit = screen.getByRole('button', { name: '设置新密码并重新登录' });
    fireEvent.submit(submit.closest('form')!);
    fireEvent.submit(submit.closest('form')!);
    expect(attempts).toBe(1);
    expect(submit).toBeDisabled();
    expect(screen.getByRole('button', { name: '退出登录' })).toBeDisabled();
    await act(async () => resolve(fail(422, 'CURRENT_PASSWORD_INVALID')));
    expect(await screen.findByRole('alert')).toHaveTextContent('临时密码不正确，请重新输入。');
    expect(screen.queryByText('untrusted-secret-canary')).not.toBeInTheDocument();
    expect(screen.getByLabelText('临时密码')).toHaveValue('Synthetic temporary 2026');
    fireEvent.click(submit);
    expect(await screen.findByRole('heading', { name: '欢迎回到你的主场' })).toBeVisible();
    expect(
      screen.getByText('新密码已设置，所有旧会话已退出，请使用新密码重新登录。'),
    ).toHaveAttribute('role', 'status');
    expect(screen.queryByLabelText('临时密码')).not.toBeInTheDocument();
    expect(screen.getByLabelText('密码', { exact: true })).toHaveValue('');
    expect(window.location.pathname).toBe('/');
    expect(fetcher.mock.calls.some(([url]) => url === '/v1/auth/login')).toBe(false);
  });

  it('supports leaving the restricted session using the regular logout API', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (url === '/v1/auth/session') return ok(restricted);
      if (url === '/v1/auth/capabilities')
        return ok({ canRegisterOrganization: false, canRegisterParticipant: false });
      return ok(null);
    });
    render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
    fireEvent.click(await screen.findByRole('button', { name: '退出登录' }));
    expect(await screen.findByRole('heading', { name: '欢迎回到你的主场' })).toBeVisible();
    expect(fetcher.mock.calls.find(([url]) => url === '/v1/auth/logout')?.[1]?.method).toBe('POST');
  });

  it('hides an old business view immediately on PASSWORD_CHANGE_REQUIRED and rereads session', async () => {
    let reads = 0;
    let resolve: (value: Response) => void = () => {};
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (url === '/v1/auth/session') {
        reads += 1;
        return reads === 1
          ? ok(ordinary)
          : new Promise<Response>((done) => {
              resolve = done;
            });
      }
      return fail(403, 'PASSWORD_CHANGE_REQUIRED');
    });
    render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
    await waitFor(() => expect(reads).toBe(2));
    expect(screen.getByRole('heading', { name: '正在连接你的工作台' })).toBeVisible();
    expect(screen.queryByLabelText('切换机构')).not.toBeInTheDocument();
    await act(async () => resolve(ok(restricted)));
    expect(await screen.findByRole('heading', { name: '设置你的新密码' })).toBeVisible();
    expect(screen.queryByLabelText('切换机构')).not.toBeInTheDocument();
  });

  it('does not redirect an ordinary user on an unrelated permission error', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        url === '/v1/auth/session' ? ok(ordinary) : fail(403, 'FORBIDDEN', '权限不足'),
      );
    render(<RuntimeApp mode="api" client={createApiClient({ fetcher })} />);
    expect(await screen.findByLabelText('切换机构')).toBeVisible();
    expect(screen.queryByRole('heading', { name: '设置你的新密码' })).not.toBeInTheDocument();
    expect(fetcher.mock.calls.filter(([url]) => url === '/v1/auth/session')).toHaveLength(1);
  });
});
