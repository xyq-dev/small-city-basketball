// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publicGroupEvent } from '../groups/test-fixtures';
import RuntimeApp from '../RuntimeApp';
import { createApiClient, ApiError } from '../api/client';
import { PublicScoreboard, PublicViewingApp } from './PublicPages';
import { StandingsTable } from './StandingsTable';
import { usePublicResource } from './usePublicResource';
import {
  deferred,
  live,
  publicEvent,
  publicMatch,
  publicStandings,
  response,
} from './test-fixtures';
beforeEach(() => {
  window.history.replaceState({}, '', `/watch/${publicEvent.publicEventId}`);
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const publicFetcher = () =>
  vi
    .fn<typeof fetch>()
    .mockImplementation(async (path) =>
      response(
        String(path).includes('/schedule?')
          ? [publicMatch]
          : String(path).endsWith('/standings')
            ? publicStandings
            : publicEvent,
      ),
    );
describe('anonymous entry and read-only rendering', () => {
  it('renders a shared link without mounting private session/org or a second router', async () => {
    const privateFetch = vi.fn<typeof fetch>(),
      fetcher = publicFetcher();
    render(
      <RuntimeApp
        mode="api"
        client={createApiClient({ fetcher: privateFetch })}
        publicFetcher={fetcher}
      />,
    );
    expect(await screen.findByRole('heading', { level: 1, name: publicEvent.name })).toBeVisible();
    expect(privateFetch).not.toHaveBeenCalled();
    expect(
      fetcher.mock.calls.every(
        ([path, init]) =>
          String(path).startsWith('/v1/public/events/') && init?.credentials === 'omit',
      ),
    ).toBe(true);
    expect(screen.queryByText('正在核验登录状态…')).not.toBeInTheDocument();
    expect(screen.getByText('尚未准备', { exact: true, selector: '.status-badge' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: '筛选比赛状态' })).toHaveAttribute(
      'aria-label',
      '筛选比赛状态',
    );
  });
  it('includes announced play-ins for visitors without linking placeholders or duplicating resolved matches', async () => {
    const playinSlots = Array.from({ length: 8 }, (_, i) => ({
      slotCode: 'P0' + (i + 1),
      positionNo: i + 1,
      officialOrder: 49 + i,
      homeSourceLabel: 'A组第2名',
      awaySourceLabel: 'C组第3名',
      startsAt: publicMatch.startsAt,
      endsAt: publicMatch.endsAt,
      courtName: '示例球馆',
      publicMatchId: null,
      status: 'WAITING_GROUPS',
      score: null,
      winner: null,
      home: null,
      away: null,
    }));
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (path) =>
        response(
          String(path).includes('/schedule?')
            ? [publicMatch]
            : String(path).endsWith('/groups')
              ? { ...publicGroupEvent, advancementMode: 'GROUP_PLAYIN_TOP16', playinSlots }
              : { ...publicEvent, format: 'GROUP_KNOCKOUT' },
        ),
      );
    render(<RuntimeApp mode="api" publicFetcher={fetcher} />);
    const last = await screen.findByText('附加赛 · 第56场');
    expect(last.closest('article')?.querySelector('a')).toBeNull();
    expect(screen.getAllByText('等待小组排名')).toHaveLength(8);
    expect(screen.getAllByText('查看比赛详情')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('筛选比赛状态'), { target: { value: 'LIVE' } });
    expect(screen.queryByText('等待小组排名')).not.toBeInTheDocument();
    expect(fetcher.mock.calls.every(([, init]) => init?.credentials === 'omit')).toBe(true);
  });
  it.each(['COMPLETED', 'ARCHIVED'] as const)(
    'labels %s as explicitly authorized read-only history without private requests',
    async (status) => {
      const privateFetch = vi.fn<typeof fetch>();
      const fetcher = vi
        .fn<typeof fetch>()
        .mockImplementation(async (path) =>
          response(
            String(path).includes('/schedule?')
              ? [publicMatch]
              : String(path).endsWith('/standings')
                ? publicStandings
                : { ...publicEvent, status },
          ),
        );
      render(
        <RuntimeApp
          mode="api"
          client={createApiClient({ fetcher: privateFetch })}
          publicFetcher={fetcher}
        />,
      );
      expect(await screen.findByText('历史观赛 · 主办方已显式授权 · 只读正式赛果')).toBeVisible();
      expect(privateFetch).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: /记分|确认|重开|启用/ })).not.toBeInTheDocument();
    },
  );
  it('unknown links and public 401 never show private login or leak server details', async () => {
    const privateFetch = vi.fn<typeof fetch>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response({ code: 'NOT_FOUND', message: 'private org name' }, {}, 404));
    render(
      <RuntimeApp
        mode="api"
        client={createApiClient({ fetcher: privateFetch })}
        publicFetcher={fetcher}
      />,
    );
    expect(await screen.findByRole('heading', { name: '观赛链接不可用' })).toBeVisible();
    expect(privateFetch).not.toHaveBeenCalled();
    expect(screen.queryByText('private org name')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('密码')).not.toBeInTheDocument();
  });
  it('zero confirmed matches have null ranks rather than first place; ties retain 1,1,3', () => {
    const { rerender } = render(<StandingsTable data={publicStandings} />);
    expect(screen.getByText('尚无已确认赛果', { exact: true })).toBeVisible();
    const ranks = Array.from(document.querySelectorAll('td .view-rank')).map(
      (node) => node.textContent,
    );
    expect(ranks).toEqual(['—', '—']);
    const rows = [
      ...publicStandings.rows,
      { ...publicStandings.rows[0], teamKey: 'third', teamName: '第三队' },
    ].map((row, index) => ({ ...row, played: 2, rank: index < 2 ? 1 : 3, tied: index < 2 }));
    rerender(
      <StandingsTable
        data={{ ...publicStandings, confirmedMatchCount: 1, rows, hasSharedRanks: true }}
      />,
    );
    expect(
      Array.from(document.querySelectorAll('td .view-rank')).map((node) => node.textContent),
    ).toEqual(['1', '1', '3']);
    expect(screen.getByText('未完成 · 暂列排名')).toBeVisible();
  });
  it('administrative results never render a fabricated score or clock', () => {
    render(
      <PublicScoreboard
        data={{ ...live, adjudication: { kind: 'FORFEIT', winner: live.home } }}
        receivedAt={performance.now()}
      />,
    );
    expect(screen.getByRole('region', { name: '行政裁定记录' })).toBeVisible();
    expect(screen.getByText('弃权裁定')).toBeVisible();
    expect(screen.queryByLabelText('比赛剩余时间')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('主队比分')).not.toBeInTheDocument();
  });
  it('raw clock deducts server anchor and display elapsed exactly once', async () => {
    vi.useFakeTimers();
    const receivedAt = performance.now();
    render(<PublicScoreboard data={live} receivedAt={receivedAt} />);
    expect(screen.getByLabelText('比赛剩余时间')).toHaveTextContent('00:50');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(screen.getByLabelText('比赛剩余时间')).toHaveTextContent('00:45');
  });
  it('switching public URL clears old data and rejects a late response from the old link', async () => {
    const old = deferred<Response>();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (path) => {
      const current = String(path).includes('/public-event-b');
      if (String(path).includes('/schedule?')) return response([publicMatch]);
      if (String(path).endsWith('/standings'))
        return response({
          ...publicStandings,
          publicEventId: current ? 'public-event-b' : 'public-event-a',
        });
      return current
        ? response({ ...publicEvent, publicEventId: 'public-event-b', name: '新的公开赛事' })
        : old.promise;
    });
    render(<RuntimeApp mode="api" publicFetcher={fetcher} />);
    // Read the format before choosing the standings or knockout projection.
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    act(() => {
      window.history.pushState({}, '', '/watch/public-event-b');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(await screen.findByRole('heading', { level: 1, name: '新的公开赛事' })).toBeVisible();
    await act(async () => {
      old.resolve(response(publicEvent));
    });
    expect(screen.getByRole('heading', { level: 1, name: '新的公开赛事' })).toBeVisible();
    expect(
      screen.queryByRole('heading', { level: 1, name: publicEvent.name }),
    ).not.toBeInTheDocument();
  });
});
describe('public polling lifecycle', () => {
  it('export invalidation aborts an older poll and prevents its late success from restoring revoked data', async () => {
    const pending = deferred<string>();
    const read = vi
      .fn<(signal: AbortSignal) => Promise<string>>()
      .mockResolvedValueOnce('authorized data')
      .mockReturnValueOnce(pending.promise);
    const { result } = renderHook(() => usePublicResource(read));
    await waitFor(() => expect(result.current.data).toBe('authorized data'));
    let reload!: Promise<void>;
    act(() => {
      reload = result.current.reload();
    });
    act(() => result.current.invalidate(new ApiError(404, 'PUBLIC_NOT_FOUND', 'revoked')));
    expect(read.mock.calls[1][0].aborted).toBe(true);
    await act(async () => {
      pending.resolve('late data from before revocation');
      await reload;
    });
    expect(result.current.data).toBeUndefined();
    expect(result.current.notFound).toBe(true);
  });
  it('keeps last data on network failure, clears it for 404 and source damage', async () => {
    const read = vi
      .fn<(signal: AbortSignal) => Promise<string>>()
      .mockResolvedValue('last authoritative data');
    const { result } = renderHook(() => usePublicResource(read));
    await waitFor(() => expect(result.current.data).toBe('last authoritative data'));
    read.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'network unavailable'));
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.data).toBe('last authoritative data');
    expect(result.current.stale).toBe(true);
    read.mockRejectedValue(new ApiError(404, 'PUBLIC_NOT_FOUND', 'revoked'));
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.data).toBeUndefined();
    expect(result.current.notFound).toBe(true);
    read.mockResolvedValue('new data');
    await act(async () => {
      await result.current.reload();
    });
    read.mockRejectedValue(new ApiError(409, 'RESULT_SOURCE_INVALID', 'source unavailable'));
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.data).toBeUndefined();
    expect(result.current.notFound).toBe(false);
  });
  it('offline stops fetching and marks old data stale; reconnect refreshes then removes stale state', async () => {
    const read = vi.fn<(signal: AbortSignal) => Promise<string>>().mockResolvedValue('saved');
    const { result } = renderHook(() => usePublicResource(read));
    await waitFor(() => expect(result.current.data).toBe('saved'));
    act(() => window.dispatchEvent(new Event('offline')));
    expect(result.current.online).toBe(false);
    await act(async () => {
      await result.current.reload();
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current.stale).toBe(true);
    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(result.current.stale).toBe(false));
    expect(result.current.online).toBe(true);
  });
  it('shows 尚无已确认赛果 inside the 5s spectator window after a result is reopened', async () => {
    vi.useFakeTimers();
    let reopened = false;
    const confirmed = { ...publicStandings, confirmedMatchCount: 1 };
    const fetcher = vi.fn<typeof fetch>(async (path) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const standings = reopened ? publicStandings : confirmed;
      if (String(path).includes('/schedule')) return response([publicMatch]);
      if (String(path).endsWith('/standings')) return response(standings);
      return response({ ...publicEvent, confirmedMatchCount: standings.confirmedMatchCount });
    });
    render(<PublicViewingApp fetcher={fetcher} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getByRole('heading', { level: 1, name: publicEvent.name })).toBeVisible();
    act(() => {
      screen.getByRole('tab', { name: '赛事排名' }).click();
    });
    expect(screen.queryByText('尚无已确认赛果', { exact: true })).not.toBeInTheDocument();
    reopened = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4999);
    });
    expect(screen.getByText('尚无已确认赛果', { exact: true })).toBeVisible();
  });
  it('a slower-than-poll request is not starved, and late responses after unmount are ignored', async () => {
    vi.useFakeTimers();
    const pending = deferred<string>();
    const read = vi.fn<(signal: AbortSignal) => Promise<string>>().mockReturnValue(pending.promise);
    const { result, unmount } = renderHook(() => usePublicResource(read));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(read).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {
      pending.resolve('late private-free response');
    });
    expect(result.current.data).toBeUndefined();
  });
});
