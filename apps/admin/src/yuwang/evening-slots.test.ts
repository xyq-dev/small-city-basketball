import { describe, expect, it } from 'vitest';
import {
  buildCourtSlot,
  listAllowedEveningSlots,
  validateNewCourtBookingSlot,
  sameCourtDateSlotsConflict,
} from './evening-slots';

describe('渔网杯晚场参考与小城市篮球通用时段隔离', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  it('显式参考保持来源19:00/19:30和120分钟，不改变自定义时段', () => {
    expect(
      listAllowedEveningSlots().map((s) => [s.startTime, s.endTime, s.durationMinutes]),
    ).toEqual([
      ['19:00', '21:00', 120],
      ['19:30', '21:30', 120],
    ]);
    expect(validateNewCourtBookingSlot({ startTime: '19:30' }).endTime).toBe('21:30');
    expect(buildCourtSlot('2026-12-03', '20:15', '22:15', now)).toEqual({
      startsAt: '2026-12-03T12:15:00.000Z',
      endsAt: '2026-12-03T14:15:00.000Z',
    });
  });
  it('上海日期不因执行环境时区漂移，合法闰日保留', () => {
    expect(buildCourtSlot('2028-02-29', '00:01', '01:01', now).startsAt).toBe(
      '2028-02-28T16:01:00.000Z',
    );
  });
  it.each([
    ['2027-02-29', '19:00', '21:00'],
    ['2026-02-30', '19:00', '21:00'],
    ['2026-13-01', '19:00', '21:00'],
    ['2026-12-03', '24:00', '25:00'],
    ['2026-12-03', '19:60', '21:00'],
    ['2026-12-03', '21:00', '19:00'],
    ['2026-12-03', '19:00', '19:00'],
    ['2026-12-03', '9:00', '21:00'],
    ['2026-11-30', '19:00', '21:00'],
  ])('拒绝无效或过去日期 %s %s–%s', (date, start, end) => {
    expect(() => buildCourtSlot(date, start, end, now)).toThrow();
  });
  it('同场同日使用半开区间；相邻时间不冲突', () => {
    const common = {
      courtKeyA: 'court-a',
      courtKeyB: 'court-a',
      bookingDateA: '2026-12-03',
      bookingDateB: '2026-12-03',
      aStartMinutes: 1140,
      aEndMinutes: 1260,
    };
    expect(sameCourtDateSlotsConflict({ ...common, bStartMinutes: 1170, bEndMinutes: 1290 })).toBe(
      true,
    );
    expect(sameCourtDateSlotsConflict({ ...common, bStartMinutes: 1260, bEndMinutes: 1380 })).toBe(
      false,
    );
    expect(
      sameCourtDateSlotsConflict({
        ...common,
        courtKeyB: 'court-b',
        bStartMinutes: 1170,
        bEndMinutes: 1290,
      }),
    ).toBe(false);
  });
});
