import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { parseMarketCommand, marketTotals, validateLineup } from './market-domain.js';
import type { StoredBid } from './market-domain.js';

const offer = () => ({ profileId: randomUUID(), serviceFen: 35000, profileVersion: 2 });
const direct = {
  action: 'CREATE',
  commandId: randomUUID(),
  orgId: randomUUID(),
  teamId: randomUUID(),
  title: '合成球队补位',
  venue: '合成体育中心',
  reportAt: '2027-01-02T19:00:00+08:00',
  startAt: '2027-01-02T19:30:00+08:00',
  endAt: '2027-01-02T21:00:00+08:00',
  positions: ['PG', 'C'],
  mode: 'DIRECT',
  budgetFen: 100000,
  offers: [offer(), offer()],
  requireAll: true,
  settingsVersion: 1,
  eligibilityConfirmed: true,
};
const bid = (serviceFen: number): StoredBid => ({
  ...offer(),
  serviceFen,
  position: 'PG',
  travelFen: 1234,
  accommodationFen: 200,
  status: 'ACCEPTED',
});
describe('PM01 成人球员市场输入与费用边界', () => {
  test('保留逐人分配，统一转换时区', () => {
    expect(parseMarketCommand(direct)).toMatchObject({
      offers: direct.offers,
      reportAt: '2027-01-02T11:00:00.000Z',
      purpose: 'FREE',
      eventId: null,
      matchId: null,
    });
  });
  test('自由约球不能绑定赛事，赛事邀请必须选择本届', () => {
    const eventId = randomUUID();
    expect(() => parseMarketCommand({ ...direct, purpose: 'FREE', eventId })).toThrow(/自由约球/);
    expect(() => parseMarketCommand({ ...direct, purpose: 'EVENT' })).toThrow(/本届赛事/);
    expect(
      parseMarketCommand({ ...direct, purpose: 'EVENT', eventId, matchId: null }),
    ).toMatchObject({
      purpose: 'EVENT',
      eventId,
      matchId: null,
    });
  });
  test.each([
    { budgetFen: 0 },
    { budgetFen: 0.1 },
    { offers: [offer()] },
    { positions: ['PG', 'PG'], offers: [direct.offers[0], direct.offers[0]] },
    { mode: 'PUBLIC' },
    { positions: ['PG', 'PG', 'PG', 'PG', 'PG', 'PG'] },
    { position: 'C' },
    { requireAll: 'true' },
    { eligibilityConfirmed: false },
    { status: 'BOOKED' },
    { platformFeeFen: 0 },
    { offers: [offer(), { ...offer(), serviceFen: 0 }] },
    { startAt: '2027-01-02T21:30:00+08:00' },
  ])('拒绝越界、重复、越权和不完整报价 %#', (patch) => {
    expect(() => parseMarketCommand({ ...direct, ...patch })).toThrow();
  });
  test('只按参赛费计算平台费，封顶和预算均按分核对，重复位置必须有相应席位', () => {
    const lineup = [bid(50000), bid(50000)];
    expect(marketTotals(lineup, 1000)).toEqual({
      serviceFen: 100000,
      travelFen: 2468,
      accommodationFen: 400,
      platformFeeFen: 8000,
      totalFen: 110868,
    });
    expect(marketTotals([bid(105)], 1000).platformFeeFen).toBe(11);
    expect(() => validateLineup(['PG', 'PG'], lineup, 1000, 110868)).not.toThrow();
    expect(() => validateLineup(['PG', 'PG'], lineup, 1000, 110867)).toThrow(/预算/);
    expect(() => validateLineup(['PG', 'C'], lineup, 1000, 110868)).toThrow(/位置/);
  });
  test('不接受报价者指定的身份和未确认的条款', () => {
    const base = { commandId: randomUUID(), dealId: randomUUID(), expectedVersion: 1 };
    expect(() => parseMarketCommand({ ...base, action: 'BID', ...offer() })).toThrow();
    expect(() =>
      parseMarketCommand({
        ...base,
        action: 'BOOK',
        eligibilityConfirmed: true,
        acceptedTermsIds: {},
        settingsVersion: 1,
      }),
    ).toThrow();
    expect(() => parseMarketCommand({ ...base, action: 'PREVIEW', chargeConsent: true })).toThrow();
  });
});
