// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readPages, useRead } from './data';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function restore(delays: number[]) {
  const signals: AbortSignal[] = [];
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    const i = signals.push(init.signal as AbortSignal);
    return new Promise((resolve) =>
      setTimeout(
        () =>
          resolve({
            ok: true,
            json: async () => ({
              data: {
                items: [{ id: 'id' + i, title: '合成球场', kind: 'COURT' }],
                nextCursor: 'cursor' + i,
              },
            }),
          }),
        delays[i - 1],
      ),
    );
  });
  const view = renderHook(() =>
    useRead('local', (s, renew) => readPages({ type: 'local' }, '', delays.length, s, renew)),
  );
  return { ...view, signals };
}
async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
it('五页分别耗时三秒时仍恢复全部条目', async () => {
  const { result, signals } = restore([3000, 3000, 3000, 3000, 3000]);
  await tick(15001);
  expect(result.current.data?.rows).toHaveLength(5);
  expect(signals.every((s) => !s.aborted)).toBe(true);
});
it('单页超时终止后续读取，忽略迟到响应', async () => {
  const { result, signals } = restore([3000, 13000, 500]);
  await tick(15001);
  expect(result.current.error).toContain('超时');
  expect(signals[1]?.aborted).toBe(true);
  await tick(2000);
  expect(signals).toHaveLength(2);
  expect(result.current.data).toBeUndefined();
});
it('离开列表取消未完成的后续页', async () => {
  const { unmount, signals } = restore([1000, 2000, 3000]);
  await tick(1500);
  unmount();
  await tick(4000);
  expect(signals).toHaveLength(2);
  expect(signals[1]?.aborted).toBe(true);
});
