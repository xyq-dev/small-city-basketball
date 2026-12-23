// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTransfers } from './WorkbenchDialogs';
import * as transfers from './original-download';
import type { Asset } from './workbench';

const root = '/v1/orgs/10000000-0000-4000-8000-000000000001/fan-media';
const photo: Asset = {
  id: '20000000-0000-4000-8000-000000000001',
  caption: '加油照片',
  filename: '加油.jpg',
  byteLength: 123,
  contributorName: '合成',
  creditName: '',
  contentType: 'image/jpeg',
  uploadedAt: null,
  source: 'DIRECT',
  status: 'pending_review',
  kind: 'image',
  width: 100,
  height: 100,
  durationMs: null,
  eventId: null,
  assignedEventId: null,
  canDownloadForEditing: true,
  canReview: true,
  reviewNote: '',
  promo: null,
  commercial: null,
  promoUse: { ok: false, reason: '无宣传授权' },
  commercialUse: { ok: false, reason: '无商业授权' },
};
const video: Asset = {
  ...photo,
  id: '20000000-0000-4000-8000-000000000002',
  caption: '开幕视频',
  filename: '开幕.mp4',
  kind: 'video',
  contentType: 'video/mp4',
};

function Workbench({ items }: { items: Asset[] }) {
  const { open, dialog } = useTransfers(root, () => {});
  return (
    <>
      <button
        onClick={() =>
          open(
            items,
            undefined,
            items.map(({ id }) => ({ assetId: id })),
          )
        }
      >
        下载清单原片
      </button>
      {dialog}
    </>
  );
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
function start(items: Asset[]) {
  render(<Workbench items={items} />);
  click('下载清单原片');
}
beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = false;
      },
    },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('显示去重与镜头编号，目录拒绝后允许改用普通下载，仅标记发起的那份', async () => {
  const picker = vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
  vi.stubGlobal('showDirectoryPicker', picker);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  start([video, photo, video]);
  expect(screen.getByText('3 个镜头，合并为 2 份原片')).toBeVisible();
  expect(screen.getByText(/镜头 01、03/)).toBeVisible();
  expect(picker).not.toHaveBeenCalled();
  click('选择文件夹');
  expect(await screen.findByRole('alert')).toHaveTextContent('未获文件夹写入权限');
  expect(picker).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
  const save = vi
    .spyOn(transfers, 'downloadOriginals')
    .mockImplementation(async (files, _signal, _progress, result) => {
      result(files[0].id, null);
      return 'started';
    });
  const row = screen.getByText(photo.caption).closest('.fp-transfer-row')! as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: '普通下载' }));
  expect(await screen.findByText('未发起')).toBeVisible();
  expect(screen.getByText('已发起 1 份')).toBeVisible();
  expect(screen.queryByText('已保存')).not.toBeInTheDocument();
  expect(save.mock.calls[0][4]).toBe('browser');
  expect(save.mock.calls[0][0]).toEqual([
    expect.objectContaining({
      id: photo.id,
      url: root + '/items/' + photo.id + '/original?purpose=internal_edit',
    }),
  ]);
});

it('主动取消保留普通下载且不自动重试', async () => {
  const picker = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
  vi.stubGlobal('showDirectoryPicker', picker);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  start([photo]);
  click('选择文件夹');
  expect(await screen.findByRole('alert')).toHaveTextContent('已取消');
  expect(picker).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '普通下载' })).toBeEnabled();
});

it('部分磁盘写入失败后只重试失败的一项，不覆盖已成功状态', async () => {
  vi.stubGlobal('showDirectoryPicker', vi.fn());
  const save = vi
    .spyOn(transfers, 'downloadOriginals')
    .mockImplementationOnce(async (files, _signal, _progress, result) => {
      result(files[0].id, null);
      result(files[1].id, '保存失败');
      return 'saved';
    })
    .mockImplementationOnce(async (files, _signal, _progress, result) => {
      result(files[0].id, null);
      return 'saved';
    });
  start([video, photo, video]);
  click('选择文件夹');
  await waitFor(() => expect(screen.getByRole('button', { name: '重试失败项' })).toBeEnabled());
  expect(screen.getAllByText('已保存')).toHaveLength(1);
  click('重试失败项');
  expect(await screen.findByText('已保存 2 份')).toBeVisible();
  expect(save.mock.calls.map(([files]) => files.map((f) => f.id))).toEqual([
    [video.id, photo.id],
    [photo.id],
  ]);
});

it('超出 ZIP 预算时逐份仍可用，不可用素材不展示预览或下载', () => {
  start([
    { ...video, byteLength: 128 * 1024 * 1024 },
    photo,
    { ...photo, id: 'denied', caption: '撤回文件', status: 'withdrawn' },
  ]);
  expect(screen.getByText(/128 MB/)).toBeVisible();
  expect(screen.queryByRole('button', { name: /ZIP/ })).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: '普通下载' })).toHaveLength(2);
  const unavailable = screen.getByText('撤回文件').closest('.fp-transfer-row');
  expect(unavailable?.querySelector('img, video, button')).toBeNull();
});
