// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PosterStudioPage } from './PosterStudioPage';
import { scopedPosterStorageKey } from './context';

const scopeA = JSON.stringify(['user-a', 'org-a']);
const scopeB = JSON.stringify(['user-b', 'org-a']);
function studio(scopeKey = scopeA, route = '/posters') {
  return (
    <MemoryRouter initialEntries={[route]}>
      <PosterStudioPage scopeKey={scopeKey} canGenerateImages={false} />
    </MemoryRouter>
  );
}
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn());
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('后台海报工作室', () => {
  it('不授权 AI 时保持全部 12 个模板，且不检查或调用图片服务', async () => {
    render(studio());
    expect(screen.getAllByRole('tab')).toHaveLength(12);
    expect(screen.getByText(/仅平台管理员可使用 AI 成图/)).toBeVisible();
    expect(screen.getByRole('button', { name: /一键生成海报/ })).toBeDisabled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('日期变化同步星期爆炸标签，复制图片和视频时使用最新内容', async () => {
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const { container } = render(studio());
    fireEvent.change(screen.getByLabelText('比赛日期 *'), { target: { value: '2026-12-02' } });
    fireEvent.change(screen.getAllByLabelText('球队名称 *')[0], {
      target: { value: '小城市测试队' },
    });
    expect(container.querySelector('.scbp-weekday-burst')).toHaveTextContent('周三');
    await user.click(screen.getByRole('button', { name: '复制图片提示词' }));
    expect(copy.mock.calls.at(-1)?.[0]).toContain('小城市测试队');
    expect(copy.mock.calls.at(-1)?.[0]).toContain('周三');
    await user.click(screen.getByRole('button', { name: '复制视频提示词' }));
    expect(copy.mock.calls.at(-1)?.[0]).toContain('Remotion');
    expect(copy.mock.calls.at(-1)?.[0]).toContain('小城市测试队');
  });

  it('模板切换更新所需字段，保留独立多场日期与时间', async () => {
    const user = userEvent.setup();
    render(studio());
    await user.click(screen.getByRole('tab', { name: /双场／多场/ }));
    const dates = screen.getAllByLabelText(/比赛日期 \*/);
    expect(dates.length).toBeGreaterThanOrEqual(2);
    fireEvent.change(dates[1], { target: { value: '2026-12-12' } });
    fireEvent.change(dates[0], { target: { value: '2026-12-03' } });
    expect(dates[1]).toHaveValue('2026-12-12');
    await user.click(screen.getByRole('tab', { name: /终场战报/ }));
    expect(screen.getAllByLabelText(/比分$/)).toHaveLength(2);
  });

  it('切换账号或机构完整重挂载，不读取原站草稿，回到原身份恢复其草稿', () => {
    localStorage.setItem('yuwang-poster-studio:draft:v1', 'invalid legacy data');
    const { rerender } = render(studio());
    expect(screen.queryByText(/草稿读取失败/)).not.toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText('球队名称 *')[0], {
      target: { value: '机构甲专属队' },
    });
    const savedA = localStorage.getItem(scopedPosterStorageKey('poster-draft:v1', scopeA));
    expect(savedA).toContain('机构甲专属队');
    rerender(studio(scopeB));
    expect(screen.getAllByLabelText('球队名称 *')[0]).not.toHaveValue('机构甲专属队');
    fireEvent.change(screen.getAllByLabelText('球队名称 *')[0], {
      target: { value: '账号乙专属队' },
    });
    rerender(studio(scopeA));
    expect(screen.getAllByLabelText('球队名称 *')[0]).toHaveValue('机构甲专属队');
    expect(localStorage.getItem('yuwang-poster-studio:draft:v1')).toBe('invalid legacy data');
    expect(localStorage.getItem(scopedPosterStorageKey('poster-draft:v1', scopeB))).toContain(
      '账号乙专属队',
    );
  });

  it('清空草稿弹窗与下拉 Portal 均位于模块样式容器内', async () => {
    const user = userEvent.setup();
    const { container } = render(studio());
    await user.click(screen.getByRole('button', { name: '清空草稿' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.closest('.scb-poster-studio')).toBe(
      container.querySelector('.scb-poster-studio'),
    );
    await user.click(within(dialog).getByRole('button', { name: '保留草稿' }));
    await user.click(screen.getByRole('combobox', { name: '赛事名称' }));
    expect(screen.getByRole('listbox').closest('.scb-poster-studio')).toBe(
      container.querySelector('.scb-poster-studio'),
    );
  });

  it('内部导航进入排赛预演，赛程保存在本身份且不请求正式赛事接口', async () => {
    const user = userEvent.setup();
    render(studio());
    await user.click(screen.getByRole('link', { name: /赛事赛程/ }));
    expect(screen.getByLabelText('参赛球队')).toBeVisible();
    fireEvent.change(screen.getByLabelText('赛事名称'), { target: { value: '本机宣传预演' } });
    await user.click(screen.getByRole('button', { name: /生成完整赛程/ }));
    expect(screen.getByText(/赛程已生成：/)).toBeVisible();
    expect(
      Object.keys(localStorage).every((key) =>
        key.startsWith(`scb:poster-studio:${encodeURIComponent(scopeA)}:`),
      ),
    ).toBe(true);
    expect(Object.values(localStorage).join(' ')).toContain('本机宣传预演');
    expect(fetch).not.toHaveBeenCalled();
  });
});
