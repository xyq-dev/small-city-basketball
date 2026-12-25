// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { Preview, Thumbnail } from './AssetPreview';
import { PreviewSources } from './preview-source';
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
  options: Partial<ComponentProps<typeof Preview>> = {},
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
      {...options}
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
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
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

it('restores the selected shot draft without writing on mount, separates update and append', () => {
  const onDraftChange = vi.fn(),
    onUpdateShot = vi.fn();
  const range = { startMs: 39123, endMs: 47242 };
  const draft = { ...range, positionMs: 41100 };
  const { v, add } = setup({}, range, { editingIndex: 2, draft, onDraftChange, onUpdateShot });
  expect(v.currentTime).toBe(41.1);
  expect(slider('入点')).toHaveValue('39123');
  expect(onDraftChange).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: 'i' });
  expect(onDraftChange).toHaveBeenCalledWith({ ...draft, startMs: 41100 });
  fireEvent.click(button('更新镜头 03'));
  expect(onUpdateShot).toHaveBeenCalledWith(41100, 47242);
  expect(add).not.toHaveBeenCalled();
  fireEvent.click(button('另存新镜头'));
  expect(add).toHaveBeenCalledWith(41100, 47242);
  expect(onUpdateShot).toHaveBeenCalledTimes(1);
  cleanup();
  expect(onDraftChange).toHaveBeenCalledTimes(1);
  expect(v.hasAttribute('src')).toBe(false);
});

it('ignores an out-of-bounds draft, shortcuts while composing, and full-screen keystrokes', () => {
  const { v } = setup(
    {},
    { startMs: 2000, endMs: 8000 },
    { draft: { startMs: 3000, endMs: 50000, positionMs: 40400 }, info: {} },
  );
  expect(v.currentTime).toBe(2);
  expect(screen.getByText('约 40 ms/步')).toBeVisible();
  v.currentTime = 6;
  fireEvent.keyDown(document.body, { key: 'i', isComposing: true });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: v });
  try {
    fireEvent.keyDown(document.body, { key: 'o' });
    fireEvent.keyDown(document.body, { key: '.' });
  } finally {
    Reflect.deleteProperty(document, 'fullscreenElement');
  }
  expect(slider('入点')).toHaveValue('2000');
  expect(slider('出点')).toHaveValue('8000');
  expect(v.currentTime).toBe(6);
  fireEvent.keyDown(document.body, { key: ',' });
  expect(v.currentTime).toBeCloseTo(5.96);
});

it('does not write the manual draft during autoplay, stops at the saved out point exactly once', () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  const onSequenceEnd = vi.fn(),
    onSequenceStop = vi.fn(),
    onDraftChange = vi.fn();
  const { v } = setup(
    {},
    { startMs: 2297, endMs: 8000 },
    {
      playingSequence: true,
      draft: { startMs: 4000, endMs: 10000, positionMs: 7200 },
      onDraftChange,
      onSequenceEnd,
      onSequenceStop,
    },
  );
  expect(v.currentTime).toBe(2.297);
  expect(play).toHaveBeenCalledTimes(1);
  expect(slider('入点')).toBeDisabled();
  expect(button('加入清单')).toBeDisabled();
  fireEvent.keyDown(document.body, { key: 'i' });
  Object.defineProperty(v, 'paused', { value: false });
  v.currentTime = 7.98;
  fireEvent.timeUpdate(v);
  expect(onSequenceEnd).not.toHaveBeenCalled();
  v.currentTime = 8.04;
  fireEvent.timeUpdate(v);
  fireEvent.ended(v);
  expect(v.pause).toHaveBeenCalled();
  expect(v.currentTime).toBe(8);
  expect(onSequenceEnd).toHaveBeenCalledTimes(1);
  expect(onSequenceStop).not.toHaveBeenCalled();
  expect(onDraftChange).not.toHaveBeenCalled();
});

it('aborts on an invalid clip, failed play or preview error and ignores stale promises', async () => {
  const play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValue(new Error('unsupported'));
  const onSequenceEnd = vi.fn(),
    onSequenceStop = vi.fn();
  const options = { playingSequence: true, onSequenceEnd, onSequenceStop };
  setup({}, { startMs: 100, endMs: 55000 }, options);
  expect(onSequenceStop).toHaveBeenCalledTimes(1);
  expect(play).not.toHaveBeenCalled();
  cleanup();
  setup({}, undefined, options);
  await act(async () => {});
  expect(onSequenceStop).toHaveBeenCalledTimes(2);
  cleanup();
  const { v } = setup({}, undefined, options);
  fireEvent.error(v);
  expect(onSequenceStop).toHaveBeenCalledTimes(3);
  cleanup();
  const { v: stale } = setup({}, undefined, options);
  cleanup();
  await act(async () => {});
  fireEvent.timeUpdate(stale);
  expect(onSequenceStop).toHaveBeenCalledTimes(3);
  expect(onSequenceEnd).not.toHaveBeenCalled();
});

it('starts the photo interval only when the image has loaded and refuses blocked content', () => {
  const onSequencePhotoReady = vi.fn(),
    onSequenceStop = vi.fn();
  const { container } = setup({ kind: 'image' }, undefined, {
    playingSequence: true,
    onSequencePhotoReady,
    onSequenceStop,
  });
  expect(onSequencePhotoReady).not.toHaveBeenCalled();
  fireEvent.load(container.querySelector('img')!);
  expect(onSequencePhotoReady).toHaveBeenCalledTimes(1);
  cleanup();
  for (const changes of [
    { peopleClearance: 'blocked' },
    { cosStored: false },
    { bytesReceived: 0 },
  ]) {
    const blocked = setup(changes, undefined, { playingSequence: true, onSequenceStop });
    expect(blocked.container.querySelector('[src]')).toBeNull();
    cleanup();
  }
  expect(onSequenceStop).toHaveBeenCalledTimes(3);
});

it('takes bounded, disposable preview frames at shot in-points and shows segment durations', () => {
  const create = vi.spyOn(document, 'createElement');
  const draws = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: draws,
  } as unknown as CanvasRenderingContext2D);
  const decoders = () =>
    create.mock.results
      .map((entry) => entry.value)
      .filter((node) => node instanceof HTMLVideoElement) as HTMLVideoElement[];
  render(
    <>
      <Thumbnail
        root="/test"
        item={asset}
        shot={{ assetId: asset.id, startMs: 39123, endMs: 47242, note: '' }}
      />
      <Thumbnail
        root="/test"
        item={asset}
        shot={{ assetId: asset.id, startMs: 2297, endMs: 8000, note: '' }}
      />
      <Thumbnail root="/test" item={asset} bare />
    </>,
  );
  expect(screen.getByText('8.12s')).toBeVisible();
  expect(screen.getByText('5.70s')).toBeVisible();
  expect(decoders()).toHaveLength(2);
  const [first, second] = decoders();
  expect(first.getAttribute('src')).toBe('/test/items/clip/preview#t=39.123');
  expect(second.getAttribute('src')).toBe('/test/items/clip/preview#t=2.297');
  Object.defineProperties(first, {
    duration: { value: 48 },
    readyState: { value: 2 },
    videoHeight: { value: 1920 },
    videoWidth: { value: 1080 },
  });
  fireEvent.loadedMetadata(first);
  expect(first.currentTime).toBe(39.123);
  fireEvent.seeked(first);
  expect(draws).toHaveBeenCalledTimes(1);
  expect(first.hasAttribute('src')).toBe(false);
  expect(decoders()).toHaveLength(3);
  expect(decoders()[2].getAttribute('src')).toBe('/test/items/clip/preview#t=0');
  cleanup();
  expect(decoders().every((el) => !el.hasAttribute('src'))).toBe(true);
});

it('zooms the visible scale without changing stored millisecond coordinates', () => {
  const { v, container, add } = setup({}, undefined, {
    marks: [
      { order: 1, startMs: 1000, endMs: 6000 },
      { order: 2, startMs: 30000, endMs: null },
    ],
  });
  const rail = container.querySelector('.fp-cut-frames') as HTMLElement;
  const scale = container.querySelector('.fp-cut-rail') as HTMLElement;
  expect(container.querySelectorAll('.fp-time-used')).toHaveLength(2);
  fireEvent.click(button('放大时间轴'));
  fireEvent.click(button('放大时间轴'));
  expect(scale.style.width).toBe('400%');
  vi.spyOn(rail, 'getBoundingClientRect').mockReturnValue({ width: 2400, left: -1200 } as DOMRect);
  fireEvent.click(rail, { clientX: 300 });
  expect(v.currentTime).toBe(30);
  fireEvent.keyDown(document.body, { key: 'i' });
  fireEvent.click(button('时间轴适应窗口'));
  expect(scale.style.width).toBe('100%');
  fireEvent.click(button('加入清单'));
  expect(add).toHaveBeenCalledWith(30000, 48000);
});

it('retries an unpainted thumbnail but keeps an opaque black video frame', () => {
  vi.useFakeTimers();
  try {
    const create = vi.spyOn(document, 'createElement');
    const read = vi
      .fn()
      .mockReturnValueOnce({ data: [0, 0, 0, 0] })
      .mockReturnValue({ data: [0, 0, 0, 255] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
      getImageData: read,
    } as unknown as CanvasRenderingContext2D);
    const { container } = render(<Thumbnail item={asset} root="/test" />);
    function decode() {
      const video = create.mock.results
        .map((r) => r.value)
        .filter((el) => el instanceof HTMLVideoElement)
        .at(-1) as HTMLVideoElement;
      Object.defineProperties(video, {
        duration: { value: 2 },
        readyState: { value: 2 },
        videoWidth: { value: 320 },
        videoHeight: { value: 200 },
      });
      fireEvent.loadedMetadata(video);
      fireEvent.canPlay(video);
    }
    decode();
    expect(container.querySelector('canvas')).toHaveAttribute('hidden');
    act(() => vi.advanceTimersByTime(900));
    decode();
    expect(read).toHaveBeenCalledTimes(2);
    expect(container.querySelector('canvas')).not.toHaveAttribute('hidden');
  } finally {
    vi.useRealTimers();
  }
});

it('retries a transient thumbnail failure at the same late in-point and disposes both decoders', () => {
  vi.useFakeTimers();
  try {
    const create = vi.spyOn(document, 'createElement');
    const draws = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: draws,
    } as unknown as CanvasRenderingContext2D);
    const videos = () =>
      create.mock.results
        .map((r) => r.value)
        .filter((el) => el instanceof HTMLVideoElement) as HTMLVideoElement[];
    render(
      <Thumbnail
        item={asset}
        root="/test"
        shot={{ assetId: asset.id, startMs: 39123, endMs: 47242, note: '' }}
      />,
    );
    fireEvent.error(videos()[0]);
    act(() => vi.advanceTimersByTime(900));
    expect(videos()).toHaveLength(2);
    const second = videos()[1];
    Object.defineProperties(second, {
      duration: { value: 48.4 },
      readyState: { value: 2 },
      videoWidth: { value: 720 },
      videoHeight: { value: 1280 },
    });
    fireEvent.loadedMetadata(second);
    expect(second.currentTime).toBe(39.123);
    fireEvent.canPlay(second);
    expect(draws).toHaveBeenCalledTimes(1);
    expect(videos().every((v) => !v.hasAttribute('src'))).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

function mountCold() {
  let draft: ComponentProps<typeof Preview>['draft'];
  const noop = vi.fn();
  const item = { ...asset, contentType: 'video/quicktime', byteLength: 50000000 };
  const view = (
    source:
      | { status: 'pending' | 'denied' }
      | { status: 'ready'; blob: Blob; proxy: boolean; url: string },
  ) => (
    <PreviewSources.Provider value={new Map([[item, source]])}>
      <Preview
        item={item}
        draft={draft}
        onDraftChange={(d) => {
          draft = d;
        }}
        root="/test"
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
        onAddShot={noop}
        canAddShot
      />
    </PreviewSources.Provider>
  );
  const { container, rerender } = render(view({ status: 'pending' }));
  const video = () => container.querySelector('video')!;
  return {
    video,
    ready: () =>
      rerender(view({ status: 'ready', blob: new Blob([]), proxy: true, url: 'blob:light' })),
    refresh: () => rerender(view({ status: 'pending' })),
    renewed: () =>
      rerender(view({ status: 'ready', blob: new Blob([]), proxy: true, url: 'blob:renewed' })),
    deny: () => rerender(view({ status: 'denied' })),
  };
}

it('recovers when an unsupported original fails before its proxy is ready', () => {
  const { video, ready, deny } = mountCold();
  expect(video().getAttribute('src')).toBe('/test/items/clip/preview');
  fireEvent.error(video());
  expect(video().hasAttribute('src')).toBe(false);
  ready();
  expect(video().getAttribute('src')).toBe('blob:light');
  deny();
  expect(video()).toBeNull();
});

it('protects the current zoom and switches only on decode error after a late proxy arrives', () => {
  const { video, ready } = mountCold();
  Object.defineProperty(video(), 'duration', { value: 48 });
  fireEvent.loadedMetadata(video());
  fireEvent.pointerDown(button('放大时间轴'));
  fireEvent.click(button('放大时间轴'));
  ready();
  expect(button('时间轴适应窗口')).toHaveTextContent('2×');
  expect(video().getAttribute('src')).toBe('/test/items/clip/preview');
  fireEvent.error(video());
  expect(video().getAttribute('src')).toBe('blob:light');
  fireEvent.error(video());
  expect(button('重新加载')).toBeVisible();
});

it('keeps authorized covers across warmup eviction and clears them on refresh or denial', () => {
  const create = vi.spyOn(document, 'createElement');
  const draws = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: draws,
  } as unknown as CanvasRenderingContext2D);
  const videos = () =>
    create.mock.results
      .map((r) => r.value)
      .filter((el) => el instanceof HTMLVideoElement) as HTMLVideoElement[];
  const covers = (item: Asset, source: 'ready' | 'pending' | 'denied' | 'evicted', at = 39123) => {
    const value =
      source === 'ready'
        ? ({ status: source, url: 'blob:prepared', blob: new Blob(), proxy: true } as const)
        : ({ status: source } as const);
    return (
      <PreviewSources.Provider
        value={value.status === 'evicted' ? new Map() : new Map([[item, value]])}
      >
        <Thumbnail
          root="/test"
          item={item}
          shot={{ assetId: item.id, startMs: at, endMs: 47242, note: '' }}
        />
      </PreviewSources.Provider>
    );
  };
  const { container, rerender } = render(covers(asset, 'ready'));
  const decoder = videos()[0];
  Object.defineProperties(decoder, {
    duration: { value: 48.4 },
    readyState: { value: 2 },
    videoWidth: { value: 720 },
    videoHeight: { value: 1280 },
  });
  fireEvent.loadedMetadata(decoder);
  fireEvent.seeked(decoder);
  const canvas = container.querySelector('canvas');
  expect(canvas).toBeVisible();
  for (const status of ['evicted', 'pending', 'ready'] as const) {
    rerender(covers(asset, status));
    expect(container.querySelector('canvas')).toBe(canvas);
    expect(canvas).toBeVisible();
    expect(videos()).toHaveLength(1);
  }
  const refreshed = { ...asset };
  rerender(covers(refreshed, 'pending'));
  expect(container.querySelector('canvas')).not.toBeVisible();
  rerender(covers(refreshed, 'ready'));
  expect(videos()).toHaveLength(2);
  rerender(covers(refreshed, 'ready', 12000));
  expect(videos()[2].getAttribute('src')).toBe('blob:prepared#t=12');
  rerender(covers(refreshed, 'denied'));
  expect(container.querySelector('canvas')).toBeNull();
  expect(videos().every((el) => !el.hasAttribute('src'))).toBe(true);
});

it('restores the playhead and marks when a refreshed source has the same duration', () => {
  const { video, ready, refresh, renewed } = mountCold();
  ready();
  const metadata = () => {
    Object.defineProperty(video(), 'duration', { value: 48, configurable: true });
    video().currentTime = 0;
    fireEvent.loadedMetadata(video());
  };
  metadata();
  video().currentTime = 37.5;
  fireEvent.keyDown(document.body, { key: 'i' });
  expect(slider('入点')).toHaveValue('37500');
  refresh();
  expect(slider('入点')).toBeDisabled();
  renewed();
  expect(button('加入清单')).toBeDisabled();
  metadata();
  expect(video().currentTime).toBe(37.5);
  expect(slider('入点')).toHaveValue('37500');
  expect(slider('入点')).toBeEnabled();
});
