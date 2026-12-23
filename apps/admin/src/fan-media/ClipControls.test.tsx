// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { Preview } from './AssetPreview';
import type { Asset } from './workbench';

const asset: Asset = {
  id: 'clip',
  filename: 'clip.mp4',
  source: 'DIRECT',
  uploadedAt: null,
  kind: 'video',
  status: 'pending_review',
  width: 1920,
  height: 1080,
  durationMs: 1000,
  caption: '合成投篮',
  contributorName: '',
  creditName: '',
  contentType: 'video/mp4',
  byteLength: 1000,
  eventId: null,
  assignedEventId: null,
  commercial: null,
  promo: null,
  canReview: false,
  reviewNote: '',
  commercialUse: { ok: false, reason: '' },
  promoUse: { ok: false, reason: '' },
};

function setup(
  changes: Partial<Asset> = {},
  initialRange?: { startMs: number; endMs: number | null },
) {
  const add = vi.fn();
  const noop = vi.fn();
  const { container } = render(
    <Preview
      item={{ ...asset, ...changes }}
      root="/test"
      info={{ fps: 50 }}
      star={false}
      index={0}
      total={1}
      move={noop}
      toggle={noop}
      pack={noop}
      download={noop}
      review={noop}
      busy={false}
      canAssign={false}
      canReview={false}
      canPack={false}
      onAddShot={add}
      canAddShot
      initialRange={initialRange}
    />,
  );
  const v = container.querySelector('video')!;
  if (v) {
    Object.defineProperty(v, 'duration', { value: 48 });
    vi.spyOn(v, 'pause').mockImplementation(() => {});
    fireEvent.loadedMetadata(v);
  }
  return { v, add, container };
}
const button = (name: string) => screen.getByRole('button', { name });
const slider = (name: string) => screen.getByRole('slider', { name });
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('cuts at millisecond boundaries on the decoded timeline, and resets to the original', () => {
  const { v, add } = setup();
  v.currentTime = 12.003;
  fireEvent.keyDown(document.body, { key: 'I' });
  fireEvent.keyDown(document.body, { key: 'o' });
  expect(screen.getByRole('alert')).toHaveTextContent('出点应晚于入点');
  v.currentTime = 19.123;
  fireEvent.click(screen.getByRole('button', { name: /出点 O/ }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(button('加入清单'));
  expect(add).toHaveBeenCalledWith(12003, 19123);
  fireEvent.click(button('重置入出点'));
  fireEvent.click(button('加入清单'));
  expect(add).toHaveBeenLastCalledWith(0, null);
});

it('restores the saved selection and clamps moving handles and single-frame steps', () => {
  const { v, add } = setup({}, { startMs: 12000, endMs: 19000 });
  expect(v.currentTime).toBe(12);
  fireEvent.click(button('后一帧'));
  expect(v.currentTime).toBeCloseTo(12.02);
  fireEvent.keyDown(slider('入点'), { key: 'ArrowLeft' });
  expect(v.currentTime).toBeCloseTo(11.98);
  fireEvent.change(slider('出点'), { target: { value: '9000' } });
  expect(slider('出点')).toHaveValue('11981');
  fireEvent.click(button('加入清单'));
  expect(add).toHaveBeenCalledWith(11980, 11981);
  fireEvent.change(screen.getByRole('combobox', { name: '播放速度' }), {
    target: { value: '1.5' },
  });
  expect(v.playbackRate).toBe(1.5);
});

it('ignores hotkeys while editing or while a dialog is open', () => {
  const { v, container } = setup();
  v.currentTime = 10;
  const field = document.createElement('input');
  container.appendChild(field);
  fireEvent.keyDown(field, { key: 'o' });
  fireEvent.keyDown(document.body, { key: 'i', ctrlKey: true });
  const dialog = document.createElement('dialog');
  dialog.open = true;
  container.appendChild(dialog);
  fireEvent.keyDown(document.body, { key: 'i' });
  expect(slider('入点')).toHaveValue('0');
  expect(slider('出点')).toHaveValue('48000');
});

it('fills the filmstrip lazily using one real frame per playback interval without another decoder', () => {
  const { v, container } = setup();
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  Object.defineProperties(v, {
    videoWidth: { value: 1920 },
    videoHeight: { value: 1080 },
    readyState: { value: 2 },
  });
  for (const seconds of [0, 1, 6, 11, 12, 48]) {
    v.currentTime = seconds;
    fireEvent.timeUpdate(v);
  }
  expect(drawImage.mock.calls.map((row) => row[5])).toEqual([0, 144, 288, 1008]);
  expect(container.querySelectorAll('video')).toHaveLength(1);
});

it('adds images whole, and does not allow rejected or withdrawn selections', () => {
  const { add } = setup({ kind: 'image', contentType: 'image/png' });
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  fireEvent.click(button('加入清单'));
  expect(add).toHaveBeenCalledWith(0, null);
  cleanup();
  setup({ status: 'rejected' });
  expect(button('加入清单')).toBeDisabled();
  cleanup();
  setup({ status: 'withdrawn' });
  expect(screen.queryByRole('button', { name: '加入清单' })).not.toBeInTheDocument();
});
