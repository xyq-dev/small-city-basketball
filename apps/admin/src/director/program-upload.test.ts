// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareProgram, uploadProgram } from './program-upload';

function source(video = true) {
  const track = () => ({ readyState: 'live', addEventListener: vi.fn(), stop: vi.fn() });
  const image = track(),
    audio = track();
  const stream = {
    getTracks: () => (video ? [image, audio] : [audio]),
    getVideoTracks: () => (video ? [image] : []),
    getAudioTracks: () => [audio],
  } as unknown as MediaStream;
  class Recorder {
    static isTypeSupported(mime: string) {
      return mime === 'video/webm;codecs=vp8,opus';
    }
    constructor(public stream: MediaStream) {}
    state = 'recording';
    start = vi.fn();
    stop = vi.fn();
  }
  vi.stubGlobal('MediaRecorder', Recorder);
  return { image, audio, stream };
}
const ack = (next: number) => ({ ok: true, json: async () => ({ data: { next } }) });
const emit = (recorder: MediaRecorder) =>
  recorder.ondataavailable?.({ data: new Blob(['part']) } as BlobEvent);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('director program upload', () => {
  it('rejects and disposes an incomplete program before starting a broadcast', () => {
    const { stream, audio } = source(false);
    expect(() => prepareProgram(stream)).toThrow('混音');
    expect(audio.stop).toHaveBeenCalledOnce();
  });
  it('serializes contiguous chunks, uses an opaque header only, releases owned tracks on stop', async () => {
    const { stream, image, audio } = source();
    const recorder = prepareProgram(stream);
    let release: () => void = () => {};
    const send = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = () => resolve(ack(1));
          }),
      )
      .mockResolvedValueOnce(ack(2));
    vi.stubGlobal('fetch', send);
    const fail = vi.fn();
    const close = uploadProgram(recorder, '/program', 'opaque', vi.fn(), fail);
    try {
      expect(recorder.start).toHaveBeenCalledWith(500);
      emit(recorder);
      emit(recorder);
      await Promise.resolve();
      expect(send).toHaveBeenCalledOnce();
      expect(send).toHaveBeenCalledWith(
        '/program/chunk/0',
        expect.objectContaining({
          method: 'POST',
          redirect: 'error',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/octet-stream', 'X-SCB-Program': 'opaque' },
        }),
      );
      release();
      await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
      expect(send.mock.calls[1][0]).toBe('/program/chunk/1');
      expect(fail).not.toHaveBeenCalled();
    } finally {
      close();
      close();
    }
    expect(recorder.stop).toHaveBeenCalledOnce();
    expect(image.stop).toHaveBeenCalledOnce();
    expect(audio.stop).toHaveBeenCalledOnce();
  });
  it('re-slices oversized frames and coalesces bursts without losing bytes', async () => {
    const { stream } = source(),
      recorder = prepareProgram(stream);
    const sizes: number[] = [],
      fail = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_path: string, init: { body: Blob }) => {
        sizes.push(init.body.size);
        return ack(sizes.length);
      }),
    );
    const close = uploadProgram(recorder, '/program', 'opaque', vi.fn(), fail);
    try {
      const limit = 2 * 1024 * 1024;
      recorder.ondataavailable?.({ data: new Blob([new Uint8Array(limit + 17)]) } as BlobEvent);
      for (let i = 0; i < 12; i++) emit(recorder);
      await vi.waitFor(() => expect(sizes).toEqual([limit, 17 + 12 * 4]));
      expect(fail).not.toHaveBeenCalled();
    } finally {
      close();
    }
  });
  it('fences an interrupted or out-of-order stream without uploading later chunks', async () => {
    const { stream, image } = source();
    const recorder = prepareProgram(stream);
    const send = vi.fn().mockResolvedValue(ack(99)),
      fail = vi.fn();
    vi.stubGlobal('fetch', send);
    const close = uploadProgram(recorder, '/program', 'opaque', vi.fn(), fail);
    try {
      emit(recorder);
      emit(recorder);
      await vi.waitFor(() => expect(fail).toHaveBeenCalledOnce());
      expect(send).toHaveBeenCalledOnce();
      expect(image.stop).toHaveBeenCalledOnce();
    } finally {
      close();
    }
  });
  it('stops a stalled recorder even without any network response', () => {
    vi.useFakeTimers();
    const { stream, audio } = source();
    const recorder = prepareProgram(stream),
      fail = vi.fn();
    const close = uploadProgram(recorder, '/program', 'opaque', vi.fn(), fail);
    try {
      vi.advanceTimersByTime(11_000);
      expect(fail).toHaveBeenCalledOnce();
      expect(audio.stop).toHaveBeenCalledOnce();
    } finally {
      close();
    }
  });
});
