// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PosterStudioContext } from '../context';
import { PosterImageGenerator, type PosterImageRequest } from './poster-image-generator';

const endpoint = '/v1/platform/poster-studio/images';
const configured = () => new Response(JSON.stringify({ configured: true, size: '1152x2048' }));
const png = () =>
  new Response(new Blob(['test-png'], { type: 'image/png' }), {
    headers: { 'content-type': 'image/png' },
  });
const failed = (status = 502, code = 'GENERATION_FAILED') =>
  new Response(JSON.stringify({ error: { code, message: '上游生成失败' } }), { status });
function generator(
  prepareRequests = () => [{ prompt: '第一场' }],
  canGenerateImages = true,
  onUnauthorized = vi.fn(),
  scopeKey = 'platform-user',
  disabledReason = '',
) {
  return (
    <PosterStudioContext.Provider
      value={{ scopeKey, canGenerateImages, portalContainer: null, onUnauthorized }}
    >
      <PosterImageGenerator
        prepareRequests={prepareRequests}
        count={2}
        disabledReason={disabledReason}
      />
    </PosterStudioContext.Provider>
  );
}
async function ready() {
  await waitFor(() => expect(screen.getByRole('button', { name: /一键生成海报/ })).toBeEnabled());
}
function confirmation() {
  return screen.getByRole('region', { name: '确认 AI 成图' });
}
async function start() {
  fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
  fireEvent.click(within(confirmation()).getByRole('button', { name: /开始生成 \d+ 张/ }));
}
beforeEach(() => {
  let image = 0;
  URL.createObjectURL = vi.fn(() => `blob:test-${++image}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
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
    expect(screen.queryByRole('region', { name: '确认 AI 成图' })).not.toBeInTheDocument();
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

  it.each([
    () => failed(),
    () => new Response(JSON.stringify({ configured: 'true' })),
    () => new Response(JSON.stringify({ configured: true, size: '4k' })),
  ])('检查失败或无效配置不伪装成未配置或就绪', async (response) => {
    const fetcher = vi.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce(configured());
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    await screen.findByText('检查失败');
    expect(screen.getByText(/当前配置状态未知/)).toBeVisible();
    expect(screen.queryByText(/图片服务尚未配置/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /一键生成海报/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '重新检查' }));
    await ready();
  });

  it('配置检查等待超时可手动重查，不停留在永久检查中', async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn()
      .mockImplementationOnce(
        (_url, options) =>
          new Promise((_resolve, reject) =>
            options.signal.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            ),
          ),
      );
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    expect(screen.getByText('检查服务中')).toBeVisible();
    await act(async () => vi.advanceTimersByTime(8000));
    expect(screen.getByText('检查失败')).toBeVisible();
    expect(screen.getByRole('button', { name: '重新检查' })).toBeEnabled();
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('403服务检查明确显示无权限，不错误显示待配置', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(failed(403));
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    await screen.findByText('限平台管理员');
    expect(screen.getByRole('button', { name: /一键生成海报/ })).toBeDisabled();
    expect(screen.queryByText('未配置')).not.toBeInTheDocument();
  });

  it('生成前确认实际张数和画质，确认前零POST；确认使用已核对快照', async () => {
    const requests = [{ prompt: '确认时球队与日期' }];
    const prepare = vi.fn(() => requests);
    const fetcher = vi.fn().mockResolvedValueOnce(configured()).mockResolvedValueOnce(png());
    vi.stubGlobal('fetch', fetcher);
    render(generator(prepare));
    await ready();
    fireEvent.change(screen.getByRole('combobox', { name: '海报生成画质' }), {
      target: { value: 'high' },
    });
    fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(confirmation()).toHaveTextContent('1 张 · 精细画质');
    expect(confirmation()).toHaveTextContent('可能产生 API 费用');
    expect(confirmation()).toHaveTextContent('1152 × 2048 PNG');
    requests[0].prompt = '确认打开后修改的内容';
    fireEvent.click(within(confirmation()).getByRole('button', { name: '开始生成 1 张' }));
    await screen.findByText('全部海报已生成，请核对中文、日期和比分后下载发布。');
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({
      prompt: '确认时球队与日期',
      quality: 'high',
    });
    expect(screen.queryByText('4K')).not.toBeInTheDocument();
  });

  it('取消确认不请求、不丢结果，焦点回到触发按钮', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(configured());
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    await ready();
    const trigger = screen.getByRole('button', { name: /一键生成海报/ });
    fireEvent.click(trigger);
    fireEvent.click(within(confirmation()).getByRole('button', { name: '取消生成' }));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: '确认 AI 成图' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('多张按快照依次生成，失败无自动重试，手动确认恢复只请求余下图片', async () => {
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
    await start();
    await screen.findByRole('alert');
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(screen.getAllByRole('link', { name: /下载 PNG 原图/ })).toHaveLength(1);
    requests[1].prompt = '后来修改的信息';
    fireEvent.change(screen.getByRole('combobox', { name: '海报生成画质' }), {
      target: { value: 'high' },
    });
    fireEvent.click(screen.getByRole('button', { name: '继续生成剩余 1 张' }));
    expect(confirmation()).toHaveTextContent('1 张 · 标准画质');
    expect(confirmation()).toHaveTextContent('原批次内容与画质');
    expect(fetcher).toHaveBeenCalledTimes(3);
    fireEvent.click(within(confirmation()).getByRole('button', { name: '继续生成 1 张' }));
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

  it('按最新内容重新生成前保留旧图，取消无副作用，确认后使用新快照和画质', async () => {
    const prepare = vi
      .fn()
      .mockReturnValueOnce([{ prompt: '旧球队' }])
      .mockReturnValue([{ prompt: '新球队' }]);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(configured())
      .mockResolvedValueOnce(png())
      .mockResolvedValueOnce(png());
    vi.stubGlobal('fetch', fetcher);
    render(generator(prepare));
    await ready();
    await start();
    await screen.findByText('全部海报已生成，请核对中文、日期和比分后下载发布。');
    fireEvent.change(screen.getByRole('combobox', { name: '海报生成画质' }), {
      target: { value: 'high' },
    });
    fireEvent.click(screen.getByRole('button', { name: '按最新信息重新生成' }));
    expect(confirmation()).toHaveTextContent('重新请求全部图片');
    expect(screen.getAllByRole('link', { name: /下载 PNG 原图/ })).toHaveLength(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    fireEvent.click(within(confirmation()).getByRole('button', { name: '取消生成' }));
    expect(fetcher).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '按最新信息重新生成' }));
    fireEvent.click(within(confirmation()).getByRole('button', { name: '重新生成 1 张' }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(JSON.parse(fetcher.mock.calls[2][1].body)).toEqual({
      prompt: '新球队',
      quality: 'high',
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-1');
  });

  it('检查和生成收到401时通知后台清空会话', async () => {
    const unauthorized = vi.fn();
    const fetcher = vi.fn().mockResolvedValueOnce(failed(401));
    vi.stubGlobal('fetch', fetcher);
    const first = render(generator(undefined, true, unauthorized));
    await waitFor(() => expect(unauthorized).toHaveBeenCalledTimes(1));
    first.unmount();
    fetcher.mockResolvedValueOnce(configured()).mockResolvedValueOnce(failed(401));
    render(generator(undefined, true, unauthorized));
    await ready();
    await start();
    await waitFor(() => expect(unauthorized).toHaveBeenCalledTimes(2));
    expect(screen.getByText('限平台管理员')).toBeVisible();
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
    await start();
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

  it('网络未知结果明确提示可能已计费，不自动重试或声称可查任务', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(configured())
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    await ready();
    await start();
    expect(await screen.findByRole('alert')).toHaveTextContent('本次结果未能确认');
    expect(screen.getByRole('alert')).toHaveTextContent('再次请求可能重复计费');
    expect(screen.getByRole('button', { name: /继续生成剩余/ })).toBeEnabled();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: /查询任务|自动恢复/ })).not.toBeInTheDocument();
  });

  it('生成超时停止当前等待并明确结果未知，不自动重试', async () => {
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
    render(generator());
    await ready();
    vi.useFakeTimers();
    await start();
    await act(async () => vi.advanceTimersByTime(255_000));
    expect(screen.getByRole('alert')).toHaveTextContent('本次结果未能确认');
    expect(fetcher.mock.calls[1][1].signal.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('非PNG响应不作为成功图片显示，也不会自动重试', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(configured())
      .mockResolvedValueOnce(
        new Response('{}', { headers: { 'content-type': 'application/json' } }),
      );
    vi.stubGlobal('fetch', fetcher);
    render(generator());
    await ready();
    await start();
    expect(await screen.findByRole('alert')).toHaveTextContent('未收到完整图片');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it.each(['', 'x'.repeat(32_001)])('不合格提示词不会打开计费确认或发送POST', async (prompt) => {
    const fetcher = vi.fn().mockResolvedValueOnce(configured());
    vi.stubGlobal('fetch', fetcher);
    render(generator(() => [{ prompt }]));
    await ready();
    fireEvent.click(screen.getByRole('button', { name: /一键生成海报/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('提示词为空或超过');
    expect(screen.queryByRole('region', { name: '确认 AI 成图' })).not.toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('账号/机构切换清空旧结果，忽略不能中止的旧响应', async () => {
    let finish: (response: Response) => void = () => {};
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(configured())
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce(configured());
    vi.stubGlobal('fetch', fetcher);
    const view = render(generator());
    await ready();
    await start();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const signal = fetcher.mock.calls[1][1].signal as AbortSignal;
    view.rerender(generator(undefined, true, vi.fn(), 'other-account-org'));
    expect(signal.aborted).toBe(true);
    await ready();
    await act(async () => finish(png()));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /下载 PNG 原图/ })).not.toBeInTheDocument();
  });

  it('撤销平台能力时中断生成并禁止后续页', async () => {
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
    const view = render(generator(() => [{ prompt: '1' }, { prompt: '2' }]));
    await ready();
    await start();
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const signal = fetcher.mock.calls[1][1].signal as AbortSignal;
    view.rerender(generator(undefined, false));
    expect(signal.aborted).toBe(true);
    expect(screen.getByText('限平台管理员')).toBeVisible();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
