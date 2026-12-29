// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { OverlayPreviewData } from '@small-city-basketball/contracts';
import type { ApiClient } from '../api/client';
import type { Studio } from './studio';
import { gameClock, Playout } from './playout';
import { useData } from './sources';

const load = vi.hoisted(() => vi.fn());
vi.mock('../api/overlay', () => ({ createOverlayManagementApi: () => ({ workbench: load }) }));

it('anchors a delayed scoreboard response on arrival and only counts elapsed playback time', async () => {
  const serverTime = new Date(0).toISOString();
  const preview = {
    serverTime,
    clock: {
      period: 2,
      remainingMs: 8000,
      running: true,
      anchorServerTime: serverTime,
      clockVersion: 1,
    },
  } as OverlayPreviewData;
  const ads = new Playout();
  const client = {
    request: async () => ({ data: { serverTime, items: [] } }),
  } as unknown as ApiClient;
  let deliver!: (value: { preview: OverlayPreviewData }) => void;
  const snapshot = new Promise<{ preview: OverlayPreviewData }>((resolve) => {
    deliver = resolve;
  });
  load.mockReturnValueOnce(snapshot);
  const time = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const { unmount } = renderHook(() => useData({ ads } as Studio, client, 'org', 'game'));
  try {
    time.mockReturnValue(3000);
    deliver({ preview });
    await snapshot;
    expect(gameClock(ads.score, 3000)?.ms).toBe(8000);
    expect(gameClock(ads.score, 4000)?.ms).toBe(7000);
    expect(gameClock(ads.score, 7501)).toBeNull();
  } finally {
    unmount();
    time.mockRestore();
  }
});
