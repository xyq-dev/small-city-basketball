// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EventRecord, EventRepository } from '../domain/types';
import { createApiClient } from '../api/client';
import type { ChannelProfile } from '../api/channelProfile';
import ChannelPage from './ChannelPage';

const event: EventRecord = {
  id: 'cup',
  name: '渔网杯',
  startDate: '2026-12-31',
  endDate: '2027-01-08',
  timezone: 'Asia/Shanghai',
  venueName: null,
  format: 'ROUND_ROBIN',
  status: 'RUNNING',
  version: 1,
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  permissions: { canManageEvent: true, canEditDraft: false },
};
const match = {
  id: 'a',
  status: 'LIVE' as const,
  courtName: '主场',
  startsAt: '2026-12-31T11:30:00Z',
  homeTeamName: '黄坡',
  awayTeamName: '石鼓',
  score: { home: 48, away: 42 },
  pushConfigured: true,
};
const profile: ChannelProfile = {
  eventId: 'cup',
  version: 3,
  enabled: true,
  name: '石鼓渔网杯',
  finderUserName: 'sphABC123',
  matches: [
    match,
    {
      ...match,
      id: 'b',
      status: 'SCHEDULED',
      homeTeamName: '第二场',
      pushConfigured: false,
      score: null,
    },
  ],
  templates: [{ key: 'test', label: '测试地址' }],
};
const blank: ChannelProfile = {
  eventId: 'town',
  version: 0,
  name: '',
  finderUserName: '',
  enabled: false,
  matches: [],
  templates: [],
};
const apiPath = '/v1/orgs/org/events/cup/channel-profile';
function ok(data: unknown) {
  return Response.json({ data, meta: { requestId: 'test' } });
}
function mount(route = '/live') {
  const repository: EventRepository = {
    list: async () => [
      event,
      { ...event, id: 'town', name: '镇街赛' },
      {
        ...event,
        id: 'private',
        name: '无权赛事',
        permissions: { canManageEvent: false, canEditDraft: true },
      },
    ],
    get: vi.fn(),
    create: vi.fn(),
    updateDraft: vi.fn(),
  };
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => ok(profile));
  render(
    <MemoryRouter initialEntries={[route]}>
      <ChannelPage
        client={createApiClient({ fetcher })}
        repository={repository}
        organizationId="org"
      />
    </MemoryRouter>,
  );
  return fetcher;
}
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function save() {
  fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
}

afterEach(cleanup);
describe('赛事视频号', () => {
  it('does not turn a forbidden event link into an edit of another event', async () => {
    const fetcher = mount('/live?eventId=private');
    expect(await screen.findByText('无法管理这届赛事')).toBeVisible();
    expect(screen.queryByText('无权赛事')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('discards stale requests and editor state when changing scope', async () => {
    let resolve!: (response: Response) => void;
    const fetcher = mount()
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      )
      .mockResolvedValueOnce(ok(blank));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    change('切换赛事', 'town');
    expect(await screen.findByText('直播入口已关闭')).toBeVisible();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => resolve(ok(profile)));
    expect(screen.getByLabelText('视频号名称')).toHaveValue('');
    expect(screen.getByRole('link', { name: '开幕式导播' })).toHaveAttribute(
      'href',
      '/events/town/ceremony-director',
    );
    expect(screen.queryByText('石鼓渔网杯')).toBeNull();
    expect(fetcher.mock.calls[1][0]).toBe('/v1/orgs/org/events/town/channel-profile');
  });
  it('shows scorer changes without replacing the form and drops a superseded draft', async () => {
    const fetcher = mount();
    expect(await screen.findByText('48 – 42')).toBeVisible();
    change('视频号名称', '未保存');
    fetcher.mockResolvedValueOnce(
      ok({ ...profile, matches: [{ ...match, score: { home: 50, away: 42 } }] }),
    );
    fireEvent(document, new Event('visibilitychange'));
    expect(await screen.findByText('50 – 42')).toBeVisible();
    expect(screen.getByLabelText('视频号名称')).toHaveValue('未保存');
    fetcher.mockResolvedValueOnce(ok({ ...profile, version: 4 }));
    fireEvent(document, new Event('visibilitychange'));
    expect(await screen.findByText(/其他管理员已更新/)).toBeVisible();
    expect(screen.queryByLabelText('视频号名称')).toBeNull();
  });
  it('allows a profile without a template, never posting ingestion fields', async () => {
    const unconfigured = {
      ...profile,
      matches: [{ ...match, pushConfigured: false }],
      templates: [],
    };
    const fetcher = mount()
      .mockResolvedValueOnce(ok(unconfigured))
      .mockResolvedValueOnce(ok({ ...unconfigured, version: 4, enabled: false }));
    expect(await screen.findByText('设置推流信息')).toBeDisabled();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByText('直播入口已关闭')).toBeVisible();
    save();
    expect(await screen.findByText('配置已保存')).toBeVisible();
    expect(fetcher.mock.calls[1][0]).toBe(apiPath);
    expect(fetcher.mock.calls[1][1]?.method).toBe('POST');
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
      enabled: false,
      name: profile.name,
      finderUserName: profile.finderUserName,
      expectedVersion: 3,
    });
  });
  it('sends only the selected match and clears the write-only field after save', async () => {
    const fetcher = mount()
      .mockResolvedValueOnce(ok(profile))
      .mockResolvedValueOnce(ok({ ...profile, version: 4 }));
    fireEvent.click(await screen.findByText('直播场次'));
    fireEvent.click(screen.getByText(/第二场/));
    fireEvent.click(screen.getByText('设置推流信息'));
    change('推流地址', 'test');
    expect(screen.getByLabelText('推流密钥')).toHaveAttribute('type', 'password');
    change('推流密钥', 'rtmp://example.invalid');
    save();
    expect(fetcher).toHaveBeenCalledTimes(1);
    change('推流密钥', 'fixture-only');
    save();
    expect(await screen.findByText('配置已保存')).toBeVisible();
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).push).toEqual({
      matchId: 'b',
      templateKey: 'test',
      publishKey: 'fixture-only',
    });
    expect(screen.queryByLabelText('推流密钥')).toBeNull();
    expect(document.body.innerHTML).not.toContain('fixture-only');
  });
  it('requires clearing old match keys before switching to another account', async () => {
    const fetcher = mount()
      .mockResolvedValueOnce(ok(profile))
      .mockResolvedValueOnce(
        ok({ ...profile, version: 4, matches: [{ ...match, pushConfigured: false }] }),
      );
    await screen.findByLabelText('视频号 ID');
    change('视频号 ID', 'sphDEF456');
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('逐场清除');
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('取消'));
    fireEvent.click(screen.getByText('更新推流信息'));
    fireEvent.click(screen.getByLabelText('保存时清除本场推流信息'));
    save();
    expect(await screen.findByText('配置已保存')).toBeVisible();
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).push).toEqual({
      matchId: 'a',
      clear: true,
    });
  });
  it.each([403, 409])('locks the editor on HTTP %s without echoing errors', async (status) => {
    let respond!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      respond = resolve;
    });
    const fetcher = mount().mockResolvedValueOnce(ok(profile)).mockReturnValueOnce(pending);
    await screen.findByText('保存配置');
    save();
    expect(screen.getByRole('button', { name: '保存中…' })).toBeDisabled();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await act(async () => {
      respond(Response.json({ error: { message: 'fixture-only' } }, { status }));
      await pending;
    });
    const message = status === 403 ? /无法访问此赛事/ : /配置已变更/;
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.queryByLabelText('视频号 ID')).toBeNull();
    expect(document.body.innerHTML).not.toContain('fixture-only');
  });
  it.each([
    { ...profile, eventId: 'town' },
    { ...profile, publishKey: 'fixture-only' },
  ])('rejects a profile outside the response allowlist', async (data) => {
    mount().mockResolvedValueOnce(ok(data));
    expect(await screen.findByText(/无法同步本届/)).toBeVisible();
    expect(screen.queryByLabelText('视频号 ID')).toBeNull();
    expect(document.body.innerHTML).not.toContain('fixture-only');
  });
});
