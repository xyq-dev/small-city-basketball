import { describe, it, expect, vi, beforeEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, realpath, rm, readFile, writeFile, symlink, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { organizerAI } from './organizer-ai.js';
import { makeHighlights, selectHighlights } from './solo-video.js';

vi.mock('./organizer-ai.js', () => ({ organizerAI: vi.fn() }));
const ai = vi.mocked(organizerAI);
const hasTools = ['ffmpeg', 'ffprobe'].every(
  (tool) => spawnSync(tool, ['-version'], { stdio: 'ignore' }).status === 0,
);

beforeEach(() => {
  ai.mockReset().mockResolvedValue(null);
});

async function withVideo(test: (source: string, output: string, root: string) => Promise<void>) {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'scb-solo-'));
  try {
    await test(join(root, 'in.mov'), join(root, 'reel.mp4'), root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function video(path: string, seconds: number, withSound: boolean) {
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-filter_threads',
      '1',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=90x160:r=10',
      ...(withSound
        ? ['-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.1:seed=1:r=16000', '-c:a', 'aac']
        : []),
      '-t',
      String(seconds),
      '-metadata',
      'title=private_fixture',
      '-c:v',
      'libx264',
      '-threads',
      '1',
      '-g',
      '30',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      path,
    ],
    { timeout: 15000 },
  );
}

function readReel(path: string) {
  const text = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,width,height,duration:format_tags=title',
      '-of',
      'json',
      path,
    ],
    { encoding: 'utf8', timeout: 10000 },
  );
  expect(text).not.toContain('private_fixture');
  return JSON.parse(text).streams;
}

describe('SOLOLIVE01 anonymous moment selection', () => {
  it('chooses separate peaks across a two-hour game with cheering and silent action', async () => {
    const motion = Array(14400).fill(0),
      sound = Array(14400).fill(1);
    const points = [13, 1290, 3100, 4600, 5810, 7198];
    for (const [i, sec] of points.entries()) {
      (i % 2 ? motion : sound)[sec * 2] = 90;
    }
    const result = await selectHighlights(7200000, { motion, sound });
    expect(result.method).toBe('LOCAL');
    expect(result.clips).toHaveLength(6);
    for (const [i, clip] of result.clips.entries()) {
      expect(clip.startMs).toBeGreaterThanOrEqual(result.clips[i - 1]?.endMs ?? 0);
      expect(clip.startMs).toBeLessThanOrEqual(points[i]! * 1000);
      expect(clip.endMs).toBeGreaterThan(points[i]! * 1000);
      expect(clip.endMs).toBeLessThanOrEqual(7200000);
    }
    const payload = ai.mock.calls[0]![1] as { candidates: Record<string, number>[] };
    expect(payload.candidates.length).toBeLessThanOrEqual(18);
    for (const c of payload.candidates) {
      expect(Object.keys(c).sort()).toEqual(['id', 'loud', 'movement', 'part', 'rise']);
      expect(Object.values(c).every((n) => Number.isInteger(n) && n >= 0 && n <= 100)).toBe(true);
    }
  });
  it('limits AI to unique candidate IDs, orders by time and rejects incomplete or repeated choices', async () => {
    const motion = Array(180).fill(3),
      sound: number[] = [];
    ai.mockImplementationOnce(async (_instruction, raw) => {
      const { candidates } = raw as { candidates: { part: number; id: number }[] };
      const ids = [...new Map(candidates.map((c) => [c.part, c.id])).values()].reverse();
      return { ids };
    });
    const picked = await selectHighlights(90000, { motion, sound });
    expect(picked.method).toBe('AI');
    expect(picked.clips).toHaveLength(4);
    expect(picked.clips.every((c, i) => !i || picked.clips[i - 1]!.endMs <= c.startMs)).toBe(true);
    const base = await selectHighlights(90000, { motion, sound });
    for (const ids of [[0, 0, 0, 0], [0, 1, 2, 3], [1], [0, 2, 4, 999], ['0', 2, 4, 6], null]) {
      ai.mockResolvedValueOnce({ ids });
      expect(await selectHighlights(90000, { motion, sound })).toEqual(base);
    }
  });
  it('keeps a short clip intact without calling a model', async () => {
    expect(await selectHighlights(4100, { motion: [], sound: [] })).toEqual({
      clips: [{ startMs: 0, endMs: 4100 }],
      method: 'LOCAL',
    });
    expect(ai).not.toHaveBeenCalled();
  });
  it('rejects URL, symlink, empty, aborted and overwrite inputs before invoking any tool', async () => {
    await withVideo(async (input, output, root) => {
      await expect(makeHighlights('https://example.invalid/test.mp4', output)).rejects.toThrow(
        'SOLO_VIDEO_PATH',
      );
      await writeFile(input, '');
      await expect(makeHighlights(input, output)).rejects.toThrow('SOLO_VIDEO_INPUT');
      await symlink(input, join(root, 'link'));
      await expect(makeHighlights(join(root, 'link'), output)).rejects.toThrow('SOLO_VIDEO_PATH');
      await expect(makeHighlights(input, output, AbortSignal.abort())).rejects.toThrow();
      await writeFile(output, 'do not replace');
      await expect(makeHighlights(input, output)).rejects.toThrow('SOLO_VIDEO_OUTPUT_EXISTS');
      expect(await readFile(output, 'utf8')).toBe('do not replace');
      expect(ai).not.toHaveBeenCalled();
    });
  });
});

describe.skipIf(!hasTools)('SOLOLIVE01 offline FFmpeg integration', () => {
  it('renders a portrait recording into three H.264 + AAC segments without duplicating audio priming', async () => {
    await withVideo(async (input, output, root) => {
      video(input, 48, true);
      const reel = await makeHighlights(input, output);
      expect(reel.method).toBe('LOCAL');
      expect(reel.clips).toHaveLength(3);
      expect(Math.abs(reel.durationMs - 24000)).toBeLessThan(150);
      const streams = readReel(output);
      expect(streams).toHaveLength(2);
      expect(streams[0]).toMatchObject({ codec_name: 'h264', width: 90, height: 160 });
      expect(streams[1].codec_name).toBe('aac');
      expect(Math.abs(Number(streams[0].duration) - Number(streams[1].duration))).toBeLessThan(0.1);
      expect((await readdir(root)).sort()).toEqual(['in.mov', 'reel.mp4']);
    });
  }, 60000);
  it('samples the tail of a long silent recording and renders without inventing audio', async () => {
    await withVideo(async (input, output) => {
      video(input, 181, false);
      const reel = await makeHighlights(input, output);
      expect(reel.clips).toHaveLength(6);
      expect(reel.clips[5]!.startMs).toBeGreaterThanOrEqual(150000);
      expect(Math.abs(reel.durationMs - 48000)).toBeLessThan(150);
      expect(readReel(output)).toEqual([expect.objectContaining({ codec_name: 'h264' })]);
    });
  }, 60000);
  it('does not treat a disguised playlist, corrupt or sub-second recording as a usable game', async () => {
    await withVideo(async (input, output, root) => {
      await writeFile(input, "ffconcat version 1.0\nfile 'missing.mp4'\n");
      await expect(makeHighlights(input, output)).rejects.toThrow('SOLO_VIDEO_INVALID');
      await writeFile(input, Buffer.from('00000010667479706D70343200000000', 'hex'));
      await expect(makeHighlights(input, output)).rejects.toThrow();
      const tiny = join(root, 'tiny.mov');
      video(tiny, 0.5, false);
      await expect(makeHighlights(tiny, output)).rejects.toThrow('SOLO_VIDEO_UNSUPPORTED');
      expect((await readdir(root)).sort()).toEqual(['in.mov', 'tiny.mov']);
      expect(ai).not.toHaveBeenCalled();
    });
  }, 30000);
});
