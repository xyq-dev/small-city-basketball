// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PosterStudioContext, scopedPosterStorageKey } from '../context';
import { parseWorkspace, tournamentStorageKey } from '../lib/tournament-workspace';
import { parseDrawBook } from '../lib/tournament-draw';
import { printTournamentPreview } from '../lib/tournament-print';
import TournamentPage from './page';
import DrawWorkspace from './draw-workspace';

vi.mock('../lib/tournament-print', () => ({ printTournamentPreview: vi.fn() }));

const scope = JSON.stringify(['synthetic-user', 'synthetic-org']);
const key = scopedPosterStorageKey(tournamentStorageKey, scope);
const drawKey = scopedPosterStorageKey('tournament-draw:v1', scope);
const context = { scopeKey: scope, canGenerateImages: false, portalContainer: null };
function tournament(route = '/posters/tournament') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <PosterStudioContext.Provider value={context}>
        <TournamentPage />
      </PosterStudioContext.Provider>
    </MemoryRouter>,
  );
}
function draw() {
  return render(
    <PosterStudioContext.Provider value={context}>
      <DrawWorkspace
        eventName="合成测试杯"
        teamNames={['合成甲队', '合成乙队', '合成丙队', '合成丁队']}
        onApplyGroups={vi.fn()}
      />
    </PosterStudioContext.Provider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn());
  URL.createObjectURL = vi.fn(() => 'blob:synthetic-export');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('POSTER02 本机赛程任务分区', () => {
  it('切换设置与球队不复制表单或丢数据，生成后进入真实赛程及排名预演', async () => {
    const user = userEvent.setup();
    const { container } = tournament();
    const eventName = screen.getByLabelText('赛事名称');
    expect(eventName).toBeVisible();
    expect(screen.getByLabelText('参赛球队')).not.toBeVisible();
    fireEvent.change(eventName, { target: { value: '合成四队预演' } });
    await user.click(screen.getByRole('button', { name: '球队与分组' }));
    fireEvent.change(screen.getByLabelText('参赛球队'), {
      target: { value: '甲队\n乙队\n丙队\n丁队' },
    });
    expect(container.querySelectorAll('#team-names')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '赛事设置' }));
    expect(screen.getByLabelText('赛事名称')).toHaveValue('合成四队预演');
    await user.click(screen.getByRole('button', { name: '生成完整赛程' }));
    expect(screen.getByRole('button', { name: '赛程与比分' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const saved = parseWorkspace(localStorage.getItem(key)!);
    expect(saved.tournament?.teams.map((team) => team.name).sort()).toEqual([
      '丁队',
      '丙队',
      '乙队',
      '甲队',
    ]);
    await user.click(screen.getByRole('button', { name: '排名与晋级' }));
    expect(screen.getByRole('button', { name: '积分榜' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '晋级图' })).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    expect(Object.keys(localStorage)).toEqual([key]);
  });

  it('导出菜单保留文字、CSV、打印和JSON，未生成时只允许有效备份操作', async () => {
    const user = userEvent.setup();
    tournament();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: '新建赛事' }));
    await user.click(screen.getByText('导出与备份'));
    expect(screen.getByRole('button', { name: '导出赛程 CSV' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '导出赛事备份 JSON' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '导入备份' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('参赛球队'), {
      target: { value: '甲队\n乙队\n丙队\n丁队' },
    });
    await user.click(screen.getByRole('button', { name: '生成完整赛程' }));
    await user.click(screen.getByRole('button', { name: '导出赛程 CSV' }));
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    const link = vi
      .mocked(HTMLAnchorElement.prototype.click)
      .mock.instances.at(-1)! as HTMLAnchorElement;
    expect(link.download).toMatch(/-赛程\.csv$/);
    await user.click(screen.getByRole('button', { name: '导出赛事备份 JSON' }));
    expect(
      (vi.mocked(HTMLAnchorElement.prototype.click).mock.instances.at(-1)! as HTMLAnchorElement)
        .download,
    ).toMatch(/-赛事备份\.json$/);
    await user.click(screen.getByRole('button', { name: '打印 / 另存 PDF' }));
    expect(printTournamentPreview).toHaveBeenCalledWith(expect.any(HTMLElement));
    expect(screen.getByRole('button', { name: '复制完整赛程' })).toBeEnabled();
  });

  it('导入非法备份不覆盖已生成赛程，新建清空后进入球队填写', async () => {
    const user = userEvent.setup();
    const { container } = tournament();
    await user.click(screen.getByRole('button', { name: '生成完整赛程' }));
    const original = localStorage.getItem(key);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(['invalid'], 'invalid.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => 'invalid' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(
      (await screen.findAllByRole('alert')).some((node) => node.textContent?.includes('导入失败')),
    ).toBe(true);
    expect(localStorage.getItem(key)).toBe(original);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: '新建赛事' }));
    expect(screen.getByRole('button', { name: '球队与分组' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('参赛球队')).toHaveValue('');
    expect(parseWorkspace(localStorage.getItem(key)!).tournament).toBeNull();
  });
});

describe('POSTER02 抽签准备、舞台与历史', () => {
  it('准备编辑不跳离当前区段，逐队揭晓和完整导出仍遵守原锁定边界', async () => {
    const user = userEvent.setup();
    draw();
    fireEvent.change(screen.getByLabelText('赛事名称'), { target: { value: '修改后的合成杯' } });
    expect(screen.getByRole('button', { name: '抽签准备' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('赛事名称')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '前往舞台核对名单与规则' }));
    await user.click(screen.getByRole('button', { name: '确认名单，开始抽签' }));
    expect(screen.getByRole('button', { name: '确认锁定并开始' })).toBeDisabled();
    await user.click(
      screen.getByRole('checkbox', { name: '名单及规则已公开确认，锁定后不临时换队' }),
    );
    await user.click(screen.getByRole('button', { name: '确认锁定并开始' }));
    await user.click(screen.getByRole('button', { name: '抽下一队' }));
    const book = parseDrawBook(localStorage.getItem(drawKey)!);
    const active = book.rounds[0];
    expect(active.revealed).toBe(1);
    await user.click(screen.getByRole('button', { name: '结果与历史' }));
    const result = screen.getByLabelText('抽签结果文字（仅含已揭晓球队）');
    expect((result as HTMLTextAreaElement).value).toContain(active.entries[0].team);
    for (const entry of active.entries.slice(1)) {
      expect((result as HTMLTextAreaElement).value).not.toContain(entry.team);
    }
    expect(screen.getByRole('button', { name: '下载结果图片' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '揭晓舞台' }));
    await user.click(screen.getByRole('button', { name: '一键揭晓' }));
    await user.click(screen.getByRole('button', { name: '结果与历史' }));
    expect(screen.getByRole('button', { name: '下载结果图片' })).toBeEnabled();
    expect(parseDrawBook(localStorage.getItem(drawKey)!).rounds[0].revealed).toBe(4);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('更改锁定种子先进入原因归档，保留原轮次后返回准备', async () => {
    const user = userEvent.setup();
    draw();
    await user.click(screen.getByRole('button', { name: '揭晓舞台' }));
    await user.click(screen.getByRole('button', { name: '确认名单，开始抽签' }));
    await user.click(
      screen.getByRole('checkbox', { name: '名单及规则已公开确认，锁定后不临时换队' }),
    );
    await user.click(screen.getByRole('button', { name: '确认锁定并开始' }));
    const original = parseDrawBook(localStorage.getItem(drawKey)!).activeId;
    await user.click(screen.getByRole('button', { name: '抽签准备' }));
    await user.click(screen.getByRole('button', { name: '归档并修改种子' }));
    expect(screen.getByRole('button', { name: '结果与历史' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '确认并保留原记录' })).toBeDisabled();
    await user.type(screen.getByLabelText('原因'), '合成调整原因');
    await user.click(screen.getByRole('button', { name: '确认并保留原记录' }));
    const book = parseDrawBook(localStorage.getItem(drawKey)!);
    expect(book.activeId).toBeNull();
    expect(book.rounds).toHaveLength(1);
    expect(book.rounds[0].id).toBe(original);
    expect(book.rounds[0].redrawReason).toBe('合成调整原因');
    expect(book.rounds[0].closedAt).toBeTruthy();
    expect(screen.getByRole('button', { name: '抽签准备' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
