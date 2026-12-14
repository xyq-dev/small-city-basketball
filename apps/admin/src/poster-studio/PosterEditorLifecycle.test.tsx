// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PosterStudioPage } from './PosterStudioPage';

// Exercise the editor's ownership of the result component independently from image transport.
// Actual AI responses, snapshots and partial-batch behavior have their own component tests.
vi.mock('./components/poster-image-generator', async () => {
  const { useState } = await import('react');
  return {
    PosterImageGenerator: () => {
      const [downloaded, setDownloaded] = useState(false);
      return (
        <button type="button" onClick={() => setDownloaded(true)}>
          {downloaded ? '测试图片仍可下载' : '保留测试图片'}
        </button>
      );
    },
  };
});

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('区段和手机核对往返保留同一个成图组件及其当前结果', async () => {
  const user = userEvent.setup();
  const { container } = render(
    <MemoryRouter>
      <PosterStudioPage scopeKey="lifecycle-account-org" canGenerateImages={false} />
    </MemoryRouter>,
  );
  const sections = screen.getByRole('navigation', { name: '编辑区段' });
  await user.click(within(sections).getByRole('button', { name: '输出' }));
  await user.click(screen.getByRole('button', { name: '保留测试图片' }));
  const result = screen.getByRole('button', { name: '测试图片仍可下载' });
  await user.click(within(sections).getByRole('button', { name: '内容' }));
  expect(result.isConnected).toBe(true);
  await user.click(within(sections).getByRole('button', { name: '样式与素材' }));
  expect(result.isConnected).toBe(true);
  await user.click(within(sections).getByRole('button', { name: '输出' }));
  expect(screen.getByRole('button', { name: '测试图片仍可下载' })).toBe(result);
  await user.click(screen.getByRole('button', { name: '核对预览' }));
  await user.click(screen.getByRole('button', { name: '返回编辑' }));
  expect(screen.getByRole('button', { name: '测试图片仍可下载' })).toBe(result);
  expect(container.querySelectorAll('.scbp-poster-preview')).toHaveLength(1);
});
