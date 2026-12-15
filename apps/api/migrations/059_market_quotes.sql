-- PM01. No rewrite of legacy order terms. Each negotiated deal is consumable once.
-- The immutable start binds the order to its original game. No cross-order discounts.
ALTER TABLE booking_orders
  ADD COLUMN market_deal_id uuid REFERENCES player_market_deals(id),
  ADD COLUMN market_start_at timestamptz,
  ADD CONSTRAINT pm01_market_order CHECK (
    (market_deal_id IS NULL AND market_start_at IS NULL) OR
    (market_deal_id IS NOT NULL AND scope='SINGLE' AND market_start_at IS NOT NULL
     AND isfinite(market_start_at))
  );
CREATE UNIQUE INDEX pm01_market_once ON booking_orders(market_deal_id)
  WHERE market_deal_id IS NOT NULL;
-- Validate both directions of the link even for two deals owned by the same team.
ALTER TABLE booking_orders ADD CONSTRAINT pm01_order_deal UNIQUE (id,market_deal_id);
ALTER TABLE player_market_deals
  DROP CONSTRAINT player_market_deals_order_id_fkey,
  ADD CONSTRAINT pm01_booked_deal FOREIGN KEY (order_id,id)
    REFERENCES booking_orders (id,market_deal_id);

-- Preserve the C06 immutable snapshot and membership checks. PM01 also checks
-- against the locked offer, fee schedule and single-order ceiling.
CREATE OR REPLACE FUNCTION c06_appearance_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  booking booking_orders%ROWTYPE;
  deal player_market_deals%ROWTYPE;
  nominal integer;
  full_fee bigint;
  prior_fee bigint;
  available_fee bigint;
  expected_fee bigint;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Appearance history cannot be deleted' USING ERRCODE='23514'; END IF;
  SELECT * INTO booking FROM booking_orders WHERE id=NEW.order_id;
  nominal := round(NEW.service_fen::numeric*booking.fee_bps/10000)::integer;
  IF booking.market_deal_id IS NULL THEN
    IF NEW.platform_fee_fen<>nominal THEN
      RAISE EXCEPTION 'Quoted fee does not match the booking snapshot' USING ERRCODE='23514';
    END IF;
  ELSIF TG_OP='INSERT' THEN
    PERFORM x12_calendar_lock();
    SELECT * INTO deal FROM player_market_deals WHERE id=booking.market_deal_id FOR SHARE;
    IF NOT FOUND OR deal.status<>'OPEN' OR deal.org_id<>booking.org_id OR deal.team_id<>booking.team_id
      OR deal.owner_id<>booking.buyer_user_id OR deal.report_at IS DISTINCT FROM NEW.report_at
      OR NEW.status<>'REQUESTED' OR NEW.start_at IS DISTINCT FROM booking.market_start_at
      OR (deal.terms->>'startAt')::timestamptz IS DISTINCT FROM NEW.start_at
      OR (deal.terms->>'endAt')::timestamptz IS DISTINCT FROM NEW.end_at
      OR deal.terms->>'venue' IS DISTINCT FROM NEW.venue
      OR (deal.terms->>'settingsVersion')::integer IS DISTINCT FROM booking.settings_version
      OR (deal.terms->>'feeBps')::integer IS DISTINCT FROM booking.fee_bps
      OR EXISTS (SELECT 1 FROM booking_appearances WHERE order_id=booking.id AND profile_id=NEW.profile_id)
      OR NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(deal.bids) bid
        JOIN booking_profiles p ON p.id=NEW.profile_id
        WHERE bid->>'status'='ACCEPTED' AND bid->>'profileId'=NEW.profile_id::text
          AND (bid->>'profileVersion')::integer=p.version AND p.status='APPROVED'
          AND (bid->>'serviceFen')::integer=NEW.service_fen
          AND (bid->>'travelFen')::integer=NEW.travel_fen AND p.travel_fen=NEW.travel_fen
          AND (bid->>'accommodationFen')::integer=NEW.accommodation_fen AND p.accommodation_fen=NEW.accommodation_fen
      ) THEN
      RAISE EXCEPTION 'Market appearance must match the agreed player and terms' USING ERRCODE='23514';
    END IF;
    SELECT coalesce(sum(amount),0),coalesce(sum(amount) FILTER (WHERE profile<NEW.profile_id),0)
      INTO full_fee,prior_fee FROM (
        SELECT (bid->>'profileId')::uuid AS profile,
          round((bid->>'serviceFen')::numeric*booking.fee_bps/10000)::integer AS amount
          FROM jsonb_array_elements(deal.bids) bid WHERE bid->>'status'='ACCEPTED'
      ) fees;
    available_fee := least(full_fee,8000);
    expected_fee := CASE WHEN full_fee=0 THEN 0 ELSE
      round((prior_fee+nominal)::numeric*available_fee/full_fee) -
      round(prior_fee::numeric*available_fee/full_fee) END;
    IF NEW.platform_fee_fen IS DISTINCT FROM expected_fee THEN
      RAISE EXCEPTION 'Market fee allocation no longer matches the order cap' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.start_at IS DISTINCT FROM booking.market_start_at THEN
    RAISE EXCEPTION 'New quote required for another game' USING ERRCODE='23514';
  END IF;
  IF NEW.match_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM published_matches m WHERE m.id=NEW.match_id AND m.org_id=booking.org_id
      AND m.event_id=booking.event_id AND booking.team_id IN (m.home_team_id,m.away_team_id)
  ) THEN RAISE EXCEPTION 'Appearance match must belong to the booked team and event' USING ERRCODE='23514'; END IF;
  IF TG_OP='INSERT' AND (NEW.version<>1 OR NEW.status NOT IN ('CONDITIONAL','REQUESTED')) THEN
    RAISE EXCEPTION 'Appearance must start pending' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' AND (
    NEW.version<>OLD.version+1 OR
    (to_jsonb(NEW)-ARRAY['match_id','status','version','report_at','start_at','end_at','venue','payment_status','settlement_status','expires_at','accepted_at','arrived_at','completed_at','cancellation_reason','change_request','updated_at']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['match_id','status','version','report_at','start_at','end_at','venue','payment_status','settlement_status','expires_at','accepted_at','arrived_at','completed_at','cancellation_reason','change_request','updated_at'])
  ) THEN RAISE EXCEPTION 'Appearance identity and quote are immutable' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
