-- PM01. A deal is an invitation, not a calendar reservation or a payment.
-- The owner and agreed terms are immutable. Only one original booking may result.
CREATE TABLE player_market_deals (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  mode text NOT NULL CHECK (mode IN ('DIRECT','PUBLIC')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CANCELLED','BOOKED')),
  report_at timestamptz NOT NULL,
  terms jsonb NOT NULL CHECK (
    jsonb_typeof(terms)='object' AND
    terms ?& ARRAY['title','venue','reportAt','startAt','endAt','budgetFen','positions','requireAll','feeBps','settingsVersion'] AND
    jsonb_typeof(terms->'positions')='array' AND jsonb_array_length(terms->'positions') BETWEEN 1 AND 5 AND
    (terms->>'budgetFen')::integer BETWEEN 1 AND 200000000 AND
    (terms->>'reportAt')::timestamptz=report_at
  ),
  bids jsonb NOT NULL CHECK (jsonb_typeof(bids)='array' AND jsonb_array_length(bids)<=64),
  order_id uuid UNIQUE REFERENCES booking_orders(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (org_id,team_id) REFERENCES teams(org_id,id),
  CHECK ((status='BOOKED')=(order_id IS NOT NULL)),
  CHECK (mode<>'DIRECT' OR jsonb_array_length(bids)=jsonb_array_length(terms->'positions'))
);
CREATE INDEX player_market_owner ON player_market_deals(owner_id,updated_at DESC);
CREATE INDEX player_market_discovery ON player_market_deals(updated_at DESC,report_at)
  WHERE mode='PUBLIC' AND status='OPEN';
CREATE INDEX player_market_participants ON player_market_deals USING gin(bids jsonb_path_ops);

CREATE FUNCTION pm01_deal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' OR
      (TG_OP='INSERT' AND (NEW.status<>'OPEN' OR NEW.version<>1)) OR
      (TG_OP='UPDATE' AND (OLD.status<>'OPEN' OR NEW.version<>OLD.version+1 OR
        (to_jsonb(NEW)-ARRAY['version','bids','order_id','status','updated_at']) IS DISTINCT FROM
        (to_jsonb(OLD)-ARRAY['version','bids','order_id','status','updated_at']))) THEN
    RAISE EXCEPTION 'Invalid market transition' USING ERRCODE='23514';
  END IF;
  IF NEW.order_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM booking_orders WHERE id=NEW.order_id AND org_id=NEW.org_id
      AND team_id=NEW.team_id AND buyer_user_id=NEW.owner_id AND scope='SINGLE'
  ) THEN RAISE EXCEPTION 'Mismatched market booking' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER player_market_guard BEFORE INSERT OR UPDATE OR DELETE ON player_market_deals
  FOR EACH ROW EXECUTE FUNCTION pm01_deal_guard();
