// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { createApiClient } from '../api/client';
import { readDay } from './useGallery';
import { FanLibraryPage } from './FanLibraryPage';
import type { ArchiveAsset, ArchivePage, ArchiveCommand } from './archive-api';

const day = '2026-12-24';
const asset: ArchiveAsset = {
  id: 'clip',
  filename: '001.mp4',
  archiveName: '三分远投',
  day,
  basis: 'match',
  timeSource: 'file',
  pending: false,
  duplicate: false,
  inUse: false,
  archiveEventId: 'cup',
  archiveMatchId: 'match',
  archiveNote: '',
  tags: [],
  kind: 'video',
  uploadedAt: '2026-12-24T16:01Z',
  capturedAt: '2026-12-24T15:59Z',
  contributorName: '阿杰',
  source: 'DIRECT',
  status: 'accepted',
  cosStored: true,
  canReview: true,
  width: 1920,
  height: 1080,
  durationMs: 26000,
  byteLength: 4096,
  contentType: 'video/mp4',
  homeTeamName: '黄坡',
  awayTeamName: '金塘',
  canDownloadForEditing: true,
  caption: '',
  creditName: '',
  eventId: null,
  assignedEventId: null,
  promo: null,
  commercial: null,
  reviewNote: '',
  promoUse: { ok: false, reason: '未授权' },
  commercialUse: { ok: false, reason: '未授权' },
};
const oldDay = '2026-12-23';
const trashedAt = '2026-12-24T06:00Z';
function view(
  role = 'admin',
  enabled = true,
  clip: ArchiveAsset = asset,
  collection: ArchiveAsset[] = [clip],
) {
  const queries: URLSearchParams[] = [];
  const posts: ArchiveCommand[] = [];
  const lookups: string[] = [];
  const available = [clip];
  const fetcher: typeof fetch = async (url, init) => {
    const parsed = new URL(String(url), 'https://example.test');
    const path = parsed.pathname.split('/').at(-1);
    let data: unknown = {};
    if (init?.method === 'POST') {
      const input = JSON.parse(String(init.body));
      posts.push(input);
      data = { action: input.action, count: input.ids.length };
    } else if (path === 'archive') {
      const q = parsed.searchParams;
      queries.push(q);
      const page: ArchivePage = {
        day: q.get('day') === 'latest' ? day : q.get('day'),
        items: collection
          .filter((a) => !q.get('day') || a.day === q.get('day'))
          .slice(Number(q.get('offset')), Number(q.get('offset')) + Number(q.get('limit'))),
        total: collection.filter((a) => !q.get('day') || a.day === q.get('day')).length,
        globalPending: 8,
        counts: { all: 10, review: 0, pending: 1, accepted: 10, duplicate: 0, trash: 2 },
        days: [oldDay, day].map((day) => ({ day, count: 10, videos: 10, matches: 1 })),
        events: [{ id: 'cup', name: '镇联赛' }],
        matches: [
          {
            id: 'match',
            eventId: 'cup',
            day,
            home: '黄坡',
            away: '金塘',
            startsAt: '2026-12-24T13:00Z',
          },
        ],
        teams: ['黄坡', '金塘'],
        contributors: [{ id: 'author-1', name: '阿杰' }],
      };
      data = page;
    } else if (path === 'library') {
      const ids = parsed.searchParams.get('ids');
      if (ids) lookups.push(ids);
      data = { role, items: ids ? [...available] : [], nextCursor: null };
    } else if (path === 'workbench')
      data = {
        archiveEnabled: enabled,
        packs: [],
        events: [{ id: 'cup', name: '镇联赛', canAssign: true }],
        downloads: [],
      };
    else if (path === 'projects') data = { projects: [] };
    else if (path === 'trash') {
      const entry = {
        id: 'clip',
        filename: '001.mp4',
        byteLength: 4096,
        trashedAt,
        expiresAt: '2099-01-23T06:00Z',
        reason: '重复投稿',
        purgeRequested: false,
      };
      data = {
        total: 2,
        items: [entry, { ...entry, id: 'expired', expiresAt: '2020-01-01T01:00Z' }],
      };
    }
    return Response.json({ data, meta: { requestId: 'test' } });
  };
  render(
    <FanLibraryPage
      context={{
        client: createApiClient({ fetcher }),
        userId: 'one',
        organizationId: 'org',
        onSessionRefresh: async () => {},
      }}
    />,
  );
  return { queries, posts, lookups, available };
}
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const input = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const check = async () =>
  fireEvent.click(await screen.findByRole('checkbox', { name: '选择 三分远投' }));

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  for (const method of ['showModal', 'close'])
    Object.defineProperty(HTMLDialogElement.prototype, method, {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = method === 'showModal';
      },
    });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

it.each([
  ['edit', true],
  ['admin', false],
] as const)('keeps the original workbench for role %s with archive flag %s', async (role, flag) => {
  const { queries } = view(role, flag);
  await screen.findByTestId('fan-workbench');
  await waitFor(() => expect(screen.getByText('选片工作台')).toBeInTheDocument());
  expect(screen.queryByTestId('fan-archive')).toBeNull();
  expect(queries).toHaveLength(0);
});

it('starts with a mixed gallery, opens the preview only on click and preserves its time source', async () => {
  const { queries } = view();
  await check();
  expect(screen.queryByText('选片工作台')).toBeNull();
  expect(screen.queryByLabelText('原片预览')).toBeNull();
  expect(Object.fromEntries(queries[0])).toEqual({ limit: '24', offset: '0' });
  await click('预览 三分远投');
  expect(screen.getByText('次日补传')).toBeInTheDocument();
  expect(screen.getByText('文件时间')).toBeInTheDocument();
  await click('关闭');
  expect(screen.getByLabelText('选择 三分远投')).toBeChecked();
  input('筛选球队', '金塘');
  expect(await screen.findByLabelText('选择 三分远投')).not.toBeChecked();
  input('筛选场次', 'match');
  input('筛选投稿人', 'author-1');
  await waitFor(() =>
    expect(Object.fromEntries(queries.at(-1)!)).toMatchObject({
      team: '金塘',
      matchId: 'match',
      contributor: 'author-1',
      offset: '0',
    }),
  );
  input('筛选比赛日', oldDay);
  await waitFor(() =>
    expect(Object.fromEntries(queries.at(-1)!)).toEqual({ day: oldDay, limit: '24', offset: '0' }),
  );
  await click('重置');
  await click('排序与更多筛选');
  input('素材状态', 'pending');
  await click('完成');
  await waitFor(() => expect(queries.at(-1)?.get('tab')).toBe('pending'));
});

it('selects a filtered day across API pages for download, never splitting destructive actions', async () => {
  const rows = Array.from({ length: 102 }, (_, i) => ({
    ...asset,
    id: 'id' + i,
    filename: '镜头' + i + '.mp4',
    archiveName: '镜头' + i,
    day: i === 0 ? oldDay : day,
  }));
  const { queries, posts } = view('admin', true, asset, rows);
  await screen.findByLabelText('选择 镜头1');
  input('筛选球队', '黄坡');
  fireEvent.click(await screen.findByLabelText('全选当日 ' + day));
  await screen.findByText(/已选 101 项/);
  expect(screen.getByLabelText('选择 镜头0')).not.toBeChecked();
  expect(queries.slice(-2).map((q) => Object.fromEntries(q))).toEqual(
    ['0', '100'].map((offset) => ({ team: '黄坡', limit: '100', offset, day })),
  );
  await click('移入回收站');
  expect(screen.getByText(/每批最多 100 项/)).toBeInTheDocument();
  expect(posts).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: /加载更多/ }));
  expect(await screen.findByLabelText('选择 镜头30')).toBeChecked();
  await click('批量下载');
  const modal = await screen.findByRole('dialog', { name: '下载原片' });
  expect(within(modal).getByText('镜头101.mp4')).toBeInTheDocument();
  fireEvent.click(within(modal).getByText('关闭'));
  fireEvent.click(screen.getByLabelText('全选当日 ' + day));
  expect(screen.queryByText('批量下载')).toBeNull();
});

it('never accepts a moving day with duplicate IDs, missing results or late responses', async () => {
  const page = { items: [asset], total: 2, day } as ArchivePage;
  const api = {
    list: vi.fn().mockResolvedValue(page),
    trash: vi.fn(),
    history: vi.fn(),
    command: vi.fn(),
  };
  const ctl = new AbortController();
  await expect(readDay(api, {}, day, ctl.signal)).rejects.toThrow('已变化');
  api.list.mockResolvedValue({ ...page, items: [] });
  await expect(readDay(api, {}, day, ctl.signal)).rejects.toThrow('已变化');
  api.list.mockResolvedValue({ ...page, items: [{ ...asset, day: oldDay }] });
  await expect(readDay(api, {}, day, ctl.signal)).rejects.toThrow('已变化');
  ctl.abort();
  await expect(readDay(api, {}, day, ctl.signal)).rejects.toMatchObject({ name: 'AbortError' });
});

it('opens the original transfer queue even when the clip is outside the loaded workbench window', async () => {
  view();
  await check();
  await click('批量下载');
  const dialog = within(await screen.findByRole('dialog', { name: '下载原片' }));
  expect(dialog.getByText(/内部剪辑/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: '普通下载' })).toBeEnabled();
  expect(dialog.queryByText(/尚未加载/)).toBeNull();
});

it('does not offer a download when no original was stored', async () => {
  view('admin', true, { ...asset, cosStored: false, status: 'rejected' });
  await check();
  await click('预览 三分远投');
  expect(screen.getByText('暂时无法预览')).toBeInTheDocument();
  await click('关闭');
  await click('批量下载');
  expect(screen.getByText(/原片不可用/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('validates tags and submits an explicit metadata edit without changing attribution', async () => {
  const { posts } = view();
  await click('预览 三分远投');
  await click('编辑');
  input('素材名称', ' 决赛三分 ');
  input('备注', '第四节');
  input(/标签（/, 'a'.repeat(21));
  expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();
  input(/标签（/, '决赛,三分，决赛');
  await click('保存');
  await waitFor(() =>
    expect(posts).toEqual([
      { action: 'edit', ids: ['clip'], name: '决赛三分', note: '第四节', tags: ['决赛', '三分'] },
    ]),
  );
});

it('drops an incompatible match on date change before confirming a manual assignment', async () => {
  const { posts } = view();
  await check();
  await click('更多批量操作');
  await click('调整归档');
  input(/比赛日期/, oldDay);
  expect(screen.getByLabelText('关联场次')).toHaveValue('');
  await click('保存');
  await waitFor(() =>
    expect(posts).toEqual([
      { action: 'assign', ids: ['clip'], day: oldDay, eventId: 'cup', matchId: null },
    ]),
  );
});

it('prevents deletion when a selection is in use', async () => {
  const { posts } = view('admin', true, { ...asset, inUse: true });
  await check();
  await click('移入回收站');
  expect(screen.getByText(/取消勾选受保护项/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(posts).toHaveLength(0);
});

it('requires a reason and explicit confirmation before moving a selection into the 30-day trash', async () => {
  const { posts } = view();
  await check();
  await click('移入回收站');
  expect(screen.getByText(/原片保留 30 天/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '确认移入' })).toBeDisabled();
  input('移入原因', '重复投稿');
  expect(posts).toHaveLength(0);
  await click('确认移入');
  await waitFor(() =>
    expect(posts).toEqual([{ action: 'trash', ids: ['clip'], reason: '重复投稿' }]),
  );
});

it('allows restore only before expiry, and requires typed confirmation bound to the original trash timestamp', async () => {
  const { posts } = view();
  await click('回收站');
  await screen.findByText('待清理，无法恢复');
  expect(screen.getAllByRole('button', { name: '恢复' })).toHaveLength(1);
  await click('永久删除');
  input('输入永久删除', '删除');
  expect(screen.getByRole('button', { name: '确认永久删除' })).toBeDisabled();
  expect(posts).toHaveLength(0);
  input('输入永久删除', '永久删除');
  await click('确认永久删除');
  await waitFor(() =>
    expect(posts).toEqual([{ action: 'purge', ids: ['clip'], trashedAt, confirm: '永久删除' }]),
  );
});

it('rechecks queued originals outside the editor window on refresh and drops a now hidden asset', async () => {
  const { lookups, available } = view();
  await check();
  await click('批量下载');
  const modal = await screen.findByRole('dialog', { name: '下载原片' });
  fireEvent.click(within(modal).getByText('关闭'));
  await click('排序与更多筛选');
  await click('刷新素材');
  await waitFor(() => expect(lookups).toEqual(['clip']));
  const task = await screen.findByRole('button', { name: /^下载任务 · 待开始/ });
  fireEvent.click(task);
  const ready = within(await screen.findByRole('dialog', { name: '下载原片' }));
  expect(ready.getByRole('button', { name: '普通下载' })).toBeEnabled();
  fireEvent.click(ready.getByText('关闭'));
  available.length = 0;
  await click('排序与更多筛选');
  await click('刷新素材');
  await waitFor(() => expect(lookups).toEqual(['clip', 'clip']));
  expect(await screen.findByRole('button', { name: /^下载任务 · 不可下载/ })).toBeVisible();
});

it('clears the previous selection and refreshes when pagination detects a new upload', async () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ ...asset, id: String(i) }));
  const { queries, posts } = view('admin', true, asset, rows);
  fireEvent.click(await screen.findByLabelText('全选当日 ' + day));
  await screen.findByText('已选 25 项');
  rows.unshift({ ...asset, id: 'incoming' });
  fireEvent.click(screen.getByRole('button', { name: /加载更多/ }));
  await screen.findByText(/素材范围已变化/);
  await waitFor(() => expect(queries.at(-1)?.get('offset')).toBe('0'));
  expect(screen.queryByText('批量下载')).toBeNull();
  expect(await screen.findByLabelText('全选当日 ' + day)).not.toBeChecked();
  expect(posts).toHaveLength(0);
});

it('blocks batch moderation until all checked items have been displayed', async () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({
    ...asset,
    id: String(i),
    status: 'pending_review' as const,
  }));
  view('admin', true, asset, rows);
  fireEvent.click(await screen.findByLabelText('全选当日 ' + day));
  await screen.findByText('含未显示 1 项');
  await click('更多批量操作');
  expect(screen.getByText(/请先加载全部/)).toBeVisible();
  expect(screen.queryByText('入库 25 项')).toBeNull();
  await click('关闭');
  fireEvent.click(screen.getByRole('button', { name: /加载更多/ }));
  await waitFor(() => expect(screen.queryByText('含未显示 1 项')).toBeNull());
  await click('更多批量操作');
  expect(screen.getByText('入库 25 项')).toBeEnabled();
});

it('asks before skipping unavailable originals and keeps the download permission checks', async () => {
  view('admin', true, asset, [
    asset,
    { ...asset, id: 'other', archiveName: '未保存素材', cosStored: false },
  ]);
  fireEvent.click(await screen.findByLabelText('全选当日 ' + day));
  await click('批量下载');
  const dialog = within(screen.getByRole('dialog', { name: '部分原片不可用' }));
  expect(dialog.getByText('未保存素材')).toBeVisible();
  await click('继续下载 1 项');
  expect(await screen.findByRole('dialog', { name: '下载原片' })).toBeVisible();
});

it('retains the distinct event association for an authorized direct upload', async () => {
  view();
  await click('预览 三分远投');
  await click('关联赛事');
  expect(screen.getByRole('dialog', { name: '关联赛事' })).toBeVisible();
  expect(screen.getByText('请选择赛事')).toBeInTheDocument();
});
