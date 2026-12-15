import { describe, expect, it } from 'vitest';
import { marketReference, commonGames, verifiedGames } from './value.js';

const service = { id: 'p', completed: 5, ended: 5, recent: 5, rating: 5, ratingCount: 3 };
describe('PM01 authorized performance and review aggregates', () => {
  it('does not assign a level to a nonexistent sample, low volume or unverified stats', () => {
    expect(
      marketReference(
        { ...service, completed: 0, ended: 0, recent: 0, rating: null, ratingCount: 0 },
        [],
      ),
    ).toEqual({
      profileId: 'p',
      completed: 0,
      completionRate: null,
      coverage: 0,
      growthPercent: null,
      matches: 0,
      rating: null,
      ratingCount: 0,
      pointsPerGame: null,
      score: null,
      level: null,
    });
    expect(marketReference(service, [1, 2]).score).toBeNull();
    expect(
      marketReference({ ...service, ended: 2, completed: 1, recent: 1 }, [1, 2, 3]).level,
    ).toBeNull();
    expect(
      verifiedGames({
        profileId: 'p',
        asOf: '2026-10-02',
        sourceCount: 1,
        completedServiceCount: 1,
        samples: [
          {
            teamId: 'x',
            memberId: 'b',
            date: '2026-10-02',
            startsAt: '2026-10-02',
            format: 'ROUND_ROBIN',
            eventName: 'bad',
            proof: { id: 'not-a-confirmed-game', status: 'SCHEDULED' },
          },
        ],
      }),
    ).toEqual(new Map());
  });
  it('uses 35/25/15/5, caps point and activity contributions and excludes unverified event strength', () => {
    expect(marketReference(service, [40, 32, 30])).toMatchObject({
      score: 100,
      coverage: 80,
      level: 5,
    });
    expect(marketReference({ ...service, rating: 1, ratingCount: 2 }, [10, 10, 10])).toMatchObject({
      coverage: 65,
      score: 64,
      level: 3,
    });
    expect(
      marketReference({ ...service, completed: 3, ended: 6, recent: 1, rating: 4 }, [10, 10, 10]),
    ).toMatchObject({ coverage: 80, score: 46, level: 2, completionRate: 50 });
  });
  it('compares recent three scores with three previous without exposing prices or inventing infinite growth', () => {
    expect(marketReference(service, [10, 20, 15, 5, 10, 15])).toMatchObject({
      growthPercent: 50,
      pointsPerGame: 12.5,
      matches: 6,
    });
    expect(marketReference(service, [0, 0, 0, 5, 10, 15]).growthPercent).toBe(-100);
    expect(marketReference(service, [10, 20, 15, 0, 0, 0]).growthPercent).toBeNull();
    expect(marketReference(service, [10, 10, 10, 10, 10]).growthPercent).toBeNull();
  });
  it('aggregates by shared team and game with no identity or game key output', () => {
    expect(
      commonGames(
        new Map([
          ['match1/team1', new Set(['a', 'b', 'c'])],
          ['match1/team2', new Set(['d'])],
          ['match2/team1', new Set(['c', 'b'])],
        ]),
      ),
    ).toEqual([
      { profileIds: ['b', 'c'], completed: 2 },
      { profileIds: ['a', 'b'], completed: 1 },
      { profileIds: ['a', 'c'], completed: 1 },
    ]);
  });
});
