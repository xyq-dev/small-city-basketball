export const ROSTER_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
export type RosterPosition = (typeof ROSTER_POSITIONS)[number];
export type RosterKind = 'REGULAR' | 'FOREIGN';

export class RosterRuleError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function fail(code: string, message: string): never {
  throw new RosterRuleError(code, message);
}

/** Keep 0 and 00 distinct. Other numbers are canonical digit strings. */
export function jerseyNumber(value: unknown): string {
  if (typeof value !== 'string') return fail('JERSEY_INVALID', '球衣号码无效');
  const text = value.trim();
  if (!/^(0|[1-9][0-9]{0,2}|00)$/.test(text)) return fail('JERSEY_INVALID', '球衣号码无效');
  return text;
}

export function rosterPosition(value: unknown): RosterPosition {
  if (typeof value !== 'string' || !ROSTER_POSITIONS.includes(value as RosterPosition))
    return fail('POSITION_INVALID', '场上位置无效');
  return value as RosterPosition;
}

export function rosterKind(value: unknown): RosterKind {
  if (value !== 'REGULAR' && value !== 'FOREIGN') return fail('KIND_INVALID', '球员类型无效');
  return value;
}

export function effectiveKind(entry: {
  kind: RosterKind;
  kindConfirmed: RosterKind | null;
}): RosterKind {
  return entry.kindConfirmed ?? entry.kind;
}

export function foreignCount(
  entries: readonly { kind: RosterKind; kindConfirmed: RosterKind | null; status: string }[],
  extra?: RosterKind,
): number {
  const counted = entries.filter(
    (entry) => entry.status !== 'RETURNED' && effectiveKind(entry) === 'FOREIGN',
  ).length;
  return counted + (extra === 'FOREIGN' ? 1 : 0);
}

/** Missing limit is not silently treated as three. Zero forbids foreign players. */
export function assertForeignLimit(count: number, limit: number | null): void {
  if (limit === null || !Number.isInteger(limit) || limit < 0)
    return fail('FOREIGN_LIMIT_UNSET', '主办方尚未设置本届外援上限');
  if (count > limit) return fail('FOREIGN_LIMIT', '外援人数超过本届上限');
}

export function duplicateJersey(numbers: readonly string[], next: string): boolean {
  return numbers.includes(next);
}

export function albumPages<T>(people: readonly T[]): T[][] {
  if (!people.length) return [[]];
  const pages: T[][] = [];
  for (let index = 0; index < people.length; index += 12)
    pages.push(people.slice(index, index + 12));
  return pages;
}

export function seatAvailable(approved: number, maxUses: number): boolean {
  return approved < maxUses;
}
