import type { LocalBookingData } from '@small-city-basketball/contracts';
import type { CourtListing } from '../api/yuwang.js';
export const court: CourtListing = {
  id: 'court-listing-a',
  title: '合成甲馆',
  address: '合成机构甲场地',
  kind: 'COURT',
  status: 'APPROVED',
  version: 3,
  published: true,
  capabilities: { canManage: true },
};
export const slot = {
  id: 'slot-a',
  listingId: court.id,
  startsAt: '2099-05-10T11:00:00.000Z',
  endsAt: '2099-05-10T13:00:00.000Z',
  status: 'OPEN',
  version: 2,
};
export const booking: LocalBookingData = {
  id: 'booking-a',
  listingId: court.id,
  slotId: 'slot-a',
  status: 'CONFIRMED',
  version: 2,
  startsAt: slot.startsAt,
  endsAt: slot.endsAt,
  holdExpiresAt: null,
  title: court.title,
  kind: 'COURT',
  address: court.address,
  location: null,
  terms: '合成预约条款',
  reason: null,
  change: null,
  paymentStatus: 'NOT_ENABLED',
  canActAs: 'ADMIN',
};
export const detail = {
  listing: court,
  capabilities: court.capabilities,
  terms: '合成场地服务条款',
  slots: [slot],
};
export const workspace = {
  listings: [court, { ...court, id: 'referee-a', kind: 'REFEREE', title: '合成裁判服务' }],
  locationEnabled: false,
  paymentStatus: 'NOT_ENABLED',
};
export const ok = (data: unknown) =>
  new Response(JSON.stringify({ data, meta: { requestId: 'synthetic-yuwang' } }));
export const fail = (status: number, code = 'FORBIDDEN', message = '当前身份没有权限') =>
  new Response(JSON.stringify({ error: { code, message } }), { status });
