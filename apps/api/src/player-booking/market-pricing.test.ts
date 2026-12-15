import { describe, expect, it } from 'vitest';
import { marketPlatformFee, marketQuotes, marketTermsId, parseCreate, quote } from './domain.js';

const seat = (profileId: string, serviceFen: number) => ({
  profileId,
  serviceFen,
  travelFen: 3333,
  accommodationFen: 1234,
});
describe('PM01 agreed single-game prices', () => {
  it('uses the current bps, rounds fen and never commissions travel or accommodation', () => {
    expect(marketPlatformFee(35000, 1000)).toBe(3500);
    expect(marketPlatformFee(5, 1000)).toBe(1);
    expect(marketPlatformFee(5, 0)).toBe(0);
    expect(marketPlatformFee(100000, 5000, 7000)).toBe(1000);
    expect(marketQuotes([seat('p', 115000)], 1000)).toMatchObject([
      { platformFeeFen: 8000, totalFen: 127567 },
    ]);
    expect(quote(115000, 3333, 1234, 1000).platformFeeFen).toBe(11500);
  });
  it('allocates shared fees proportionally and in stable order for all 1–5-player combinations', () => {
    for (let n = 1; n <= 5; n++)
      for (const bps of [0, 100, 1000, 2222, 10000]) {
        const items = Array.from({ length: n }, (_, i) =>
          seat(String(i), [99999, 45001, 3, 88888, 10000000][i]!),
        );
        const prices = marketQuotes(items, bps);
        expect(marketQuotes([...items].reverse(), bps)).toEqual(prices);
        const nominal = items.reduce((s, p) => s + Math.round((p.serviceFen * bps) / 10000), 0);
        expect(prices.reduce((s, p) => s + p.platformFeeFen, 0)).toBe(Math.min(nominal, 8000));
        for (const p of prices) {
          expect(p.platformFeeFen).toBeGreaterThanOrEqual(0);
          expect(p.platformFeeFen).toBeLessThanOrEqual(Math.round((p.serviceFen * bps) / 10000));
          expect(p.totalFen).toBe(p.serviceFen + 3333 + 1234 + p.platformFeeFen);
        }
      }
    expect(
      marketQuotes([seat('a', 90000), seat('b', 30000)], 1000).map((p) => p.platformFeeFen),
    ).toEqual([6000, 2000]);
  });
  it('rejects invalid price/cap inputs and refuses a direct booking override', () => {
    for (const value of [-1, 0.5, 10000001, Infinity, NaN])
      expect(() => marketPlatformFee(value, 1000)).toThrow();
    expect(() => marketPlatformFee(500, 1000, -1)).toThrow();
    expect(() => parseCreate({ marketDealId: 'spoof', services: {} })).toThrow();
  });
  it('invalidates the reviewed digest for a changed beneficiary, recipient, fee or switch', () => {
    const binding = { merchantName: 'test', identity: 'synthetic', terms: 'sample' };
    const initial = quote(30000, 0, 0, 1000);
    const received = marketTermsId('deal', binding, 'p', 1, 1, initial);
    for (const digest of [
      marketTermsId('deal', null, 'p', 1, 1, initial),
      marketTermsId('deal', { ...binding, identity: 'changed' }, 'p', 1, 1, initial),
      marketTermsId('deal', binding, 'other', 1, 1, initial),
      marketTermsId('another', binding, 'p', 1, 1, initial),
      marketTermsId('deal', binding, 'p', 1, 1, { ...initial, platformFeeFen: 1 }),
    ])
      expect(received).not.toBe(digest);
  });
});
