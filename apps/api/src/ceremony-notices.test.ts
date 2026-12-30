import type { Pool, PoolClient } from 'pg';
import { describe, expect, test, vi } from 'vitest';
import { CeremonyNotices } from './ceremony-notices.js';
import type { OrgActor } from './service.js';

describe('shared arena Wi-Fi', () => {
  test('merges only simultaneous polls, never reuses data after withdrawal and limits each client separately', async () => {
    const notices = new CeremonyNotices();
    const profile = { version: 1, enabled: true };
    const source = {
      ...profile,
      event_id: 'event',
      event_name: '赛事',
      public_event_id: 'public',
      name: '合成号',
      finder_user_name: 'sphTest0001',
      listing_id: 'list',
      publication_id: 'pub',
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [profile] })
      .mockResolvedValue({ rows: [source] });
    const change = await notices.prepare(
      { query } as unknown as PoolClient,
      { orgId: 'org', user: { id: 'actor' }, role: 'ORG_OWNER' } as OrgActor,
      'event',
      { enabled: true, expectedVersion: 1 },
    );
    change.apply();
    query.mockClear();
    const poll = (ip = '127.0.0.1') => notices.list({ query } as unknown as Pool, ip);
    const results = await Promise.all(Array.from({ length: 1800 }, () => poll()));
    expect(query).toHaveBeenCalledTimes(1);
    expect(results.every((rows) => rows[0]?.publicEventId === 'public')).toBe(true);
    await expect(poll()).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    query.mockResolvedValue({ rows: [] });
    expect(await poll('127.0.0.2')).toEqual([]);
    expect(query).toHaveBeenCalledTimes(2);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
    try {
      expect(await poll()).toEqual([]);
    } finally {
      clock.mockRestore();
    }
  });
});
