// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTransfers } from './WorkbenchDialogs';
import * as transfers from './original-download';
import type { Asset, DownloadScope, Pack } from './workbench';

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

function Workbench({
  items,
  scope,
  assets,
  packs,
  refresh = () => {},
}: {
  items: Asset[];
  scope?: DownloadScope;
  assets?: ReadonlyMap<string, Asset>;
  packs?: readonly Pack[];
  refresh?: () => void;
}) {
  const { open, dialog, trigger } = useTransfers(root, refresh, assets, packs);
  return (
    <>
      <button
        onClick={() =>
          open(
            items,
            scope,
            items.map(({ id }) => ({ assetId: id })),
          )
        }
      >
        下载清单原片
      </button>
      {trigger}
      {dialog}
    </>
  );
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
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

function heldDownload() {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const save = vi
    .spyOn(transfers, 'downloadOriginals')
    .mockImplementationOnce(async (files, _signal, _progress, result, method) => {
      await pending;
      for (const file of files) result(file.id, null);
      return method === 'folder' ? 'saved' : 'started';
    })
    .mockImplementation(async (files, _signal, _progress, result) => {
      for (const file of files) result(file.id, null);
      return 'started';
    });
  return { save, finish: () => act(async () => finish()) };
}

it('Esc 与最小化都只收起窗口，ZIP 加权进度可展开，交给浏览器后解除离开警告', async () => {
  const { save, finish } = heldDownload();
  start([photo, video]);
  click('普通下载全部 · ZIP');
  expect(screen.getByText(/刷新或离开工作台/)).toBeVisible();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog')).toBeNull();
  const [, signal, progress] = save.mock.calls[0];
  expect(signal.aborted).toBe(false);
  act(() => progress(photo.id, photo.byteLength));
  expect(screen.getByRole('button', { name: /^下载任务 · 下载中/ })).toHaveTextContent('50%');
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  click(/^下载任务/);
  expect(screen.getByRole('progressbar', { name: '本次下载进度' })).toHaveValue(50);
  click('最小化');
  expect(screen.queryByRole('dialog')).toBeNull();
  await finish();
  expect(screen.getByRole('button', { name: /^下载任务 · 已发起/ })).toBeVisible();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  click(/^下载任务/);
  expect(screen.getByText('已发起 2 份')).toBeVisible();
  click('移除本批');
  expect(screen.queryByRole('button', { name: /^下载任务/ })).toBeNull();
  expect(save).toHaveBeenCalledOnce();
});

it('不同批次按用途和原片去重，运行时不覆盖、不并发，待处理批次须另行点击', async () => {
  const { save, finish } = heldDownload();
  const picker = vi.fn();
  vi.stubGlobal('showDirectoryPicker', picker);
  const page = render(<Workbench items={[video]} />);
  click('下载清单原片');
  click('选择文件夹');
  click('最小化');
  click('下载清单原片');
  expect(screen.queryByLabelText('切换下载批次')).toBeNull();
  click('最小化');
  page.rerender(<Workbench items={[video, photo]} />);
  click('下载清单原片');
  expect(screen.getByText(/跳过其他批次中相同用途的 1 份/)).toBeVisible();
  expect(screen.getByText(/结束后请手动启动本批/)).toBeVisible();
  expect(screen.getByRole('button', { name: '普通下载' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: '选择文件夹' })).toBeNull();
  expect(screen.getByLabelText('切换下载批次')).toHaveValue('2');
  click('查看下载中');
  expect(screen.getByLabelText('切换下载批次')).toHaveValue('1');
  click('最小化');
  await finish();
  expect(save).toHaveBeenCalledOnce();
  expect(picker).not.toHaveBeenCalled();
  click(/^下载任务 · 待开始/);
  expect(screen.getByLabelText('切换下载批次')).toHaveValue('2');
  click('普通下载');
  await screen.findByText('已发起 1 份');
  expect(save.mock.calls.map(([files, , , , method]) => [files[0].id, method])).toEqual([
    [video.id, 'folder'],
    [photo.id, 'browser'],
  ]);
  fireEvent.change(screen.getByLabelText('切换下载批次'), { target: { value: '1' } });
  expect(screen.getByText('已保存 1 份')).toBeVisible();
});

it('单份普通下载不虚构百分比，停止后等旧调用结束再开放重试，迟到结果不能改状态', async () => {
  const { save, finish } = heldDownload();
  start([photo]);
  click('普通下载');
  click('最小化');
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
  click(/^下载任务/);
  click('停止下载');
  expect(save.mock.calls[0][1].aborted).toBe(true);
  expect(screen.getByRole('button', { name: '普通下载' })).toBeDisabled();
  await finish();
  expect(screen.getByRole('alert')).toHaveTextContent('已取消');
  expect(screen.queryByText('已发起')).toBeNull();
  click('普通下载');
  await screen.findByText('已发起 1 份');
  expect(save).toHaveBeenCalledTimes(2);
});

it('同一文件不同用途独立，待处理批次随最新素材授权复核，不回退到内部剪辑', async () => {
  const { save, finish } = heldDownload();
  const licensed: Asset = {
    ...photo,
    status: 'accepted',
    promo: { status: 'active', brand: '', channels: [], expiresAt: '2099-01-01T00:00:00Z' },
    promoUse: { ok: true, reason: '' },
  };
  const page = render(<Workbench items={[licensed]} />);
  click('下载清单原片');
  click('普通下载');
  click('最小化');
  page.rerender(<Workbench items={[licensed]} scope={{ purpose: 'promo' }} />);
  click('下载清单原片');
  expect(screen.getByLabelText('切换下载批次')).toHaveValue('2');
  expect(screen.getByText(/赛事宣传/)).toBeVisible();
  await finish();
  page.rerender(<Workbench items={[photo]} assets={new Map([[photo.id, photo]])} />);
  expect(screen.getByText(/权限或用途已变化/)).toBeVisible();
  expect(screen.queryByRole('button', { name: '普通下载' })).toBeNull();
  page.rerender(<Workbench items={[]} assets={new Map()} />);
  expect(screen.getByText(/尚未加载或已移除/)).toBeVisible();
  expect(document.querySelector('.fp-transfer-row img')).toBeNull();
  page.rerender(<Workbench items={[licensed]} assets={new Map([[photo.id, licensed]])} />);
  click('普通下载');
  await screen.findByText('已发起 1 份');
  expect(save.mock.calls.map(([files]) => files[0].url.split('?')[1])).toEqual([
    'purpose=internal_edit',
    'purpose=promo',
  ]);
});

it('切换账号卸载工作台时取消后台请求，清除排队清单且忽略旧任务回调', async () => {
  const { save, finish } = heldDownload();
  const refresh = vi.fn();
  const page = render(<Workbench key="org:user1" items={[photo]} refresh={refresh} />);
  click('下载清单原片');
  click('普通下载');
  click('最小化');
  page.rerender(<Workbench key="org:user1" items={[video]} refresh={refresh} />);
  click('下载清单原片');
  click('最小化');
  page.rerender(<Workbench key="org:user2" items={[video]} refresh={refresh} />);
  expect(save.mock.calls[0][1].aborted).toBe(true);
  await finish();
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: /^下载任务/ })).toBeNull();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});

it('后台出现写入失败后保留成功状态，展开只重试失败项，移除排队批次不影响下载', async () => {
  vi.stubGlobal('showDirectoryPicker', vi.fn());
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const save = vi
    .spyOn(transfers, 'downloadOriginals')
    .mockImplementationOnce(async (files, _signal, _progress, result) => {
      result(files[0].id, null);
      await pending;
      result(files[1].id, '磁盘写入失败');
      return 'saved';
    })
    .mockImplementationOnce(async (files, _signal, _progress, result) => {
      result(files[0].id, null);
      return 'saved';
    });
  const page = render(<Workbench items={[photo, video]} />);
  click('下载清单原片');
  click('选择文件夹');
  click('最小化');
  page.rerender(<Workbench items={[{ ...photo, id: 'third' }]} />);
  click('下载清单原片');
  click('移除本批');
  expect(save.mock.calls[0][1].aborted).toBe(false);
  expect(screen.getByText('已保存')).toBeVisible();
  click('最小化');
  await act(async () => finish());
  click(/^下载任务 · 部分失败/);
  expect(screen.getByText('磁盘写入失败')).toBeVisible();
  click('重试失败项');
  await screen.findByText('已保存 2 份');
  expect(save.mock.calls[1][0].map((file) => file.id)).toEqual([video.id]);
  expect(save.mock.calls[1][4]).toBe('folder');
  fireEvent.click(screen.getByText('关闭'));
  expect(screen.getByRole('button', { name: /^下载任务 · 已保存/ })).toBeVisible();
});

it('排队期间宣传授权到期，不能在点击时静默改用广告用途', () => {
  const now = Date.now();
  const grant = {
    status: 'active',
    brand: '合成',
    channels: ['现场'],
    expiresAt: new Date(now + 60_000).toISOString(),
  };
  const save = vi.spyOn(transfers, 'downloadOriginals');
  start([
    {
      ...photo,
      status: 'accepted',
      canDownloadForEditing: false,
      promoUse: { ok: true, reason: '' },
      promo: grant,
      commercialUse: { ok: true, reason: '' },
      commercial: { ...grant, expiresAt: new Date(now + 180_000).toISOString() },
    },
  ]);
  expect(screen.getByText(/赛事宣传/)).toBeVisible();
  vi.spyOn(Date, 'now').mockReturnValue(now + 90_000);
  click('普通下载');
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('权限已变化');
  expect(screen.queryByText(/商业广告/)).toBeNull();
});

it('最小化后剪辑包缺失、成员移除、用途或渠道变化，都禁止按旧批次重试', async () => {
  const grant = {
    status: 'active',
    brand: '合成',
    channels: ['现场', '海报'],
    expiresAt: '2099-01-01T00:00:00Z',
  };
  const licensed: Asset = {
    ...photo,
    status: 'accepted',
    promoUse: { ok: true, reason: '' },
    promo: grant,
    commercialUse: { ok: true, reason: '' },
    commercial: grant,
  };
  const pack: Pack = {
    id: 'one',
    name: '合成包',
    assetIds: [photo.id],
    purpose: 'commercial',
    brand: grant.brand,
    channels: ['现场'],
  };
  const save = vi
    .spyOn(transfers, 'downloadOriginals')
    .mockImplementation(async (files, _signal, _progress, result) => {
      result(files[0].id, '保存失败');
      return 'started';
    });
  const page = render(<Workbench items={[licensed]} scope={pack} packs={[pack]} />);
  click('下载清单原片');
  click('普通下载');
  await screen.findByText('保存失败');
  fireEvent.click(screen.getByText('关闭'));
  page.rerender(<Workbench items={[licensed]} packs={[]} />);
  click(/^下载任务/);
  for (const packs of [
    [],
    [{ ...pack, id: 'another' }],
    [{ ...pack, assetIds: [] }],
    [{ ...pack, purpose: 'promo' as const }],
    [{ ...pack, brand: '其他' }],
    [{ ...pack, channels: ['海报'] }],
  ]) {
    page.rerender(<Workbench items={[licensed]} packs={packs} />);
    expect(screen.getByText(/剪辑包、素材成员或授权已变化/)).toBeVisible();
    expect(screen.queryByRole('button', { name: '重试失败项' })).toBeNull();
    expect(document.querySelector('.fp-transfer-row img, .fp-transfer-row button')).toBeNull();
  }
  expect(save).toHaveBeenCalledOnce();
  page.rerender(<Workbench items={[licensed]} packs={[pack]} />);
  click('重试失败项');
  await screen.findByText('保存失败');
  expect(save.mock.calls[1][0][0].url).toBe(save.mock.calls[0][0][0].url);
});

it('已选原片分散在不同的待下载批次时，列出全部批次且不重复添加', () => {
  const page = render(<Workbench items={[photo]} />);
  click('下载清单原片');
  fireEvent.click(screen.getByText('关闭'));
  page.rerender(<Workbench items={[video]} />);
  click('下载清单原片');
  fireEvent.click(screen.getByText('关闭'));
  page.rerender(<Workbench items={[video, photo]} />);
  click('下载清单原片');
  expect(screen.getByText(/已在第 1、2 批/)).toBeVisible();
  expect(screen.getAllByRole('option')).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('切换下载批次'), { target: { value: '2' } });
  expect(screen.queryByText(/已在第 1、2 批/)).toBeNull();
});

it.each([false, true])(
  '停止时已在关闭磁盘文件，仅当前账号接收已保存状态，切换账号=%s',
  async (switchUser) => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const writer = { write: vi.fn(), close: vi.fn(() => pending), abort: vi.fn() };
    vi.stubGlobal('showSaveFilePicker', async () => ({
      kind: 'file',
      getFile: async () => ({ size: 0 }),
      createWritable: async () => writer,
    }));
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(new Uint8Array(photo.byteLength), {
          headers: { 'content-type': photo.contentType },
        }),
    );
    const refresh = vi.fn();
    const page = render(<Workbench key="org:user1" items={[photo]} refresh={refresh} />);
    click('下载清单原片');
    click('选择保存位置');
    await waitFor(() => expect(writer.close).toHaveBeenCalledOnce());
    click('停止下载');
    if (switchUser) page.rerender(<Workbench key="org:user2" items={[photo]} refresh={refresh} />);
    await act(async () => finish());
    if (switchUser) {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(refresh).not.toHaveBeenCalled();
    } else {
      expect(screen.getByText('已保存 1 份')).toBeVisible();
      expect(screen.queryByRole('button', { name: '普通下载' })).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(refresh).toHaveBeenCalledOnce();
    }
  },
);
