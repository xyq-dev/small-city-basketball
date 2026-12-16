import { describe, expect, test } from 'vitest';
import { canonicalJson, decideEligibility } from './eligibility.js';
import type { EligibilityPlayerInput } from './eligibility.js';

function ready(overrides: Partial<EligibilityPlayerInput> = {}): EligibilityPlayerInput {
  return {
    profileId: '11111111-1111-4111-8111-111111111111',
    bound: true,
    application: 'APPROVED',
    entry: 'LOCKED',
    kindConfirmed: 'REGULAR',
    sheet: 'LOCKED',
    crossTeam: false,
    duplicate: false,
    foreignLimit: 2,
    foreignCount: 0,
    localPolicy: 'NOT_REQUIRED',
    localRecord: 'NONE',
    onMatchRoster: true,
    ...overrides,
  };
}
const match = { status: 'SCHEDULED', side: true, scheduleMatches: true };

describe('PM02 资格核对', () => {
  test('本队成员不会自动成为本土球员，未设置外援上限不能放行', () => {
    const local = decideEligibility({
      players: [ready({ localPolicy: 'UNSET' })],
      match,
      lineup: { onCourtForeignMax: 4, onCourtLocalMin: 1 },
    });
    expect(local.canBook).toBe(false);
    expect(local.players[0]).toMatchObject({ code: 'LOCAL_UNSET' });
    expect(local.lineupNote).toContain('不是整队报名上限');
    const foreign = decideEligibility({
      players: [ready({ kindConfirmed: 'FOREIGN', foreignLimit: null, foreignCount: 1 })],
      match,
      lineup: null,
    });
    expect(foreign.players[0]?.code).toBe('FOREIGN_LIMIT_UNSET');
    const zero = decideEligibility({
      players: [ready({ kindConfirmed: 'FOREIGN', foreignLimit: 0, foreignCount: 1 })],
      match,
      lineup: null,
    });
    expect(zero.players[0]?.code).toBe('FOREIGN_FULL');
  });

  test('没有正式赛程只能停留在意向，冻结名单不会把人补进这场', () => {
    expect(
      decideEligibility({ players: [ready()], match: null, lineup: null }).players[0]?.code,
    ).toBe('INTENT_ONLY');
    const changed = decideEligibility({
      players: [ready({ onMatchRoster: false })],
      match: { status: 'POSTPONED', side: true, scheduleMatches: false },
      lineup: null,
    });
    expect(changed.players[0]?.code).toBe('MATCH_CHANGED');
    const missing = decideEligibility({
      players: [ready({ onMatchRoster: false })],
      match,
      lineup: null,
    });
    expect(missing.canBook).toBe(false);
    expect(missing.players[0]?.code).toBe('NOT_ON_MATCH');
  });

  test('同一届跨队、重复报名和资料未完成都会阻止转预约', () => {
    expect(
      decideEligibility({ players: [ready({ crossTeam: true })], match, lineup: null }).players[0]
        ?.code,
    ).toBe('CROSS_TEAM');
    expect(
      decideEligibility({ players: [ready({ duplicate: true })], match, lineup: null }).players[0]
        ?.code,
    ).toBe('DUPLICATE');
    expect(
      decideEligibility({ players: [ready({ application: 'NONE' })], match, lineup: null })
        .players[0]?.code,
    ).toBe('NOT_APPLIED');
    expect(
      decideEligibility({ players: [ready({ kindConfirmed: null })], match, lineup: null })
        .players[0]?.code,
    ).toBe('KIND_UNCONFIRMED');
    const ok = decideEligibility({
      players: [ready(), ready({ profileId: '22222222-2222-4222-8222-222222222222' })],
      match,
      lineup: null,
    });
    expect(ok.canBook).toBe(true);
    expect(ok.blockReason).toBe('');
  });

  test('核对快照按键名排序，避免字段顺序造成假变更', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });
});
