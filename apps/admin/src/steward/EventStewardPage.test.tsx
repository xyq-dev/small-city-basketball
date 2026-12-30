// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { ApiError, type ApiClient } from '../api/client';
import type { EventRecord, EventRepository } from '../domain/types';
import EventStewardPage from './EventStewardPage';
import { template, type Desk, type ImportHistory, type Parsed, type Preview } from './schedule';

afterEach(cleanup);
const event: EventRecord = {
  id: 'one',
  name: '示例杯',
  format: 'GROUP_KNOCKOUT',
  venueName: '文化中心',
  version: 7,
  status: 'REGISTRATION_OPEN',
  startDate: '2026-12-31',
  endDate: '2027-02-08',
  timezone: 'Asia/Shanghai',
  createdAt: '2026-12-01',
  updatedAt: '2026-12-01',
  permissions: { canManageEvent: true, canEditDraft: false },
};
const desk: Desk = {
  event,
  organizer: { region: '示例市' },
  courts: [{ name: '文化中心' }],
  published: false,
  revisionId: null,
  scheduleNotice: null,
};
function decoded(): Parsed {
  const rows: Parsed['rows'] = [],
    slots: Parsed['slots'] = [];
  const csv = decodeURIComponent(template(event.startDate).split(',')[1]);
  for (const line of csv.trim().split(/\r?\n/).slice(1)) {
    const [order, date, time, group, home, away] = line.split(',');
    const item = { officialOrder: Number(order), date, time, court: '文化中心' };
    if (+order < 49) rows.push({ ...item, group, home, away });
    else
      slots.push({
        ...item,
        slotCode: group,
        homeGroupKey: home[0],
        homeGroupRank: +home[1],
        awayGroupKey: away[0],
        awayGroupRank: +away[1],
      });
  }
  rows[14].time = '19:30';
  rows[15].time = '20:25';
  return {
    rows,
    slots,
    method: 'RULES',
    sheetName: '赛程',
    corrections: [{ officialOrder: 15, from: '2026-01-07', to: rows[14].date }],
  };
}
const plan: Preview = {
  hash: 'verified',
  conflicts: [],
  newTeamCount: 30,
  reusedTeamCount: 2,
  shortGapWarnings: [
    {
      officialOrder: 15,
      nextOfficialOrder: 16,
      gapMinutes: 55,
      message: '原时间较近',
      requiresConfirmation: true,
    },
  ],
};
const base = '/v1/orgs/school/events/one/organizer';
function open(respond: (path: string) => unknown, path = '/events/one/steward') {
  const history: ImportHistory = new Map();
  const request = vi.fn(async (path: string, init?: RequestInit) => {
    expect(init?.method ?? 'GET').toBe(path.endsWith('organizer') ? 'GET' : 'POST');
    return { data: await respond(path), meta: { requestId: 'test' } };
  });
  const repository: EventRepository = {
    list: async () => [
      event,
      { ...event, id: 'two', name: '另一届' },
      { ...event, id: 'three', name: '不可管理', permissions: { canEditDraft: false } },
    ],
    get: vi.fn(),
    create: vi.fn(),
    updateDraft: vi.fn(),
  };
  const client = { request } as ApiClient;
  function Screen() {
    return (
      <EventStewardPage
        key={useParams().eventId}
        history={history}
        orgId="school"
        userName="示例主办方"
        repository={repository}
        client={client}
      />
    );
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/events/:eventId/steward" element={<Screen />} />
      </Routes>
    </MemoryRouter>,
  );
  return { history, request };
}
function handler(path: string) {
  if (path === base) return desk;
  if (path === base + '/steward/parse') return decoded();
  if (path === base + '/steward/preview') return plan;
  if (path === base + '/steward/publish')
    return { publicEventId: 'public-one', matchCount: 48, slotCount: 8 };
  throw new Error('unexpected path ' + path);
}
async function select(name = '合成表.xlsx') {
  fireEvent.change(await screen.findByLabelText('选择赛程表'), {
    target: { files: [new File(['fake'], name)] },
  });
}
async function preview() {
  await select();
  fireEvent.click(await screen.findByLabelText('同意以上调整'));
  fireEvent.click(screen.getByText('确认并检查冲突'));
  return screen.findByText('一键确认发布 56 场');
}

describe('AISTEWARD01 organizer upload', { timeout: 20000 }, () => {
  it('uses the private event context, requires both acknowledgements and publishes only once', async () => {
    const { request, history } = open(handler);
    await select();
    await screen.findByText('规则识别完成');
    const inspect = screen.getByText('确认并检查冲突');
    expect(inspect).toBeDisabled();
    fireEvent.click(screen.getByText('查看全部 ›'));
    expect(within(screen.getByRole('dialog')).getByText('2026-01-07')).toBeVisible();
    fireEvent.click(screen.getByLabelText('关闭'));
    fireEvent.click(screen.getByLabelText('同意以上调整'));
    fireEvent.click(inspect);
    const submit = await screen.findByText('一键确认发布 56 场');
    expect(submit).toBeDisabled();
    expect(screen.getByText(/发布时新增 30 队，复用 2 队/)).toBeVisible();
    fireEvent.click(screen.getByText('附加赛 8'));
    expect(screen.getByText('P01')).toBeVisible();
    fireEvent.click(screen.getByLabelText('保留原定时间'));
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(await screen.findByText('查看公开赛程')).toHaveAttribute('href', '/watch/public-one');
    expect(history.size).toBe(0);
    expect(request.mock.calls.map(([path]) => path)).toEqual([
      base,
      ...['parse', 'preview', 'publish'].map((a) => base + '/steward/' + a),
    ]);
    const [upload, checked, sent] = request.mock.calls
      .slice(1)
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(upload).toEqual({ filename: '合成表.xlsx', base64: 'ZmFrZQ==' });
    expect(checked).toMatchObject({ expectedEventVersion: 7, city: '示例市', durationMinutes: 90 });
    expect(checked.rows).toHaveLength(48);
    expect(checked.slots).toHaveLength(8);
    expect(sent).toEqual({
      ...checked,
      confirmPublic: true,
      shortGapConfirmed: true,
      shortGapReason: expect.stringContaining('顺延'),
      hash: 'verified',
    });
  });
  it('keeps blocking conflicts blocked and rechecks edits before a new confirmation', async () => {
    const { request } = open((p) =>
      p.endsWith('/preview') ? { ...plan, conflicts: [{ message: '示例场地占用' }] } : handler(p),
    );
    const submit = await preview();
    fireEvent.click(screen.getByLabelText('保留原定时间'));
    expect(submit).toBeDisabled();
    expect(screen.getByText('示例场地占用')).toBeVisible();
    fireEvent.click(screen.getByText('调整时间'));
    fireEvent.change(screen.getByLabelText('时间'), { target: { value: '21:00' } });
    fireEvent.click(screen.getByText('保存修改'));
    expect(submit).not.toBeInTheDocument();
    expect(screen.getByText('确认并检查冲突')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('同意以上调整'));
    fireEvent.click(screen.getByText('确认并检查冲突'));
    expect(await screen.findByLabelText('保留原定时间')).not.toBeChecked();
    expect(JSON.parse(String(request.mock.calls.at(-1)?.[1]?.body)).rows[15].time).toEqual('21:00');
  });
  it('does not leak late responses or draft history across competitions', async () => {
    let finish!: (value: Parsed) => void;
    const old = new Promise<Parsed>((resolve) => {
      finish = resolve;
    });
    const { history } = open((p) =>
      p === base
        ? desk
        : p.endsWith('/parse')
          ? old
          : { ...desk, event: { ...event, id: 'two', name: '另一届' } },
    );
    expect(await screen.findByRole('option', { name: '另一届' })).toBeVisible();
    expect(screen.queryByRole('option', { name: '不可管理' })).not.toBeInTheDocument();
    await select();
    await waitFor(() => expect(screen.getByLabelText('切换赛事')).toBeDisabled());
    await act(async () => {
      // Route changes are still possible via browser history while the picker is disabled.
      fireEvent.click(screen.getByRole('link', { name: 'AI 赛事管家' }));
      fireEvent.change(screen.getByLabelText('切换赛事'), { target: { value: 'two' } });
    });
    await waitFor(() => expect(screen.getByLabelText('切换赛事')).toHaveValue('two'));
    await act(async () => finish(decoded()));
    expect(history.size).toBe(0);
    fireEvent.click(screen.getByText('导入记录'));
    expect(screen.getByText('本届暂无导入记录')).toBeVisible();
    expect(screen.queryByText('合成表.xlsx')).not.toBeInTheDocument();
  });
  it('restores a session draft without its stale publication authority', async () => {
    open(handler);
    await preview();
    fireEvent.click(screen.getByLabelText('保留原定时间'));
    fireEvent.click(screen.getByText('存为草稿'));
    fireEvent.click(screen.getByText('导入记录'));
    fireEvent.click(screen.getByText('载入'));
    expect(screen.queryByText('一键确认发布 56 场')).not.toBeInTheDocument();
    expect(screen.getByText('确认并检查冲突')).toBeDisabled();
  });
  it('blocks resubmission after an uncertain response until the server confirms its state', async () => {
    let published = false;
    const { request } = open((p) => {
      if (p.endsWith('/publish')) {
        published = true;
        throw new ApiError(0, 'NETWORK_ERROR', '连接中断');
      }
      if (p === base && published)
        return { ...desk, scheduleNotice: { publicEventId: 'existing' } };
      return handler(p);
    });
    const submit = await preview();
    fireEvent.click(screen.getByLabelText('保留原定时间'));
    fireEvent.click(submit);
    fireEvent.click(await screen.findByText('刷新赛事状态'));
    expect(await screen.findByText('查看公开赛程')).toHaveAttribute('href', '/watch/existing');
    expect(request.mock.calls.filter(([url]) => url.endsWith('/publish'))).toHaveLength(1);
    expect(screen.queryByLabelText('选择赛程表')).not.toBeInTheDocument();
  });
  it('rejects unsupported uploads locally and clears imported material on access denial', async () => {
    const { history, request } = open((p) => {
      if (p.endsWith('/preview')) throw new ApiError(403, 'FORBIDDEN', '当前身份无操作权限');
      return handler(p);
    });
    await select('示例.pdf');
    expect(await screen.findByRole('alert')).toHaveTextContent('512 KB');
    expect(request).toHaveBeenCalledTimes(1);
    await select();
    fireEvent.click(await screen.findByLabelText('同意以上调整'));
    fireEvent.click(screen.getByText('确认并检查冲突'));
    expect(await screen.findByText('无法继续管理本届赛事')).toBeVisible();
    expect(history.size).toBe(0);
    expect(screen.queryByText('合成表.xlsx')).not.toBeInTheDocument();
  });
});
