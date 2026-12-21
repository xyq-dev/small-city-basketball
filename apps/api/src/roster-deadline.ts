import type { PoolClient } from 'pg';
import { ApiError, notFound } from './errors.js';
import type { TeamEvent } from './roster-sheet-details.js';

export interface RosterWindow {
  event_name: string;
  start_date: string;
  deadline: string | null;
  today: string;
}

// Match only this edition of the supplied registration sheet. Other events
// (including other seasons of the same cup) keep their own configured dates.
export function rosterDeadlineLimit(a: Pick<RosterWindow, 'event_name' | 'start_date'>) {
  const title = a.event_name.normalize('NFKC').replace(/[\s“”"‘’「」]/gu, '');
  return /^(?:2026-12|2027-01)-\d{2}$/u.test(a.start_date) &&
    /^(?:高州市)?石鼓镇第三届(?:小城市·)?渔网杯篮球赛(?:\(2026[—–-]2027年\))?$/u.test(title)
    ? '2026-12-22'
    : null;
}

export function rosterDeadline(a: RosterWindow) {
  const limit = rosterDeadlineLimit(a);
  return limit && (!a.deadline || limit < a.deadline) ? limit : a.deadline;
}

export function rosterClosed(a: RosterWindow) {
  const deadline = rosterDeadline(a);
  return !!deadline && a.today > deadline;
}

export function assertRosterOpen(a: RosterWindow) {
  if (rosterClosed(a))
    throw new ApiError(409, 'ROSTER_DEADLINE_PASSED', '本届球员报名已截止，请联系领队');
}

// Read these columns with the same event (e) and team sheet (s) bindings.
export const rosterWindowColumns = `e.name AS event_name, e.start_date::text, s.deadline::text,
  (clock_timestamp() AT TIME ZONE 'Asia/Shanghai')::date::text AS today`;

// Invites may exist before a captain has created a sheet. Read the effective
// window even then. Writers call this after locking the sheet where available.
export async function readRosterWindow(c: PoolClient, ids: TeamEvent) {
  const result = await c.query<RosterWindow & { team_name: string }>(
    `SELECT t.name AS team_name, ${rosterWindowColumns}
     FROM events e JOIN teams t ON t.org_id=e.org_id AND t.id=$2
     LEFT JOIN roster_sheets s
       ON s.org_id=e.org_id AND s.event_id=e.id AND s.team_id=$2
     WHERE e.org_id=$1 AND e.id=$3`,
    ids,
  );
  const row = result.rows[0];
  if (!row) throw notFound();
  return row;
}
