import type { PoolClient } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  assertRosterOpen,
  rosterClosed,
  rosterDeadline,
  rosterDeadlineLimit,
} from './roster-deadline.js';
import {
  checkComplete,
  editablePlayerSheet,
  editableSheet,
  type TeamEvent,
} from './roster-sheet-details.js';

const cup = {
  event_name: '石鼓镇第三届“小城市·渔网杯”篮球赛',
  start_date: '2026-12-31',
  today: '2026-12-22',
  deadline: null,
};
const ids: TeamEvent = ['org', 'team', 'event'];

describe('roster intake cutoff', () => {
  it.each([
    cup.event_name,
    '高州市石鼓镇第三届渔网杯篮球赛',
    '石鼓镇第三届“小城市·渔网杯”篮球赛 （2026—2027年）',
  ])('applies the supplied registration date only to the current edition of %s', (event_name) => {
    const a = { ...cup, event_name };
    expect(rosterDeadlineLimit(a)).toBe('2026-12-22');
    expect(rosterDeadline(a)).toBe('2026-12-22');
    expect(rosterClosed(a)).toBe(false);
    expect(() => assertRosterOpen(a)).not.toThrow();
    expect(() => assertRosterOpen({ ...a, today: '2026-12-23' })).toThrow(
      expect.objectContaining({ status: 409, code: 'ROSTER_DEADLINE_PASSED' }),
    );
  });

  it.each([
    ['石鼓镇第四届“小城市·渔网杯”篮球赛', cup.start_date],
    ['其他镇第三届“小城市·渔网杯”篮球赛', cup.start_date],
    ['渔网杯篮球赛', cup.start_date],
    [cup.event_name + '青少年组', cup.start_date],
    [cup.event_name + '（2025—2026年）', cup.start_date],
    [cup.event_name, '2025-12-31'],
    [cup.event_name, '2027-12-31'],
  ])('does not infer rules for %s, %s', (event_name, start_date) => {
    const other = { ...cup, event_name, start_date, today: '2027-12-23' };
    expect(rosterDeadlineLimit(other)).toBeNull();
    expect(rosterClosed(other)).toBe(false);
    expect(rosterDeadline({ ...other, deadline: '2027-12-22' })).toBe('2027-12-22');
    expect(rosterClosed({ ...other, deadline: '2027-12-22' })).toBe(true);
  });

  it('honours an earlier team date without extending the tournament deadline', () => {
    expect(rosterClosed({ ...cup, deadline: '2026-12-21' })).toBe(true);
    expect(rosterDeadline({ ...cup, deadline: '2026-12-27' })).toBe('2026-12-22');
  });
});

// Only read-only statement doubles. No real database, users, or clock dependency.
function client(window: typeof cup, complete = false) {
  return {
    async query(sql: string, params: string[]) {
      expect(params).toEqual(ids);
      if (sql.startsWith('SELECT status FROM roster_sheets')) {
        expect(sql).toContain('FOR UPDATE');
        return { rows: [{ status: 'DRAFT' }] };
      }
      if (sql.includes('AS event_name')) {
        expect(sql).toContain("AT TIME ZONE 'Asia/Shanghai'");
        expect(sql).toContain('LEFT JOIN roster_sheets');
        return { rows: [window] };
      }
      if (sql.includes('SELECT leader_phone'))
        return {
          rows: complete
            ? [{ leader_phone: '示例', liaison_phone: '示例', jersey_colors: '红白' }]
            : [{}],
        };
      if (sql.includes('AS applicant'))
        return {
          rows: [
            {
              applicant: 'APPROVED',
              status: 'SUBMITTED',
              personal: complete,
              album_consent: true,
              photo: true,
              height_cm: 180,
              weight_kg: 70,
              kind_confirmed: 'REGULAR',
              jersey_number: '30',
            },
          ],
        };
      if (sql.includes('WITH last_season')) return { rows: [] };
      throw new Error('Unexpected query');
    },
  } as unknown as PoolClient;
}

describe('player and captain operations', () => {
  it('blocks expired applications and legacy edits but preserves review and lock preparation', async () => {
    const db = client({ ...cup, today: '2026-12-23' }, true);
    for (const legacy of [true, false]) {
      await expect(editablePlayerSheet(db, ids, legacy)).rejects.toMatchObject({
        code: 'ROSTER_DEADLINE_PASSED',
      });
    }
    await expect(editableSheet(db, ids)).resolves.toBeUndefined();
    await expect(checkComplete(db, ids)).resolves.toBe('2026-12-22');
  });

  it('requires both forms for the current cup but retains older PNG-only workflows elsewhere', async () => {
    const db = client(cup);
    await expect(editablePlayerSheet(db, ids)).resolves.toBeUndefined();
    await expect(editablePlayerSheet(db, ids, true)).rejects.toMatchObject({
      code: 'ROSTER_PERSONAL_REQUIRED',
    });
    await expect(checkComplete(db, ids)).rejects.toMatchObject({ code: 'ROSTER_INCOMPLETE' });
    const other = client({ ...cup, event_name: '其他赛事' });
    await expect(editablePlayerSheet(other, ids, true)).resolves.toBeUndefined();
    await expect(checkComplete(other, ids)).resolves.toBeNull();
  });
});
