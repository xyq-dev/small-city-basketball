// Adapted from xyq-dev/yuwang@80d02c6fab67dd85c4ceccda97c3a88b7ee21a8d
// apps/core-api/src/park/court-booking-evening-slots.util.ts
// Opt-in reference for new supply slots only; never a scheduling or payment policy.
/**
 * New court bookings may only start at 19:00 or 19:30, always 120 minutes.
 * Historical bookings are not rewritten; this module is for NEW create/validate only.
 */

export const COURT_BOOKING_DURATION_MINUTES = 120;

export const ALLOWED_COURT_BOOKING_START_TIMES = ['19:00', '19:30'] as const;

export type AllowedCourtBookingStartTime = (typeof ALLOWED_COURT_BOOKING_START_TIMES)[number];

export type EveningSlot = {
  startTime: AllowedCourtBookingStartTime;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: typeof COURT_BOOKING_DURATION_MINUTES;
};

function parseHhMm(value: string): number | null {
  const matched = String(value || '')
    .trim()
    .match(/^(\d{2}):(\d{2})$/);
  if (!matched) {
    return null;
  }
  const hours = Number(matched[1]);
  const minutes = Number(matched[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

function minutesToHhMm(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function isAllowedCourtBookingStartTime(
  startTime: string,
): startTime is AllowedCourtBookingStartTime {
  return (ALLOWED_COURT_BOOKING_START_TIMES as readonly string[]).includes(
    String(startTime || '').trim(),
  );
}

export function listAllowedEveningSlots(): EveningSlot[] {
  return ALLOWED_COURT_BOOKING_START_TIMES.map((startTime) => {
    const startMinutes = parseHhMm(startTime) as number;
    const endMinutes = startMinutes + COURT_BOOKING_DURATION_MINUTES;
    return {
      startTime,
      endTime: minutesToHhMm(endMinutes),
      startMinutes,
      endMinutes,
      durationMinutes: COURT_BOOKING_DURATION_MINUTES,
    };
  });
}

export function resolveAllowedEveningSlot(startTime: string): EveningSlot | null {
  const normalized = String(startTime || '').trim();
  if (!isAllowedCourtBookingStartTime(normalized)) {
    return null;
  }
  return listAllowedEveningSlots().find((slot) => slot.startTime === normalized) || null;
}

export type NewCourtBookingSlotInput = {
  startTime?: string | null;
  durationMinutes?: number | null;
  time?: string | null;
  timeRange?: string | null;
};

function extractStartTimeFromRange(value: string): string {
  const matched = String(value || '')
    .trim()
    .match(/(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})/);
  return matched ? matched[1] : '';
}

export function validateNewCourtBookingSlot(input: NewCourtBookingSlotInput): EveningSlot {
  if (
    input.durationMinutes !== undefined &&
    input.durationMinutes !== null &&
    Number(input.durationMinutes) !== COURT_BOOKING_DURATION_MINUTES
  ) {
    throw new Error('DURATION_NOT_ALLOWED');
  }

  let startTime = String(input.startTime || '').trim();
  if (!startTime) {
    startTime = extractStartTimeFromRange(String(input.time || input.timeRange || ''));
  }
  if (!startTime) {
    throw new Error('START_TIME_REQUIRED');
  }

  const slot = resolveAllowedEveningSlot(startTime);
  if (!slot) {
    throw new Error('START_TIME_NOT_ALLOWED');
  }
  return slot;
}

export function eveningSlotsOverlap(
  aStartMinutes: number,
  aEndMinutes: number,
  bStartMinutes: number,
  bEndMinutes: number,
): boolean {
  return aStartMinutes < bEndMinutes && aEndMinutes > bStartMinutes;
}

export function sameCourtDateSlotsConflict(options: {
  courtKeyA: string;
  courtKeyB: string;
  bookingDateA: string;
  bookingDateB: string;
  aStartMinutes: number;
  aEndMinutes: number;
  bStartMinutes: number;
  bEndMinutes: number;
}): boolean {
  if (options.courtKeyA !== options.courtKeyB) {
    return false;
  }
  if (options.bookingDateA !== options.bookingDateB) {
    return false;
  }
  return eveningSlotsOverlap(
    options.aStartMinutes,
    options.aEndMinutes,
    options.bStartMinutes,
    options.bEndMinutes,
  );
}

/** Explicit Shanghai date/time conversion; does not inherit browser timezone. */
export function buildCourtSlot(date: string, startTime: string, endTime: string, now = new Date()) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !/^\d{2}:\d{2}$/.test(startTime) ||
    !/^\d{2}:\d{2}$/.test(endTime)
  ) {
    throw new Error('请填写完整日期和时间');
  }
  const startMinutes = parseHhMm(startTime),
    endMinutes = parseHhMm(endTime);
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
    throw new Error('结束时间须晚于开始时间，跨日时段请分开配置');
  }
  const startsAt = new Date(`${date}T${startTime}:00+08:00`);
  const endsAt = new Date(`${date}T${endTime}:00+08:00`);
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    new Date(startsAt.getTime() + 8 * 3600000).toISOString().slice(0, 10) !== date
  ) {
    throw new Error('日期无效，请重新选择');
  }
  if (!Number.isFinite(now.getTime()) || startsAt.getTime() <= now.getTime()) {
    throw new Error('只能配置未来时段');
  }
  return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
}
