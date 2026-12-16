import type { BookingPosition } from './player-booking.js';
export interface MarketTerms {
  title: string;
  venue: string;
  reportAt: string;
  startAt: string;
  endAt: string;
  positions: BookingPosition[];
  budgetFen: number;
  requireAll: boolean;
  /** Missing on deals created before PM02. Those deals stay free invitations. */
  purpose?: 'FREE' | 'EVENT';
  eventId?: string | null;
  matchId?: string | null;
}
export interface MarketAmounts {
  serviceFen: number;
  travelFen: number;
  accommodationFen: number;
  platformFeeFen: number;
  totalFen: number;
}
export interface MarketBid {
  profileId: string;
  displayName: string;
  position: BookingPosition;
  serviceFen: number;
  travelFen: number;
  accommodationFen: number;
  status: 'INVITED' | 'OFFERED' | 'ACCEPTED' | 'DECLINED';
  mine: boolean;
}
export interface MarketDeal extends Omit<MarketTerms, 'budgetFen'>, MarketAmounts {
  /** Private invitations only reveal the total budget to their creator. */
  budgetFen: number | null;
  id: string;
  version: number;
  teamName: string;
  orgId: string;
  teamId: string;
  mode: 'PUBLIC' | 'DIRECT';
  owner: boolean;
  status: 'OPEN' | 'EXPIRED' | 'CANCELLED' | 'BOOKED';
  orderId: string | null;
  bids: MarketBid[];
  bidCount: number;
  acceptedPositions: BookingPosition[];
}
export interface MarketWorkspace {
  viewerUserId: string;
  feeBps: number;
  settingsVersion: number;
  deals: MarketDeal[];
}
export interface MarketCreate extends MarketTerms {
  commandId: string;
  action: 'CREATE';
  orgId: string;
  teamId: string;
  mode: MarketDeal['mode'];
  purpose: 'FREE' | 'EVENT';
  eventId: string | null;
  matchId: string | null;
  offers: { profileId: string; serviceFen: number; profileVersion: number }[];
  settingsVersion: number;
  eligibilityConfirmed: true;
}
export interface MarketEligibilityPlayer {
  profileId: string;
  code: string;
  message: string;
  next: string;
  bookable: boolean;
}
export interface MarketEligibility {
  checkId: string | null;
  snapshotHash: string;
  canBook: boolean;
  blockReason: string;
  lineupNote: string | null;
  players: MarketEligibilityPlayer[];
}
export type MarketCommand =
  | MarketCreate
  | ({
      commandId: string;
      dealId: string;
      expectedVersion: number;
    } & (
      | { action: 'BID'; serviceFen: number; profileVersion: number }
      | { action: 'ACCEPT' | 'DECLINE'; profileId: string }
      | { action: 'CANCEL' | 'PREVIEW' }
      | {
          action: 'BOOK';
          settingsVersion: number;
          eligibilityConfirmed: true;
          acceptedTermsIds: Record<string, string>;
          chargeConsent?: true;
          eligibilityCheckId?: string;
        }
    ));
export interface MarketResult {
  dealId: string;
  orderId: string | null;
  preview?: {
    enabled: boolean;
    merchantName: string;
    terms: string;
    quotes: (MarketAmounts & { profileId: string; termsId: string })[];
    eligibility?: MarketEligibility;
  };
}
