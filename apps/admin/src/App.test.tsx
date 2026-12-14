// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createMemoryEventRepository } from './domain/repository';
import type { CreateEventInput, EventRecord, EventRepository } from './domain/types';

const draft: EventRecord = {
  id: 'test-draft',
  name: '组件验证赛事',
  startDate: '2026-11-12',
  endDate: '2026-11-19',
  timezone: 'Asia/Shanghai',
  venueName: null,
  format: 'ROUND_ROBIN',
  status: 'DRAFT',
  version: 1,
  createdAt: '2026-10-22T04:00:00.000Z',
  updatedAt: '2026-10-22T04:00:00.000Z',
};
const draftInput: CreateEventInput = {
  name: draft.name,
  startDate: draft.startDate,
  endDate: draft.endDate,
  timezone: draft.timezone,
  venueName: '',
  format: draft.format,
};

function renderAt(path: string, repository: EventRepository) {
  window.history.replaceState({}, '', path);
  return render(<App repository={repository} />);
}

async function fillValidForm(name: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/赛事名称/), name);
  await user.type(screen.getByLabelText(/开始日期/), '2026-11-12');
  await user.type(screen.getByLabelText(/结束日期/), '2026-11-19');
  return user;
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

describe('真实页面的服务失败与恢复', () => {
  it('移动导航锁定背景滚动，Escape与遮罩关闭后返回焦点，进入页面后恢复滚动', async () => {
    const repository = createMemoryEventRepository({ seed: [draft], latencyMs: 0 });
    document.body.style.overflow = 'auto';
    renderAt('/events', repository);
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: '打开导航' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-controls', 'workspace-navigation');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(document.body.style.overflow).toBe('hidden');
    await waitFor(() => expect(screen.getByRole('button', { name: '关闭导航' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '机构工作台导航' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe('auto');
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: '关闭导航遮罩' }));
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe('auto');
    await user.click(trigger);
    const navigation = screen.getByRole('dialog', { name: '机构工作台导航' });
    await user.click(within(navigation).getByRole('link', { name: '小城市篮球工作总览' }));
    expect(window.location.pathname).toBe('/');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });

  it('移动导航在卸载或恢复桌面视口时释放滚动锁', async () => {
    let viewportChanged: (() => void) | undefined;
    const media = {
      matches: true,
      addEventListener: vi.fn((_type: string, listener: () => void) => {
        viewportChanged = listener;
      }),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => media),
    );
    const repository = createMemoryEventRepository({ seed: [draft], latencyMs: 0 });
    const mounted = renderAt('/events', repository);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '打开导航' }));
    expect(document.body.style.overflow).toBe('hidden');
    act(() => {
      media.matches = false;
      viewportChanged?.();
    });
    expect(screen.queryByRole('dialog', { name: '机构工作台导航' })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    await user.click(screen.getByRole('button', { name: '打开导航' }));
    mounted.unmount();
    expect(document.body.style.overflow).toBe('');
    expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('移动导航焦点尚未移入抽屉时Escape也能关闭并恢复滚动', async () => {
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    document.body.style.overflow = 'auto';
    renderAt('/events', createMemoryEventRepository({ seed: [draft], latencyMs: 0 }));
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: '打开导航' });
    await user.click(trigger);
    expect(trigger).toHaveFocus();
    expect(screen.getByRole('dialog', { name: '机构工作台导航' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '机构工作台导航' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe('auto');
    const laterEscape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(laterEscape);
    expect(laterEscape.defaultPrevented).toBe(false);
    document.body.style.overflow = '';
  });

  it('赛事列表读取失败时显示错误，重试后显示返回的数据', async () => {
    const repository = createMemoryEventRepository({ seed: [draft], latencyMs: 0 });
    const list = vi
      .fn<EventRepository['list']>()
      .mockRejectedValueOnce(new Error('列表服务暂不可用'))
      .mockResolvedValue([draft]);
    renderAt('/events', { ...repository, list });

    expect(await screen.findByRole('alert')).toHaveTextContent('列表服务暂不可用');
    await userEvent.setup().click(screen.getByRole('button', { name: '重新加载' }));
    expect(await screen.findByRole('link', { name: draft.name })).toBeVisible();
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('详情读取失败不会冒用列表数据，显式重试才恢复', async () => {
    const repository = createMemoryEventRepository({ seed: [draft], latencyMs: 0 });
    const get = vi
      .fn<EventRepository['get']>()
      .mockRejectedValueOnce(new Error('详情读取失败'))
      .mockResolvedValue(draft);
    renderAt('/events/test-draft', { ...repository, get });

    expect(await screen.findByRole('alert')).toHaveTextContent('详情读取失败');
    expect(screen.queryByRole('button', { name: '编辑草稿' })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: '重新加载' }));
    expect(await screen.findByRole('heading', { level: 1, name: draft.name })).toBeVisible();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('保存失败保留用户输入，重试成功后进入真实创建记录的详情', async () => {
    const repository = createMemoryEventRepository({ seed: [], latencyMs: 0 });
    const create = vi
      .fn<EventRepository['create']>()
      .mockRejectedValueOnce(new Error('模拟保存服务失败'))
      .mockImplementation(repository.create);
    renderAt('/events/new', { ...repository, create });
    const user = await fillValidForm('可恢复的赛事');
    await user.type(screen.getByLabelText(/比赛地点/), '测试体育馆');
    await user.click(screen.getByRole('button', { name: '保存草稿' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('模拟保存服务失败');
    expect(screen.getByLabelText(/赛事名称/)).toHaveValue('可恢复的赛事');
    expect(screen.getByLabelText(/比赛地点/)).toHaveValue('测试体育馆');
    await user.click(screen.getByRole('button', { name: '保存草稿' }));
    expect(await screen.findByRole('heading', { level: 1, name: '可恢复的赛事' })).toBeVisible();
    expect(create).toHaveBeenCalledTimes(2);
    expect(await repository.list()).toHaveLength(1);
  });

  it('草稿冲突保留输入并阻止旧版本重试，显式读取后用最新版本重新编辑', async () => {
    const repository = createMemoryEventRepository({ seed: [draft], latencyMs: 0 });
    const updateDraft = vi.fn(repository.updateDraft);
    renderAt('/events/test-draft', { ...repository, updateDraft });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '编辑草稿' }));
    await user.clear(screen.getByLabelText(/赛事名称/));
    await user.type(screen.getByLabelText(/赛事名称/), '我尚未保存的名称');
    await repository.updateDraft(draft.id, { ...draftInput, name: '他人已保存的名称' }, 1);
    await user.click(screen.getByRole('button', { name: '保存修改' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('赛事已被其他人更新');
    expect(screen.getByLabelText(/赛事名称/)).toHaveValue('我尚未保存的名称');
    expect(screen.getByRole('button', { name: '保存修改' })).toBeDisabled();
    await user.type(screen.getByLabelText(/比赛地点/), '仍可整理的本地内容');
    expect(screen.getByRole('alert')).toHaveTextContent('赛事已被其他人更新');
    await user.click(screen.getByRole('button', { name: '保存修改' }));
    expect(updateDraft).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '放弃本次修改并读取最新赛事' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: '他人已保存的名称' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: '编辑草稿' }));
    expect(screen.getByLabelText(/赛事名称/)).toHaveValue('他人已保存的名称');
    await user.clear(screen.getByLabelText(/赛事名称/));
    await user.type(screen.getByLabelText(/赛事名称/), '核对后重新编辑的名称');
    await user.click(screen.getByRole('button', { name: '保存修改' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: '核对后重新编辑的名称' }),
    ).toBeVisible();
    expect(updateDraft).toHaveBeenLastCalledWith(
      draft.id,
      expect.objectContaining({ name: '核对后重新编辑的名称' }),
      2,
    );
  });

  it('冲突后取消会重新读取，读取失败时不允许重开旧赛事，重试后才恢复最新版本', async () => {
    const repository = createMemoryEventRepository({ seed: [draft], latencyMs: 0 });
    const get = vi.fn(repository.get);
    const updateDraft = vi.fn(repository.updateDraft);
    renderAt('/events/test-draft', { ...repository, get, updateDraft });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '编辑草稿' }));
    await repository.updateDraft(draft.id, { ...draftInput, name: '取消后应读取的最新名称' }, 1);
    await user.click(screen.getByRole('button', { name: '保存修改' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('赛事已被其他人更新');
    get.mockRejectedValueOnce(new Error('最新赛事读取失败'));
    await user.click(screen.getByRole('button', { name: '取消' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('最新赛事读取失败');
    expect(screen.queryByRole('button', { name: '编辑草稿' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '保存修改' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '重新加载' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: '取消后应读取的最新名称' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: '编辑草稿' }));
    expect(screen.getByLabelText(/赛事名称/)).toHaveValue('取消后应读取的最新名称');
    await user.type(screen.getByLabelText(/比赛地点/), '核对后的地点');
    await user.click(screen.getByRole('button', { name: '保存修改' }));
    await screen.findByRole('heading', { level: 1, name: '取消后应读取的最新名称' });
    expect(updateDraft).toHaveBeenLastCalledWith(
      draft.id,
      expect.objectContaining({ venueName: '核对后的地点' }),
      2,
    );
  });

  it('保存请求未完成时禁用提交，重复点击不创建第二条赛事', async () => {
    const repository = createMemoryEventRepository({ seed: [], latencyMs: 0 });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const create = vi.fn(async (input: CreateEventInput) => {
      await gate;
      return repository.create(input);
    });
    renderAt('/events/new', { ...repository, create });
    const user = await fillValidForm('仅创建一次');
    await user.click(screen.getByRole('button', { name: '保存草稿' }));

    const saving = screen.getByRole('button', { name: '正在保存…' });
    expect(saving).toBeDisabled();
    expect(screen.getByRole('button', { name: '取消' })).toBeDisabled();
    await user.click(saving);
    expect(create).toHaveBeenCalledTimes(1);

    await act(async () => {
      release();
    });
    expect(await screen.findByRole('heading', { level: 1, name: '仅创建一次' })).toBeVisible();
    expect(await repository.list()).toHaveLength(1);
  });

  it('保存期间离开创建页后，旧请求完成不抢导航且创建结果仍可查询', async () => {
    const repository = createMemoryEventRepository({ seed: [], latencyMs: 0 });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const create = vi.fn(async (input: CreateEventInput) => {
      await gate;
      return repository.create(input);
    });
    renderAt('/events/new', { ...repository, create });
    const user = await fillValidForm('后台完成的赛事');
    await user.click(screen.getByRole('button', { name: '保存草稿' }));
    expect(create).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('link', { name: '赛事中心' }));
    expect(await screen.findByRole('heading', { level: 1, name: '赛事管理' })).toBeVisible();

    let created!: EventRecord;
    await act(async () => {
      release();
      created = await create.mock.results[0]!.value;
    });

    expect(window.location.pathname).toBe('/events');
    expect(screen.getByRole('heading', { level: 1, name: '赛事管理' })).toBeVisible();
    expect(
      screen.queryByRole('heading', { level: 1, name: '后台完成的赛事' }),
    ).not.toBeInTheDocument();
    expect(await repository.get(created.id)).toMatchObject({
      name: '后台完成的赛事',
      status: 'DRAFT',
    });
    expect(await repository.list()).toHaveLength(1);
  });

  it('表单完整保留80个emoji名称，81个码点时阻止保存', async () => {
    const repository = createMemoryEventRepository({ seed: [], latencyMs: 0 });
    renderAt('/events/new', repository);
    const eightyEmoji = '🏀'.repeat(80);
    const user = await fillValidForm(eightyEmoji);
    expect(screen.getByLabelText(/赛事名称/)).toHaveValue(eightyEmoji);
    expect(screen.getByText('80/80', { exact: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '保存草稿' }));
    expect(await screen.findByRole('heading', { level: 1, name: eightyEmoji })).toBeVisible();

    await user.click(screen.getByRole('link', { name: '赛事中心' }));
    await user.click(screen.getByRole('link', { name: '创建赛事' }));
    const tooLong = 'A'.repeat(81);
    await fillValidForm(tooLong);
    await user.click(screen.getByRole('button', { name: '保存草稿' }));
    expect(screen.getByText('赛事名称最多80个字符', { exact: true })).toBeVisible();
    expect(screen.getByLabelText(/赛事名称/)).toHaveValue(tooLong);
    expect(await repository.list()).toHaveLength(1);
  });
});

describe('未知功能路由', () => {
  it.each(['/roadmap/constructor', '/roadmap/toString'])(
    '%s 返回可恢复的未找到页面，不将继承属性当作功能配置',
    async (path) => {
      const repository = createMemoryEventRepository({ seed: [], latencyMs: 0 });
      renderAt(path, repository);

      expect(screen.getByRole('heading', { level: 1, name: '这个页面还没有开场' })).toBeVisible();
      await userEvent.setup().click(screen.getByRole('link', { name: '返回工作总览' }));
      expect(window.location.pathname).toBe('/');
      expect(screen.getByRole('heading', { level: 1, name: /今天，把比赛安排好/ })).toBeVisible();
    },
  );
});
