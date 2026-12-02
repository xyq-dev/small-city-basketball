// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PosterStudioContext } from '../context';
import { PosterImageGenerator, type PosterImageRequest } from './poster-image-generator';

const endpoint = '/v1/platform/poster-studio/images';
const configured = () => new Response(JSON.stringify({ configured: true, size: '1152x2048' }));
const png = () =>
  new Response(new Blob(['test-png'], { type: 'image/png' }), {
    headers: { 'content-type': 'image/png' },
  });
const failed = (status = 502) =>
  new Response(JSON.stringify({ error: { code: 'GENERATION_FAILED', message: '上游生成失败' } }), {
    status,
  });
function generator(
  prepareRequests = () => [{ prompt: '第一场' }],
  canGenerateImages = true,
  onUnauthorized = vi.fn(),
) {
  return (
    <PosterStudioContext.Provider
      value={{
        scopeKey: 'platform-user',
        canGenerateImages,
        portalContainer: null,
        onUnauthorized,
      }}
    >
      <PosterImageGenerator prepareRequests={prepareRequests} count={2} disabledReason="" />
    </PosterStudioContext.Provider>
  );
}
async function ready() {
  await waitFor(() => expect(screen.getByRole('button', { name: /一键生成海报/ })).toBeEnabled());
}
beforeEach(() => {
  let image = 0;
  URL.createObjectURL = vi.fn(() => `blob:test-${++image}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('平台图片服务交互', () => {
  it('无授权时不发起服务检查或生成请求', () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(generator(undefined, false));
    fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.getByText(/仅平台管理员可使用 AI 成图/)).toBeVisible();
  });

  it('服务未配置时禁用生成，显式重新检查后才启用', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ configured: false })))
      .mockResolvedValueOnce(configured());
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    await screen.findByText(/图片服务尚未配置/);
    expect(screen.getByRole('button', { name: /一键生成海报/ })).toBeDisabled();
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '重新检查' }));
    await ready();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('多张按快照依次生成，失败不自动重试，手动恢复只请求余下图片', async () => {
    const requests: PosterImageRequest[] = [
      { prompt: '第一张旧信息' },
      { prompt: '第二张旧信息', backgroundImage: 'data:image/jpeg;base64,aA==' },
    ];
    const prepare = vi.fn(() => requests);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(configured())
      .mockResolvedValueOnce(png())
      .mockResolvedValueOnce(failed())
      .mockResolvedValueOnce(png());
    vi.stubGlobal('fetch', fetcher);
    const { unmount } = render(generator(prepare));
    await ready();
    fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
    await screen.findByRole('alert');
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(screen.getAllByRole('link', { name: /下载 PNG 原图/ })).toHaveLength(1);
    requests[1].prompt = '后来修改的信息';
    fireEvent.click(screen.getByRole('button', { name: '继续生成剩余 1 张' }));
    await screen.findByText('全部海报已生成，请核对中文、日期和比分后下载发布。');
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(JSON.parse(fetcher.mock.calls[3][1].body)).toEqual({
      prompt: '第二张旧信息',
      backgroundImage: 'data:image/jpeg;base64,aA==',
      quality: 'medium',
    });
    expect(screen.getAllByRole('link', { name: /下载 PNG 原图/ })).toHaveLength(2);
    expect(
      fetcher.mock.calls.every(
        ([url, options]) => url === endpoint && options.credentials === 'same-origin',
      ),
    ).toBe(true);
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-1');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-2');
  });

  it('检查和生成收到 401 时通知后台清空会话', async () => {
    const unauthorized = vi.fn();
    const fetcher = vi.fn().mockResolvedValueOnce(failed(401));
    vi.stubGlobal('fetch', fetcher);
    const first = render(generator(undefined, true, unauthorized));
    await waitFor(() => expect(unauthorized).toHaveBeenCalledTimes(1));
    first.unmount();
    fetcher.mockResolvedValueOnce(configured()).mockResolvedValueOnce(failed(401));
    render(generator(undefined, true, unauthorized));
    await ready();
    fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
    await waitFor(() => expect(unauthorized).toHaveBeenCalledTimes(2));
  });

  it('卸载中断在途生成，不继续后续页', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(configured())
      .mockImplementationOnce(
        (_url, options) =>
          new Promise((_resolve, reject) =>
            options.signal.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            ),
          ),
      );
    vi.stubGlobal('fetch', fetcher);
    const { unmount } = render(generator(() => [{ prompt: '1' }, { prompt: '2' }]));
    await ready();
    fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const signal = fetcher.mock.calls[1][1].signal as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('卸载也中断手动重新检查的请求', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(failed())
      .mockImplementationOnce(
        (_url, options) =>
          new Promise((_resolve, reject) =>
            options.signal.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            ),
          ),
      );
    vi.stubGlobal('fetch', fetcher);
    const { unmount } = render(generator());
    fireEvent.click(await screen.findByRole('button', { name: '重新检查' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const signal = fetcher.mock.calls[1][1].signal as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('非 PNG 响应不作为成功图片显示，也不会自动重试', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(configured())
      .mockResolvedValueOnce(
        new Response('{}', { headers: { 'content-type': 'application/json' } }),
      );
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    await ready();
    fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('未收到完整图片');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
