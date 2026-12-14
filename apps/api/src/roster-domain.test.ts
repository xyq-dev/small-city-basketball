import { describe, expect, it } from 'vitest';
import {
  albumPages,
  assertForeignLimit,
  duplicateJersey,
  foreignCount,
  jerseyNumber,
  RosterRuleError,
} from './roster-domain.js';

describe('season roster rules', () => {
  it('keeps 0 and 00 distinct and rejects other shapes', () => {
    expect(jerseyNumber('0')).toBe('0');
    expect(jerseyNumber('00')).toBe('00');
    expect(jerseyNumber(' 7 ')).toBe('7');
    expect(duplicateJersey(['0'], '00')).toBe(false);
    expect(duplicateJersey(['00'], '00')).toBe(true);
    expect(() => jerseyNumber('007')).toThrow(RosterRuleError);
  });

  it('does not invent a foreign-player cap of three', () => {
    expect(() => assertForeignLimit(1, null)).toThrowError(/尚未设置/);
    expect(() => assertForeignLimit(1, 0)).toThrowError(/超过/);
    expect(() => assertForeignLimit(1, 1)).not.toThrow();
    const count = foreignCount(
      [
        { kind: 'FOREIGN', kindConfirmed: null, status: 'SUBMITTED' },
        { kind: 'FOREIGN', kindConfirmed: 'REGULAR', status: 'SUBMITTED' },
        { kind: 'REGULAR', kindConfirmed: null, status: 'RETURNED' },
      ],
      'FOREIGN',
    );
    expect(count).toBe(2);
  });

  it('starts a new album page after every 12 players', () => {
    expect(albumPages([]).map((page) => page.length)).toEqual([[].length].map(() => 0));
    for (const size of [1, 4, 12, 13, 24, 25]) {
      const pages = albumPages(Array.from({ length: size }, (_, index) => index));
      expect(pages.reduce((sum, page) => sum + page.length, 0)).toBe(size);
      expect(pages.at(-1)!.length).toBe(size % 12 || 12);
      expect(pages.length).toBe(Math.ceil(size / 12));
    }
  });
});
