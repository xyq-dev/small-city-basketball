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
async function chooseTemplate(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(screen.getByRole('button', { name: '更换模板' }));
  await user.click(
    within(screen.getByRole('dialog', { name: '选择海报模板' })).getByRole('button', { name }),
  );
}
async function section(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(
    within(screen.getByRole('navigation', { name: '编辑区段' })).getByRole('button', {
      name,
    }),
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
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  Element.prototype.hasPointerCapture = vi.fn(() => false);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('后台海报工作室', () => {
  it('不授权 AI 时保持全部 12 个模板，且不检查或调用图片服务', async () => {
    const user = userEvent.setup();
    render(studio());
    await user.click(screen.getByRole('button', { name: '更换模板' }));
    const chooser = screen.getByRole('dialog', { name: '选择海报模板' });
    expect(within(chooser).getAllByRole('button', { pressed: false })).toHaveLength(11);
    expect(within(chooser).getAllByRole('button', { pressed: true })).toHaveLength(1);
    await user.click(within(chooser).getByRole('button', { name: '关闭模板选择' }));
    await section(user, '输出');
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
    await section(user, '输出');
    await user.click(screen.getByRole('button', { name: '复制图片提示词' }));
    expect(copy.mock.calls.at(-1)?.[0]).toContain('小城市测试队');
    expect(copy.mock.calls.at(-1)?.[0]).toContain('周三');
    await user.click(screen.getByRole('button', { name: '复制视频提示词' }));
    expect(copy.mock.calls.at(-1)?.[0]).toContain('Remotion');
    expect(copy.mock.calls.at(-1)?.[0]).toContain('小城市测试队');
  });

  it.each([
    {
      title: '终场客队获胜',
      template: /终场战报/,
      homeScore: '70',
      awayScore: '82',
      result: '海港队获胜',
    },
    {
      title: '终场平局',
      template: /终场战报/,
      homeScore: '78',
      awayScore: '78',
      result: '双方战平',
    },
    {
      title: '进行中客队领先',
      template: /实时赛况/,
      homeScore: '31',
      awayScore: '40',
      result: null,
    },
  ])(
    '$title 的图片与视频提示词只使用实际参赛队和比赛结果',
    async ({ template, homeScore, awayScore, result }) => {
      const user = userEvent.setup();
      const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      render(studio());
      await chooseTemplate(user, template);
      fireEvent.change(screen.getAllByLabelText('球队名称 *')[0], { target: { value: '山城队' } });
      fireEvent.change(screen.getAllByLabelText('球队名称 *')[1], { target: { value: '海港队' } });
      fireEvent.change(screen.getAllByLabelText('球服／队名字色 *')[0], {
        target: { value: '红色' },
      });
      fireEvent.change(screen.getAllByLabelText('球服／队名字色 *')[1], {
        target: { value: '蓝色' },
      });
      fireEvent.change(screen.getByLabelText('山城队比分'), { target: { value: homeScore } });
      fireEvent.change(screen.getByLabelText('海港队比分'), { target: { value: awayScore } });
      await section(user, '输出');
      await user.click(screen.getByRole('button', { name: '复制图片提示词' }));
      const poster = copy.mock.calls.at(-1)?.[0] ?? '';
      expect(poster).toContain('山城队球员穿红色球服、海港队球员穿蓝色球服');
      expect(poster).toContain('优先表现山城队球员');
      expect(poster).not.toContain('整体必须贴近用户提供的渔网杯／青锋队系列参考图');
      await user.click(screen.getByRole('button', { name: '复制视频提示词' }));
      const video = copy.mock.calls.at(-1)?.[0] ?? '';
      expect(video).toContain('small-city-basketball-video 创建项目');
      expect(video).not.toContain('yuwang-basketball-video 创建项目');
      for (const prompt of [poster, video]) {
        expect(prompt).toContain(`山城队 ${homeScore} : ${awayScore} 海港队`);
        expect(prompt).not.toContain('青锋队球员');
        expect(prompt).not.toContain('强调青锋获胜');
        expect(prompt).not.toContain('山城队获胜');
        if (result === '海港队获胜') {
          expect(prompt).toContain('结果：海港队获胜');
          expect(prompt).toContain('胜利效果仅用于实际获胜球队海港队');
        } else if (result === '双方战平') {
          expect(prompt).toContain('结果：双方战平');
          expect(prompt).toContain('平局不得出现任一队获胜、奖杯或胜利横幅');
          expect(prompt).not.toContain('海港队获胜');
        } else {
          expect(prompt).toContain(
            '比赛尚未结束，只展示当前比分或领先关系，不得宣告胜者或使用终场胜利效果',
          );
          expect(prompt).not.toContain('海港队获胜');
          expect(prompt).not.toContain('比赛结果：');
        }
      }
      if (result === '双方战平') {
        await section(user, '样式与素材');
        const materialField = screen.getByText('人物素材').parentElement!;
        await user.click(within(materialField).getByRole('combobox'));
        await user.click(screen.getByRole('option', { name: '不使用人物照片' }));
        await section(user, '输出');
        await user.click(screen.getByRole('button', { name: '复制图片提示词' }));
        const noPeoplePoster = copy.mock.calls.at(-1)?.[0] ?? '';
        expect(noPeoplePoster).toContain('用 Logo、篮球、球场和抽象能量效果完成主视觉');
        expect(noPeoplePoster).not.toContain('用 Logo、篮球、球场、奖杯');
        await user.click(screen.getByRole('button', { name: '复制视频提示词' }));
        const noPeopleVideo = copy.mock.calls.at(-1)?.[0] ?? '';
        expect(noPeopleVideo).toContain('以官方 Logo、篮球、篮筐、球场与抽象能量效果完成画面');
        expect(noPeopleVideo).not.toContain('以官方 Logo、篮球、篮筐、球场、奖杯');
        for (const prompt of [noPeoplePoster, noPeopleVideo]) {
          expect(prompt).toContain('平局不得出现任一队获胜、奖杯或胜利横幅');
          expect(prompt).not.toContain('山城队获胜');
          expect(prompt).not.toContain('海港队获胜');
        }
      }
    },
  );

  it('模板切换更新所需字段，保留独立多场日期与时间', async () => {
    const user = userEvent.setup();
    render(studio());
    await chooseTemplate(user, /双场／多场/);
    const dates = screen.getAllByLabelText(/比赛日期 \*/);
    expect(dates.length).toBeGreaterThanOrEqual(2);
    fireEvent.change(dates[1], { target: { value: '2026-12-12' } });
    fireEvent.change(dates[0], { target: { value: '2026-12-03' } });
    expect(dates[1]).toHaveValue('2026-12-12');
    await chooseTemplate(user, /终场战报/);
    expect(screen.getAllByLabelText(/比分$/)).toHaveLength(2);
  });

  it.each(['多场预告', '多场战报', '多日赛程（单张）'])(
    '%s 只有一份字段，逐场日期/时间与预览、两类复制使用相同数据',
    async (mode) => {
      const user = userEvent.setup();
      const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      const { container } = render(studio());
      fireEvent.change(screen.getAllByLabelText('球队名称 *')[0], {
        target: { value: '单场独立队' },
      });
      await chooseTemplate(user, /双场／多场/);
      if (mode !== '多场预告') {
        await user.click(within(screen.getByText('呈现方式').parentElement!).getByRole('combobox'));
        await user.click(screen.getByRole('option', { name: mode }));
      }
      expect(container.querySelector('.scbp-uir-editor')).toBeNull();
      expect(container.querySelectorAll('.scbp-poster-preview')).toHaveLength(1);
      expect(screen.getAllByLabelText('球队名称 *')).toHaveLength(4);
      const names = screen.getAllByLabelText('球队名称 *');
      for (const [index, value] of ['山城一队', '河畔一队', '山城二队', '河畔二队'].entries())
        fireEvent.change(names[index], { target: { value } });
      fireEvent.change(screen.getByLabelText('第一场比赛日期 *'), {
        target: { value: '2027-02-03' },
      });
      fireEvent.change(screen.getByLabelText('第二场比赛日期 *'), {
        target: { value: '2027-02-12' },
      });
      const times = screen.getAllByLabelText('开赛时间');
      fireEvent.change(times[0], { target: { value: '18:20' } });
      fireEvent.change(times[1], { target: { value: '20:45' } });
      fireEvent.change(screen.getByLabelText('第一场比赛日期 *'), {
        target: { value: '2027-02-04' },
      });
      expect(screen.getByLabelText('第二场比赛日期 *')).toHaveValue('2027-02-12');
      const preview = screen.getByLabelText('结构预览');
      for (const value of ['山城一队', '河畔二队', '18:20', '20:45'])
        expect(preview).toHaveTextContent(value);
      await section(user, '输出');
      for (const label of ['复制图片提示词', '复制视频提示词']) {
        await user.click(screen.getByRole('button', { name: label }));
        const text = copy.mock.calls.at(-1)?.[0] ?? '';
        for (const value of [
          '山城一队',
          '河畔一队',
          '山城二队',
          '河畔二队',
          '2027年2月4日',
          '2027年2月12日',
          '18:20',
          '20:45',
        ])
          expect(text).toContain(value);
        expect(text).not.toContain('单场独立队');
      }
      await section(user, '内容');
      await user.click(screen.getByRole('button', { name: '删除第二场' }));
      expect(screen.getAllByLabelText('球队名称 *')).toHaveLength(2);
      await chooseTemplate(user, /单场预告/);
      expect(screen.getAllByLabelText('球队名称 *')[0]).toHaveValue('单场独立队');
    },
  );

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
    await user.click(screen.getByText('草稿操作'));
    await user.click(screen.getByRole('button', { name: '清空草稿' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.closest('.scb-poster-studio')).toBe(
      container.querySelector('.scb-poster-studio'),
    );
    await user.click(within(dialog).getByRole('button', { name: '保留草稿' }));
    await section(user, '样式与素材');
    await user.click(screen.getByRole('combobox', { name: '场景氛围' }));
    expect(screen.getByRole('listbox').closest('.scb-poster-studio')).toBe(
      container.querySelector('.scb-poster-studio'),
    );
  });

  it('内部导航进入排赛预演，赛程保存在本身份且不请求正式赛事接口', async () => {
    const user = userEvent.setup();
    render(studio());
    await user.click(screen.getByRole('link', { name: /赛事赛程/ }));
    fireEvent.change(screen.getByLabelText('赛事名称'), { target: { value: '本机宣传预演' } });
    const groups = screen.queryByRole('button', { name: '球队与分组' });
    if (groups) await user.click(groups);
    expect(screen.getByLabelText('参赛球队')).toBeVisible();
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
  it('剪贴板和兼容复制都失败时保留可选取文本，不误报成功', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn(() => false),
    });
    render(studio());
    fireEvent.change(screen.getAllByLabelText('球队名称 *')[0], {
      target: { value: '手动恢复队' },
    });
    await section(user, '输出');
    await user.click(screen.getByRole('button', { name: '复制图片提示词' }));
    expect(screen.queryByRole('button', { name: '图片已复制 ✓' })).not.toBeInTheDocument();
    const manual = screen.getByRole('textbox', { name: '手动复制提示词' });
    expect((manual as HTMLTextAreaElement).value).toContain('手动恢复队');
    expect(screen.getAllByLabelText('球队名称 *')[0]).toHaveValue('手动恢复队');
  });

  it('模板筛选无结果可清空，切换区段与手机核对不改变唯一表单', async () => {
    const user = userEvent.setup();
    const { container } = render(studio());
    fireEvent.change(screen.getAllByLabelText('球队名称 *')[0], { target: { value: '保留队' } });
    await user.click(screen.getByRole('button', { name: '更换模板' }));
    const dialog = screen.getByRole('dialog', { name: '选择海报模板' });
    await user.type(within(dialog).getByRole('textbox', { name: '搜索海报模板' }), '不存在模板');
    expect(within(dialog).getByText('没有找到匹配的模板')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: '清空搜索' }));
    await user.click(within(dialog).getByRole('button', { name: '关闭模板选择' }));
    await section(user, '样式与素材');
    await section(user, '输出');
    await section(user, '内容');
    await user.click(screen.getByRole('button', { name: '核对预览' }));
    expect(container.querySelector('.scbp-editor-v2')).toHaveClass('is-reviewing');
    await user.click(screen.getByRole('button', { name: '返回编辑' }));
    expect(screen.getAllByLabelText('球队名称 *')[0]).toHaveValue('保留队');
    expect(container.querySelectorAll('[aria-label="海报编辑"]')).toHaveLength(1);
    expect(container.querySelectorAll('.scbp-poster-preview')).toHaveLength(1);
  });
  it('单场核心输入按赛事名、日期时间、主客球服色、地点排列且草稿操作渐进展开', async () => {
    const user = userEvent.setup();
    render(studio());
    const name = screen.getByLabelText('赛事名称');
    const date = screen.getByLabelText('比赛日期 *');
    const time = screen.getByLabelText('开赛时间');
    const teams = screen.getAllByLabelText('球队名称 *');
    const venue = screen.getByLabelText('比赛地点');
    const after = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(name, date)).toBe(true);
    expect(after(date, time)).toBe(true);
    expect(after(time, teams[0])).toBe(true);
    expect(after(teams[1], venue)).toBe(true);
    expect(screen.getByLabelText('日期对应星期')).toHaveTextContent(/^周/);
    expect(screen.getByLabelText('日期对应星期').tagName).toBe('SPAN');
    expect(screen.getByRole('button', { name: '清空草稿' }).closest('details')).not.toHaveAttribute(
      'open',
    );
    await user.click(screen.getByText('草稿操作'));
    expect(screen.getByRole('button', { name: '清空草稿' })).toBeVisible();
  });
});
