// @vitest-environment jsdom
import { expect, it } from 'vitest';
import type { OverlayPreviewData } from '@small-city-basketball/contracts';
import { gameClock, Playout } from './playout';
import { Studio, successor } from './studio';

const now = new Date(0).toISOString();
const publication = {
  publicationId: 'one',
  title: '季后赛',
  brand: '甲',
  mediaSha256: null,
  endsAt: new Date(9000).toISOString(),
};
function sample(remainingMs = 8000, running = true) {
  const p = new Playout();
  p.refresh({ serverTime: now, items: [publication] }, 0);
  p.score = {
    at: 0,
    value: {
      serverTime: now,
      clock: { period: 2, remainingMs, running, anchorServerTime: now, clockVersion: 1 },
    } as OverlayPreviewData,
  };
  return p;
}

it('only auto-selects an available 01, swaps PVW on CUT and returns to a healthy master on loss', () => {
  expect(successor(0, [2, 3])).toBe(0);
  expect(successor(0, [1, 2, 3, 4])).toBe(1);
  expect(successor(4, [1, 2, 3, 4])).toBe(4);
  expect(successor(2, [1, 3])).toBe(1);
  expect(successor(2, [4])).toBe(0);
  const s = new Studio();
  s.ready = [1, 2];
  s.program = 1;
  s.select(4);
  s.cut();
  expect(s.program).toBe(1);
  s.select(2);
  expect(s.program).toBe(1);
  s.cut(true);
  expect([s.program, s.preview]).toEqual([2, 1]);
  s.home();
  expect([s.program, s.preview]).toEqual([1, 2]);
});

it('follows the scorekeeper clock, stops on stale data and refuses full frames over action', async () => {
  const p = sample();
  expect(gameClock(p.score, 1000)?.ms).toBe(7000);
  await expect(p.show('one', '节间全屏', 10, 0)).rejects.toThrow();
  await p.show('one', '角标', 10, 0);
  p.tick(5000, true);
  expect(p.slot).toBeNull();
  expect(p.log).toEqual([]);
  const q = sample(0, false);
  await q.show('one', '节间全屏', 5, 0);
  q.score = sample().score;
  q.tick(200, true);
  expect(q.slot).toBeNull();
});

it('one threshold crossing starts one rotation and counts no rehearsal or interrupted air time', async () => {
  const p = sample();
  p.plan = { id: 'one', period: 2, seconds: 1, placement: '底部横幅', threshold: 7000 };
  p.tick(800, true);
  p.tick(1030, true);
  expect(p.slot?.placement).toBe('底部横幅');
  p.painted(1040);
  p.painted(1050);
  p.tick(2100, true);
  expect(p.plan).toBeNull();
  expect(p.log.map((l) => l.confirmed)).toEqual([true]);
  await p.show('one', '角标', 1, 2100);
  p.tick(2200, false);
  p.painted(2300);
  p.tick(3300, true);
  expect(p.log.map((l) => l.confirmed)).toEqual([false, true]);
  await p.show('one', '角标', 1, 3400);
  p.tick(3500, true);
  p.painted(3500);
  p.tick(3600, false);
  p.painted(3700);
  p.tick(4000, true);
  p.remove(4100);
  expect(p.log.map((l) => l.confirmed)).toEqual([false, false, true]);
});

it('skips missed ads, blocks unavailable files, and immediately removes revoked placements', async () => {
  const p = sample();
  p.plan = { id: 'one', period: 2, seconds: 1, placement: '角标', threshold: 7000 };
  p.tick(0, true);
  p.tick(2500, true);
  expect(p.slot).toBeNull();
  expect(p.plan).toBeNull();
  await p.show('one', '角标', 3, 2600);
  p.refresh({ items: [], serverTime: now }, 3000);
  p.tick(3000, true);
  expect(p.slot).toBeNull();
  p.refresh({ items: [{ ...publication, mediaSha256: 'a'.repeat(64) }], serverTime: now }, 3200);
  await expect(p.show('one', '角标', 1, 3300)).rejects.toThrow();
  expect(p.eligible('one', 12000)).toBe(false);
});
