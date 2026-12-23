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
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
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
  sessionStorage.clear();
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
  fireEvent.click(button('视频'));
  expect(screen.getByText('隐藏 1 份')).toBeVisible();
  expect(screen.queryByRole('button', { name: '批量入库' })).not.toBeInTheDocument();
  fireEvent.click(button('查看全部已选'));
  expect(screen.queryByRole('button', { name: '批量入库' })).not.toBeInTheDocument();
  fireEvent.click(button('关闭'));
  fireEvent.click(button('照片'));
  expect(button('选择 赛前热身')).toHaveAttribute('aria-pressed', 'true');
});

it('keeps the existing intake destination until a different option is explicitly selected', async () => {
  const api = view([item]);
  fireEvent.click(await screen.findByRole('button', { name: '管理工具' }));
  fireEvent.click(await screen.findByRole('button', { name: '首页直传设置' }));
  expect(button('确认保存')).toBeDisabled();
  fireEvent.change(screen.getByRole('combobox', { name: '接收方式' }), {
    target: { value: 'org' },
  });
  expect(button('确认保存')).toBeEnabled();
  expect(api.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false);
});

it('waits for an explicit download method, skips blocked files and never approves a submission', async () => {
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
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(button('普通下载'));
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
  expect(save).toHaveBeenCalledOnce();
  fireEvent.click(button('普通下载全部 · ZIP'));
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

it('restores the exact third cut after switching assets and reloading, then updates and undoes against the correct version', async () => {
  const video: Asset = {
    ...item,
    kind: 'video',
    contentType: 'video/mp4',
    filename: '主片.mp4',
    durationMs: 48400,
    canDownloadForEditing: true,
  };
  const photo = { ...pending, canDownloadForEditing: true };
  const opening = { assetId: uid, startMs: 2297, endMs: 8000, note: '开篇' };
  const still = { assetId: photo.id, startMs: 0, endMs: null, note: '观众' };
  const closing = { ...opening, startMs: 39123, endMs: 47242, note: '结尾' };
  let stored = { id: 'test-project', name: '开幕式', version: 3, shots: [opening, still, closing] };
  const writes: (typeof stored)[] = [];
  const client = createApiClient({
    fetcher: async (url, init) => {
      let data: unknown = { packs: [], events: [], downloads: [] };
      if (String(url).endsWith('/library'))
        data = { role: 'admin', items: [video, photo], nextCursor: null };
      if (String(url).endsWith('/projects')) {
        if (init?.method === 'POST') {
          const p = JSON.parse(String(init.body));
          writes.push(p);
          stored = { ...p, version: p.version + 1 };
          data = stored;
        } else data = { projects: [stored] };
      }
      if (String(url).endsWith('/intake')) data = null;
      return Response.json({ data, meta: { requestId: 'test' } });
    },
  });
  const mount = () =>
    render(
      <FanLibraryPage
        context={{ client, userId: 'one', organizationId: 'org', onSessionRefresh: async () => {} }}
      />,
    );
  const loadVideo = () => {
    const v = document.querySelector('video')!;
    Object.defineProperty(v, 'duration', { value: 48.4, configurable: true });
    fireEvent.loadedMetadata(v);
    return v;
  };
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const first = mount();
  fireEvent.click(await screen.findByRole('button', { name: '镜头 3 · 全场航拍' }));
  const v = loadVideo();
  expect(v.currentTime).toBe(39.123);
  v.currentTime = 41.1;
  fireEvent.keyDown(document.body, { key: 'i', isComposing: true });
  expect(screen.getByRole('slider', { name: '入点' })).toHaveValue('39123');
  fireEvent.keyDown(document.body, { key: 'i' });
  fireEvent.click(button('预览 赛前热身'));
  fireEvent.click(button('预览 全场航拍'));
  expect(loadVideo().currentTime).toBe(41.1);
  expect(button('更新镜头 03')).toBeEnabled();
  first.unmount();
  mount();
  await screen.findByRole('button', { name: '更新镜头 03' });
  expect(loadVideo().currentTime).toBe(41.1);
  expect(screen.getByRole('slider', { name: '入点' })).toHaveValue('41100');
  expect(screen.getByText(/2 份原片.*13.82/)).toBeVisible();
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'z' });
  expect(button('专注模式')).toHaveAttribute('aria-pressed', 'false');
  fireEvent.keyDown(document.body, { key: 'z' });
  expect(button('退出专注')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(button('专注模式')).toBeVisible();
  expect(writes).toHaveLength(0);
  fireEvent.click(button('更新镜头 03'));
  await waitFor(() => expect(button('撤销清单操作')).toBeEnabled());
  expect(writes).toHaveLength(1);
  expect(writes[0].version).toBe(3);
  expect(writes[0].shots).toEqual([opening, still, { ...closing, startMs: 41100 }]);
  expect(screen.getByText(/2 份原片.*11.85/)).toBeVisible();
  loadVideo();
  fireEvent.click(button('另存新镜头'));
  expect(screen.getByText(/该镜头已在清单中/)).toBeVisible();
  expect(writes).toHaveLength(1);
  fireEvent.click(button('撤销清单操作'));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({ version: 4, shots: [opening, still, closing] });
  await waitFor(() => expect(button('撤销清单操作')).toBeDisabled());
  fireEvent.click(button('镜头 3 · 全场航拍'));
  const returned = loadVideo();
  returned.currentTime = 42;
  fireEvent.keyDown(document.body, { key: 'i' });
  fireEvent.click(button('编辑镜头 3'));
  fireEvent.click(button('前移'));
  await waitFor(() => expect(button('更新镜头 02')).toBeEnabled());
  fireEvent.click(button('更新镜头 02'));
  await waitFor(() => expect(writes).toHaveLength(4));
  expect(writes[3]).toMatchObject({
    version: 6,
    shots: [opening, { ...closing, startMs: 42000 }, still],
  });
});
