// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Studio } from './studio';
import { useOutputWindow } from './output-window';

const mediaTrack = () => Object.assign(new EventTarget(), { readyState: 'live', stop: vi.fn() });
function feed() {
  const video = mediaTrack(),
    audio = mediaTrack();
  const stream = {
    getTracks: () => [video, audio],
    getVideoTracks: () => [video],
    getAudioTracks: () => [audio],
  } as unknown as MediaStream;
  return { stream, video, audio };
}
function child() {
  const popup = Object.assign(new EventTarget(), {
    document: document.implementation.createHTMLDocument(),
    opener: window,
    closed: false,
    close: vi.fn(() => {
      popup.closed = true;
    }),
    focus: vi.fn(),
  });
  return popup;
}
function setup() {
  const studio = new Studio();
  studio.ready = [1];
  studio.program = 1;
  const pgm = feed();
  const capture = vi.spyOn(studio, 'capture').mockReturnValue(pgm.stream);
  const popup = child();
  const launch = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  const hook = renderHook(() => useOutputWindow(studio));
  const controls = hook.result;
  return { studio, pgm, capture, popup, launch, controls, unmount: hook.unmount };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('独立节目窗口', () => {
  it('只播放独立采集的节目，复用现有窗口，单独控制混音监听', async () => {
    const { controls, capture, pgm, launch, popup } = setup();
    await act(controls.current.open);
    expect(controls.current.active).toBe(true);
    expect(popup.opener).toBeNull();
    const doc = popup.document;
    expect(doc.title).toBe('节目输出 PGM');
    expect(doc.body.children).toHaveLength(1);
    expect(doc.body.textContent).toBe('');
    const video = doc.querySelector('video')!;
    expect(video.controls).toBe(false);
    expect(video.srcObject).toBe(pgm.stream);
    expect(video.style.objectFit).toBe('contain');
    expect(video.muted).toBe(true);
    await act(controls.current.toggleAudio);
    expect(video.muted).toBe(false);
    expect(controls.current.muted).toBe(false);
    await act(controls.current.open);
    expect(capture).toHaveBeenCalledOnce();
    expect(launch).toHaveBeenCalledWith('', '_blank', expect.stringContaining('popup'));
    expect(launch).toHaveBeenCalledOnce();
    expect(popup.focus).toHaveBeenCalledOnce();
    await act(controls.current.toggleAudio);
    expect(video.muted).toBe(true);
    expect(pgm.audio.stop).not.toHaveBeenCalled();
    act(controls.current.close);
    act(controls.current.close);
    expect(popup.close).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(pgm.video.stop).toHaveBeenCalledOnce();
    expect(pgm.audio.stop).toHaveBeenCalledOnce();
    expect(controls.current.active).toBe(false);
  });

  it('无源或弹窗被阻止时不申请音画轨道', () => {
    const { studio, launch, capture, controls } = setup();
    studio.ready = [];
    act(controls.current.open);
    expect(controls.current.error).toContain('节目源');
    expect(launch).not.toHaveBeenCalled();
    studio.ready = [1];
    launch.mockReturnValue(null);
    act(controls.current.open);
    expect(controls.current.error).toContain('弹窗');
    launch.mockImplementationOnce(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    act(controls.current.open);
    expect(controls.current.error).toContain('弹窗');
    expect(capture).not.toHaveBeenCalled();
  });

  it.each(['pagehide', 'closed', 'unmount', 'parent', 'ended', 'no source'])(
    '在 %s 后终止独立采集并清除监听',
    async (reason) => {
      const { studio, pgm, controls, popup, unmount } = setup();
      await act(controls.current.open);
      act(() => {
        if (reason === 'pagehide') popup.dispatchEvent(new Event('pagehide'));
        if (reason === 'closed') popup.closed = true;
        if (reason === 'unmount') unmount();
        if (reason === 'parent') window.dispatchEvent(new Event('pagehide'));
        if (reason === 'ended') pgm.audio.dispatchEvent(new Event('ended'));
        if (reason === 'no source') studio.program = 0;
        vi.advanceTimersByTime(500);
      });
      if (reason !== 'unmount') expect(controls.current.active).toBe(false);
      if (reason === 'ended' || reason === 'no source')
        expect(controls.current.error).toContain('中断');
      expect(popup.closed).toBe(true);
      expect(pgm.audio.stop).toHaveBeenCalledOnce();
      expect(pgm.video.stop).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('过期窗口的失败回调不能关闭重开的独立输出', async () => {
    const { controls, pgm, capture, popup, launch } = setup();
    let reject!: (reason: Error) => void;
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(
      () =>
        new Promise<void>((_, fail) => {
          reject = fail;
        }),
    );
    act(controls.current.open);
    expect(controls.current.active).toBe(false);
    act(() => vi.advanceTimersByTime(10000));
    expect(controls.current.error).toContain('超时');
    const next = feed(),
      other = child();
    launch.mockReturnValue(other as unknown as Window);
    capture.mockReturnValue(next.stream);
    await act(controls.current.open);
    await act(async () => {
      reject(new Error('stale'));
      pgm.video.dispatchEvent(new Event('ended'));
      popup.dispatchEvent(new Event('pagehide'));
    });
    expect(controls.current.active).toBe(true);
    expect(controls.current.error).toBe('');
    expect(other.closed).toBe(false);
    expect(next.video.stop).not.toHaveBeenCalled();
  });

  it('检查媒体轨道与播放权限，失败时释放输出', async () => {
    const { pgm, popup, controls } = setup();
    pgm.video.readyState = 'ended';
    act(controls.current.open);
    expect(controls.current.error).toContain('无法输出');
    expect(popup.closed).toBe(true);
    expect(pgm.audio.stop).toHaveBeenCalledOnce();
    const retry = setup();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('denied'));
    await act(retry.controls.current.open);
    expect(retry.controls.current.error).toContain('播放');
    expect(retry.pgm.video.stop).toHaveBeenCalledOnce();
    expect(retry.popup.closed).toBe(true);
  });

  it('浏览器阻止音频时退回静音，并保留独立画面', async () => {
    const { controls, popup } = setup();
    await act(controls.current.open);
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('denied'));
    await act(controls.current.toggleAudio);
    expect(controls.current.muted).toBe(true);
    expect(controls.current.active).toBe(true);
    expect(controls.current.error).toContain('出声');
    expect(popup.closed).toBe(false);
    await act(async () => popup.document.body.click());
    expect(controls.current.muted).toBe(false);
    expect(controls.current.error).toBe('');
    await act(controls.current.toggleAudio);
    await act(async () => popup.document.body.click());
    expect(controls.current.muted).toBe(true);
  });
});
