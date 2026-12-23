// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';
import { createApiClient } from '../api/client';
import { FanLibraryPage } from './FanLibraryPage';
import { FanMediaPage } from './FanMediaPage';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as downloads from './original-download';
import { allowed, geometry, initialFilters, matches, original } from './workbench';
import type { Asset } from './workbench';

const uid = '955f616a-935a-4822-828a-064b8ec987d5';
const item: Asset = {
  id: uid,
  filename: '球场.jpg',
  source: 'DIRECT',
  uploadedAt: '2026-12-21T16:04:00Z',
  kind: 'image',
  status: 'accepted',
  width: 2160,
  height: 3840,
  durationMs: null,
  caption: '全场航拍',
  contributorName: '合成投稿人',
  creditName: '',
  contentType: 'image/jpeg',
  byteLength: 4096,
  eventId: null,
  assignedEventId: null,
  commercial: null,
  promo: { brand: '', channels: [], expiresAt: '2099-01-01', status: 'active' },
  canReview: true,
  reviewNote: '',
  promoUse: { ok: true, reason: '' },
  commercialUse: { ok: false, reason: '未授权' },
};
const pending: Asset = {
  ...item,
  id: 'second',
  filename: '热身.jpg',
  caption: '赛前热身',
  status: 'pending_review',
  promo: null,
  promoUse: { ok: false, reason: '未入库' },
};
function view(items: Asset[], userId = 'one', role = 'admin', organizationId = 'org') {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
    const data = String(url).endsWith('/projects')
      ? { projects: [] }
      : String(url).endsWith('/library')
        ? { items, role, nextCursor: null }
        : String(url).endsWith('/workbench')
          ? { packs: [], events: [], downloads: [] }
          : {
              receivesHere: false,
              orgId: 'other',
              orgName: '其他机构',
              canEdit: true,
              activeOrganizations: 2,
              autoWhenSingleOrg: false,
            };
    return Response.json({ data, meta: { requestId: 'test' } });
  });
  const context = {
    client: createApiClient({ fetcher }),
    userId,
    organizationId,
    onSessionRefresh: async () => {},
  };
  render(<FanLibraryPage context={context} />);
  return fetcher;
}
const button = (name: string) => screen.getByRole('button', { name });
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

it('filters portrait 4K and NTSC rate from measured values, distinguishes missing metadata and Beijing dates', () => {
  expect(geometry(item)).toMatchObject({ quality: '4K', direction: '竖屏' });
  expect(
    matches(item, {
      ...initialFilters,
      quality: 2160,
      start: '2026-12-22',
      end: '2026-12-22',
      direction: '竖屏',
    }),
  ).toBe(true);
  expect(matches(item, { ...initialFilters, quality: 2160, direction: '横屏' })).toBe(false);
  expect(matches(item, { ...initialFilters, fps: 60 })).toBe(false);
  expect(matches({ ...item, kind: 'video' }, { ...initialFilters, fps: 60 }, { fps: 59.94 })).toBe(
    true,
  );
});
it('never builds a preview download or a URL for withdrawn, expired, or review-only assets', () => {
  expect(original(item, '/v1')).toMatchObject({
    url: '/v1/items/' + uid + '/original?purpose=promo',
  });
  expect(original({ ...item, status: 'withdrawn' }, '/v1')).toBeNull();
  expect(
    original({ ...item, promo: { ...item.promo!, expiresAt: '2020-01-01' } }, '/v1'),
  ).toBeNull();
  expect(original(pending, '/v1')).toBeNull();
  expect(allowed({ ...item, promoUse: { ok: false, reason: '人物许可未通过' } }, 'promo')).toBe(
    false,
  );
});
it('separates selection, review and personal picks across organizations and accounts', async () => {
  view([item, pending]);
  fireEvent.click(await screen.findByRole('button', { name: '精选 全场航拍' }));
  fireEvent.click(button('选择 赛前热身'));
  expect(button('批量下载原片')).toBeEnabled();
  fireEvent.click(button('我的精选'));
  expect(screen.queryByRole('button', { name: '批量下载原片' })).not.toBeInTheDocument();
  expect(screen.queryByText('赛前热身')).not.toBeInTheDocument();
  expect(JSON.stringify(localStorage)).not.toContain('全场航拍');
  for (const [user, org, count] of [
    ['one', 'org', 1],
    ['two', 'org', 0],
    ['one', 'elsewhere', 0],
  ] as const) {
    cleanup();
    view([item], user, 'admin', org);
    await screen.findByRole('button', { name: '预览 全场航拍' });
    fireEvent.click(button('我的精选'));
    expect(screen.queryAllByRole('button', { name: '预览 全场航拍' })).toHaveLength(count);
  }
});
it('does not request withdrawn photos, and does not enable unauthorized approvals', async () => {
  const { getByRole } = screen;
  view([
    { ...pending, canReview: false },
    { ...item, status: 'withdrawn' },
  ]);
  await screen.findByRole('button', { name: '预览 赛前热身' });
  expect(button('下载原片')).toBeDisabled();
  expect(screen.queryByText('审核入库')).not.toBeInTheDocument();
  fireEvent.click(getByRole('button', { name: '下一份' }));
  expect(screen.getByText('投稿已撤回，停止预览')).toBeInTheDocument();
  expect(document.querySelector('img[src*="' + uid + '"]')).toBeNull();
  fireEvent.click(button('上一份'));
  expect(screen.getByRole('heading', { name: '赛前热身' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'ArrowRight' });
  expect(screen.getByText('投稿已撤回，停止预览')).toBeInTheDocument();
  expect(document.querySelector('[src*="' + uid + '"]')).toBeNull();
});
it('opens approval only on request and waits for explicit confirmation', async () => {
  const fetcher = view([pending]);
  fireEvent.click(await screen.findByRole('button', { name: '审核入库' }));
  const requests = () => fetcher.mock.calls.filter(([url]) => String(url).endsWith('/review'));
  expect(requests()).toHaveLength(0);
  fireEvent.click(button('确认审核入库'));
  await waitFor(() => expect(requests()).toHaveLength(1));
  expect(requests()[0][1]?.method).toBe('POST');
});

it('keeps the preview on the visible page when the selected favorite disappears', async () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...item,
    id: 'p' + i,
    caption: '镜头' + (i + 1),
  }));
  localStorage.setItem('scb:fan:stars:org:one', JSON.stringify(rows.map((a) => a.id)));
  view(rows);
  await screen.findByRole('button', { name: '预览 镜头1' });
  fireEvent.click(button('我的精选'));
  fireEvent.click(button('下一页'));
  fireEvent.click(button('精选 镜头10'));
  expect(screen.getByRole('heading', { name: '镜头11' })).toBeInTheDocument();
  fireEvent.click(button('下一份'));
  expect(screen.getByRole('heading', { name: '镜头12' })).toBeInTheDocument();
});

it('keeps commercial use separate from promo, including changed grant scope', () => {
  const both = {
    ...item,
    commercial: { ...item.promo!, brand: '球赛', channels: ['海报'] },
    commercialUse: { ok: true, reason: '' },
  };
  const scope = { purpose: 'commercial' as const };
  expect(original(both, '/v1', scope)?.url).toContain('purpose=commercial');
  expect(original(both, '/v1', { ...scope, brand: '其他品牌' })).toBeNull();
  expect(original(both, '/v1', { ...scope, channels: ['电视'] })).toBeNull();
  expect(original(item, '/v1', scope)).toBeNull();
});
it('does not approve drafts hidden by a change of filters', async () => {
  view([item, pending]);
  fireEvent.click(await screen.findByRole('button', { name: '选择 赛前热身' }));
  expect(button('批量入库')).toBeEnabled();
  fireEvent.change(screen.getByLabelText('素材类型'), { target: { value: 'video' } });
  expect(screen.queryByRole('button', { name: '批量入库' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('素材类型'), { target: { value: 'image' } });
  expect(button('选择 赛前热身')).toHaveAttribute('aria-pressed', 'false');
});

it('keeps the existing intake destination until a different option is explicitly selected', async () => {
  const api = view([item]);
  fireEvent.click(await screen.findByRole('button', { name: '首页直传设置' }));
  expect(button('确认保存')).toBeDisabled();
  fireEvent.change(screen.getByRole('combobox', { name: '接收方式' }), {
    target: { value: 'org' },
  });
  expect(button('确认保存')).toBeEnabled();
  expect(api.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false);
});

it('starts internal downloads on the first click, skips blocked files and never approves a submission', async () => {
  const org = '10000000-0000-4000-8000-000000000001';
  const a = { ...pending, id: uid, canDownloadForEditing: true };
  const b = { ...item, id: '20000000-0000-4000-8000-000000000002', canDownloadForEditing: true };
  const save = vi
    .spyOn(downloads, 'downloadOriginals')
    .mockImplementation(async (files, _signal, _progress, result) => {
      for (const file of files) result(file.id, null);
      return 'saved';
    });
  const fetcher = view(
    [a, b, { ...pending, caption: '已拒绝照片', status: 'rejected' }],
    'one',
    'admin',
    org,
  );
  await screen.findByRole('button', { name: '预览 赛前热身' });
  expect(screen.getByText('可下载用于内部剪辑')).toBeInTheDocument();
  fireEvent.click(button('下载原片'));
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0][0].map((f) => f.url)).toEqual([
    '/v1/orgs/' + org + '/fan-media/items/' + uid + '/original?purpose=internal_edit',
  ]);
  expect(screen.queryByText('开始下载')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('关闭')).toBeEnabled());
  fireEvent.click(screen.getByText('关闭'));
  for (const title of ['赛前热身', '全场航拍', '已拒绝照片'])
    fireEvent.click(button('选择 ' + title));
  fireEvent.click(button('批量下载原片'));
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1][0].map((f) => f.id)).toEqual([a.id, b.id]);
  expect(save.mock.calls[1][0].every((f) => f.url.endsWith('?purpose=internal_edit'))).toBe(true);
  await waitFor(() => expect(screen.getByText('关闭')).toBeEnabled());
  expect(fetcher.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
});
it('keeps internal downloads separate from explicit external scopes and fails closed on missing capability', () => {
  const a = { ...pending, canDownloadForEditing: true };
  expect(original(a, '/v1', { purpose: 'promo' })).toBeNull();
  expect(original(a, '/v1', { purpose: 'commercial' })).toBeNull();
  expect(
    original({ ...item, canDownloadForEditing: true }, '/v1', { purpose: 'promo' })?.url,
  ).toContain('?purpose=promo');
  expect(matches(a, { ...initialFilters, use: 'none' })).toBe(true);
  expect(original({ ...a, status: 'withdrawn' }, '/v1')).toBeNull();
  expect(original({ ...a, status: 'rejected' }, '/v1')).toBeNull();
  expect(original({ ...a, canDownloadForEditing: false }, '/v1')).toBeNull();
  expect(original(pending, '/v1')).toBeNull();
});

it('labels internal editing in the event list independently of the external use selection', async () => {
  const org = '10000000-0000-4000-8000-000000000001';
  const save = vi.spyOn(downloads, 'downloadOriginals').mockResolvedValue('saved');
  const context = {
    client: createApiClient({
      fetcher: async () =>
        Response.json({
          data: { items: [{ ...pending, id: uid, canDownloadForEditing: true }], nextCursor: null },
          meta: { requestId: 'test' },
        }),
    }),
    organizationId: org,
    userId: 'one',
    onSessionRefresh: async () => {},
  };
  render(
    <MemoryRouter initialEntries={['/events/game/fan-media']}>
      <Routes>
        <Route path="/events/:eventId/fan-media" element={<FanMediaPage context={context} />} />
      </Routes>
    </MemoryRouter>,
  );
  const editing = await screen.findByRole('button', { name: '下载原片（内部剪辑）' });
  fireEvent.change(screen.getByLabelText('对外取用用途'), { target: { value: 'commercial' } });
  expect(screen.queryByRole('button', { name: '商业取用' })).not.toBeInTheDocument();
  fireEvent.click(editing);
  await screen.findByText('原片已保存');
  expect(save.mock.calls[0][0][0].url).toBe(
    '/v1/orgs/' + org + '/fan-media/items/' + uid + '/original?purpose=internal_edit',
  );
});
