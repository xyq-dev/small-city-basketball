// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as scoring from '../api/scoring';
import { ApiError } from '../api/client';
import type { ScoringEventData, ScoringWorkbenchData } from '@small-city-basketball/contracts';
import { MatchWorkbench } from './Workbench';
import { mockApi, now, playerWorkbench, snapshot, workbench } from './test-fixtures';

const context = {
  organizationId: 'org-a',
  userId: 'writer-a',
  client: { request: vi.fn() },
  onSessionRefresh: vi.fn(),
};
function basket(seq: number): ScoringEventData {
  return {
    id: 'shot-' + seq,
    seq,
    actorId: 'a',
    type: 'STAT_RECORDED',
    commandId: 'cmd-' + seq,
    payload: { kind: 'SCORE', period: 1, side: 'AWAY', value: 3 },
    targetEventId: null,
    capturedAt: now,
    serverTime: now,
  };
}
const events = [basket(1), basket(2)];
const button = (name: string) => screen.getByRole('button', { name });
const court = () => within(screen.getByRole('dialog', { name: '现场记分台' }));
const field = (label: string, value: string) =>
  fireEvent.change(court().getByLabelText(label), { target: { value } });
beforeEach(() => {
  // jsdom versions without native modal support still expose HTMLDialogElement.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  }
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
async function setup(data: ScoringWorkbenchData = workbench, feed = events) {
  const api = mockApi();
  vi.mocked(api.workbench)
    .mockResolvedValueOnce({ ...data, lease: { held: false, expiresAt: null, holderUserId: null } })
    .mockResolvedValue(data);
  vi.mocked(api.events).mockResolvedValue(feed);
  vi.spyOn(scoring, 'createScoringApi').mockReturnValue(api);
  render(
    <MemoryRouter>
      <MatchWorkbench context={context} matchId="match-a" />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: '现场模式' }));
  return api;
}
async function takeControl() {
  fireEvent.click(court().getByRole('button', { name: '取得记分控制权' }));
  await waitFor(() => expect(court().getByText('本页记分中')).toBeTruthy());
  await waitFor(() => expect(court().getByText(/数据版本/)).toBeTruthy());
}
describe('现场模式', () => {
  it('requires exclusive control and opt-in shortcuts, and keeps the selected player', async () => {
    const api = await setup(playerWorkbench);
    const btn = court().getByRole('button', { name: '主队加2分' });
    fireEvent.click(btn);
    expect(api.command).not.toHaveBeenCalled();
    await takeControl();
    fireEvent.keyDown(btn, { key: '2' });
    expect(api.command).not.toHaveBeenCalled();
    field('主队球员归属', playerWorkbench.playerRoster.home[0].memberId);
    fireEvent.click(court().getByRole('button', { name: '快捷键关' }));
    fireEvent.keyDown(btn, { key: '2', repeat: true });
    fireEvent.keyDown(btn, { key: '2', ctrlKey: true });
    fireEvent.keyDown(court().getByLabelText('主队球员归属'), { key: '2' });
    expect(api.command).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: '2' });
    await waitFor(() => expect(api.command).toHaveBeenCalledTimes(1));
    expect(api.command).toHaveBeenCalledWith(
      'match-a',
      expect.objectContaining({
        type: 'RECORD_STAT',
        expectedVersion: 3,
        control: expect.objectContaining({ leaseId: 'lease-a' }),
        payload: {
          kind: 'SCORE',
          side: 'HOME',
          value: 2,
          memberId: playerWorkbench.playerRoster.home[0].memberId,
        },
      }),
    );
  });
  it('sends a single replacement for the selected score and retains its original id', async () => {
    const api = await setup();
    await takeControl();
    fireEvent.click(court().getAllByRole('button', { name: '改分' })[0]);
    expect((court().getByLabelText('原始统计记录') as HTMLSelectElement).value).toBe('shot-2');
    field('统计数值', '2');
    field('修正理由', '原为两分');
    fireEvent.click(court().getByRole('button', { name: '提交修正' }));
    await waitFor(() => expect(api.command).toHaveBeenCalledTimes(1));
    expect(api.command).toHaveBeenCalledWith(
      'match-a',
      expect.objectContaining({
        type: 'REPLACE_STAT',
        payload: { side: 'AWAY', value: 2, reason: '原为两分', targetEventId: 'shot-2' },
      }),
    );
  });
  it('skips voided baskets and non-score events, requiring a reason before undo', async () => {
    const feed = [
      basket(1),
      basket(2),
      { ...basket(3), type: 'STAT_VOIDED', targetEventId: 'shot-2' },
      { ...basket(4), payload: { kind: 'FOUL', value: 1, period: 1, side: 'HOME' } },
    ];
    const api = await setup({ ...workbench, snapshot: { ...snapshot, lastEventSeq: 4 } }, feed);
    await takeControl();
    fireEvent.click(court().getByRole('button', { name: '撤销上次得分' }));
    expect((court().getByLabelText('原始统计记录') as HTMLSelectElement).value).toBe('shot-1');
    fireEvent.click(court().getByRole('button', { name: '提交修正' }));
    expect(api.command).not.toHaveBeenCalled();
    field('修正理由', '重复记分');
    fireEvent.click(court().getByRole('button', { name: '提交修正' }));
    await waitFor(() =>
      expect(api.command).toHaveBeenCalledWith(
        'match-a',
        expect.objectContaining({
          type: 'VOID_STAT',
          payload: { reason: '重复记分', targetEventId: 'shot-1' },
        }),
      ),
    );
  });
  it('validates minutes and seconds and sends milliseconds to the existing clock', async () => {
    const api = await setup();
    await takeControl();
    fireEvent.click(court().getByRole('button', { name: '校时' }));
    field('校时理由', '核对时钟');
    for (const value of ['00:60', '01:01', '-1', '00:1', '99999']) {
      field('本节剩余时间（分:秒）', value);
      fireEvent.click(court().getByRole('button', { name: '提交校时' }));
      expect(api.command).not.toHaveBeenCalled();
    }
    field('本节剩余时间（分:秒）', '00：28');
    fireEvent.click(court().getByRole('button', { name: '提交校时' }));
    await waitFor(() =>
      expect(api.command).toHaveBeenCalledWith(
        'match-a',
        expect.objectContaining({
          type: 'CLOCK_SET',
          payload: { remainingMs: 28000, reason: '核对时钟' },
        }),
      ),
    );
  });
  it('does not guess the last basket when the event page lags the snapshot', async () => {
    const api = await setup(workbench, [basket(1)]);
    await takeControl();
    expect(
      (court().getByRole('button', { name: '撤销上次得分' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(api.command).not.toHaveBeenCalled();
  });
  it('blocks recording after going offline and hands an unknown receipt back for checking', async () => {
    const api = await setup();
    vi.mocked(api.command).mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', '无响应'));
    await takeControl();
    fireEvent(window, new Event('offline'));
    const btn = court().getByRole('button', { name: '客队加3分' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent(window, new Event('online'));
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    await screen.findByText('结果待核对');
    expect(screen.queryByRole('dialog', { name: '现场记分台' })).toBeNull();
    expect(screen.queryByRole('button', { name: '现场模式' })).toBeNull();
    expect(button('核对提交结果')).toBeTruthy();
    expect(api.command).toHaveBeenCalledTimes(1);
  });

  it('shows an occupied court as read-only and respects the allowed point values', async () => {
    const api = await setup({
      ...workbench,
      snapshot: { ...snapshot, rules: { ...snapshot.rules, allowedScoreValues: [1, 2] } },
    });
    fireEvent.click(court().getByRole('button', { name: '刷新' }));
    await screen.findByText('其他页面记分中');
    expect(court().queryByRole('button', { name: '主队加3分' })).toBeNull();
    for (const name of ['取得记分控制权', '客队加2分', '启动时钟', '补录']) {
      expect((court().getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(api.acquire).not.toHaveBeenCalled();
    expect(api.command).not.toHaveBeenCalled();
  });
  it('never silently retargets a correction across a version change', async () => {
    const api = await setup();
    await takeControl();
    fireEvent.click(court().getByRole('button', { name: '撤销上次得分' }));
    field('修正理由', '重复记分');
    vi.mocked(api.workbench).mockResolvedValue({
      ...workbench,
      match: { ...workbench.match, version: 4 },
      snapshot: { ...snapshot, version: 4 },
    });
    fireEvent(window, new Event('online'));
    await screen.findByText('比赛记录已变化，请关闭后重新核对。');
    const submit = court().getByRole('button', { name: '提交修正' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(submit);
    expect(api.command).not.toHaveBeenCalled();
  });
});
