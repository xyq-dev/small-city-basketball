import type { BookingPosition } from '@small-city-basketball/contracts';
import type {
  MarketAmounts,
  MarketBid,
  MarketCommand,
} from '../../../../packages/contracts/player-market.js';
import { invalid, objectInput, text } from '../validation.js';
import { expectedVersion } from '../registration-validation.js';
import { id, integer, marketPlatformFee, schedule, bookingFail } from './domain.js';

export type StoredBid = Omit<MarketBid, 'mine' | 'displayName'> & { profileVersion: number };
const amount = (value: unknown) => integer(value, 'serviceFen', 1, 10_000_000);
const position = (value: unknown) => {
  if (typeof value !== 'string' || !['PG', 'SG', 'SF', 'PF', 'C'].includes(value))
    invalid('请选择有效的球员位置');
  return value as BookingPosition;
};
export function parseMarketCommand(raw: unknown): MarketCommand {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('请选择市场操作');
  const action = (raw as Record<string, unknown>).action;
  const fields = ['commandId', 'action'];
  if (action === 'CREATE') {
    const v = objectInput(raw, [
      ...fields,
      'orgId',
      'teamId',
      'title',
      'venue',
      'reportAt',
      'startAt',
      'endAt',
      'positions',
      'mode',
      'budgetFen',
      'requireAll',
      'offers',
      'settingsVersion',
      'eligibilityConfirmed',
      'purpose',
      'eventId',
      'matchId',
    ]);
    if (v.mode !== 'PUBLIC' && v.mode !== 'DIRECT') invalid('请选择招募或定向邀请');
    if (!Array.isArray(v.positions) || v.positions.length < 1 || v.positions.length > 5)
      invalid('单次请选择 1 至 5 个位置');
    if (
      !Array.isArray(v.offers) ||
      v.offers.length !== (v.mode === 'PUBLIC' ? 0 : v.positions.length)
    )
      invalid('请逐人核对定向邀请的报价');
    const offers = v.offers.map((rawOffer) => {
      const offer = objectInput(rawOffer, ['profileId', 'profileVersion', 'serviceFen']);
      return {
        profileId: id(offer.profileId),
        profileVersion: expectedVersion(offer.profileVersion),
        serviceFen: amount(offer.serviceFen),
      };
    });
    if (new Set(offers.map((o) => o.profileId)).size !== offers.length)
      invalid('同一球员不能占用多个席位');
    if (typeof v.requireAll !== 'boolean' || v.eligibilityConfirmed !== true)
      invalid('请核对成团条件与参赛资格');
    const purpose = v.purpose === undefined ? 'FREE' : v.purpose;
    if (purpose !== 'FREE' && purpose !== 'EVENT') invalid('请选择自由约球或赛事邀请');
    const eventId = v.eventId === undefined || v.eventId === null ? null : id(v.eventId);
    const matchId = v.matchId === undefined || v.matchId === null ? null : id(v.matchId);
    if (purpose === 'FREE' && (eventId || matchId)) invalid('自由约球不绑定赛事或正式比赛');
    if (purpose === 'EVENT' && !eventId) invalid('赛事邀请必须选择本届赛事');
    return {
      commandId: id(v.commandId),
      action,
      orgId: id(v.orgId),
      teamId: id(v.teamId),
      title: text(v.title, 'title', 1, 80),
      venue: text(v.venue, 'venue', 1, 120),
      ...schedule(v),
      mode: v.mode,
      purpose,
      eventId,
      matchId,
      positions: v.positions.map(position),
      budgetFen: integer(v.budgetFen, 'budgetFen', 1, 200_000_000),
      requireAll: v.requireAll,
      offers,
      settingsVersion: expectedVersion(v.settingsVersion),
      eligibilityConfirmed: true,
    };
  }
  const extra =
    action === 'BOOK'
      ? [
          'eligibilityConfirmed',
          'settingsVersion',
          'acceptedTermsIds',
          'chargeConsent',
          'eligibilityCheckId',
        ]
      : action === 'BID'
        ? ['profileVersion', 'serviceFen']
        : action === 'ACCEPT' || action === 'DECLINE'
          ? ['profileId']
          : [];
  const v = objectInput(raw, [...fields, 'dealId', 'expectedVersion', ...extra]);
  const base = {
    commandId: id(v.commandId),
    dealId: id(v.dealId),
    expectedVersion: expectedVersion(v.expectedVersion),
  };
  switch (action) {
    case 'BID':
      return {
        ...base,
        action,
        serviceFen: amount(v.serviceFen),
        profileVersion: expectedVersion(v.profileVersion),
      };
    case 'ACCEPT':
    case 'DECLINE':
      return { ...base, action, profileId: id(v.profileId) };
    case 'CANCEL':
    case 'PREVIEW':
      return { ...base, action };
    case 'BOOK': {
      if (
        v.eligibilityConfirmed !== true ||
        (v.chargeConsent !== undefined && v.chargeConsent !== true)
      )
        invalid('请核对参赛资格与收费条款');
      if (
        !v.acceptedTermsIds ||
        typeof v.acceptedTermsIds !== 'object' ||
        Array.isArray(v.acceptedTermsIds)
      )
        invalid('请先核对本次报价');
      const acceptedTermsIds: Record<string, string> = {};
      for (const [key, val] of Object.entries(v.acceptedTermsIds).sort()) {
        if (key !== id(key) || typeof val !== 'string' || !/^[0-9a-f]{64}$/.test(val))
          invalid('请重新核对预约金额');
        acceptedTermsIds[key] = val;
      }
      if (!Object.keys(acceptedTermsIds).length || Object.keys(acceptedTermsIds).length > 5)
        invalid('请核对预览人数');
      return {
        ...base,
        action,
        settingsVersion: expectedVersion(v.settingsVersion),
        eligibilityConfirmed: true,
        acceptedTermsIds,
        ...(v.chargeConsent === true ? { chargeConsent: true } : {}),
        ...(v.eligibilityCheckId === undefined
          ? {}
          : { eligibilityCheckId: id(v.eligibilityCheckId) }),
      };
    }
    default:
      invalid('不支持的球员市场操作');
  }
}

export function parseEligibilityPreview(raw: unknown) {
  const v = objectInput(raw, ['orgId', 'teamId', 'eventId', 'matchId', 'profileIds', 'dealId']);
  if (!Array.isArray(v.profileIds) || v.profileIds.length < 1 || v.profileIds.length > 5)
    invalid('请选择 1 至 5 名球员');
  const profileIds = v.profileIds.map((item) => id(item));
  if (new Set(profileIds).size !== profileIds.length) invalid('同一球员不能重复核对');
  return {
    orgId: id(v.orgId),
    teamId: id(v.teamId),
    eventId: id(v.eventId),
    matchId: v.matchId === undefined || v.matchId === null ? null : id(v.matchId),
    dealId: v.dealId === undefined || v.dealId === null ? null : id(v.dealId),
    profileIds,
  };
}

export function marketTotals(bids: StoredBid[], feeBps: number): MarketAmounts {
  const totals = {
    serviceFen: 0,
    travelFen: 0,
    accommodationFen: 0,
    platformFeeFen: 0,
    totalFen: 0,
  };
  for (const bid of bids) {
    totals.serviceFen += bid.serviceFen;
    totals.travelFen += bid.travelFen;
    totals.accommodationFen += bid.accommodationFen;
    totals.platformFeeFen += marketPlatformFee(bid.serviceFen, feeBps, totals.platformFeeFen);
  }
  totals.totalFen =
    totals.serviceFen + totals.travelFen + totals.accommodationFen + totals.platformFeeFen;
  return totals;
}
export function validateLineup(
  positions: BookingPosition[],
  bids: StoredBid[],
  feeBps: number,
  budgetFen: number,
) {
  const available = [...positions];
  for (const bid of bids) {
    const index = available.indexOf(bid.position);
    if (index === -1) bookingFail('MARKET_SLOT_FILLED', '该位置已满');
    available.splice(index, 1);
  }
  if (marketTotals(bids, feeBps).totalFen > budgetFen)
    bookingFail('MARKET_BUDGET_EXCEEDED', '含平台服务费和差旅的总报价超过预算');
}
