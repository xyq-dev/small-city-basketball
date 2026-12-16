-- PM02. Season roster, match roster and market invitations stay separate.
-- Existing deals keep a null purpose and continue as free invitations.
-- On-court lineup numbers are never a team registration cap.
-- Local residency is an explicit audit, not team membership.

ALTER TABLE event_roster_rules ADD COLUMN local_policy text CHECK (local_policy IS NULL OR local_policy IN ('NOT_REQUIRED', 'REQUIRED'));

CREATE TABLE event_lineup_constraints (
  org_id uuid NOT NULL,
  event_id uuid NOT NULL,
  on_court_foreign_max integer NOT NULL CHECK (on_court_foreign_max BETWEEN 0 AND 5),
  on_court_local_min integer NOT NULL CHECK (on_court_local_min BETWEEN 0 AND 5),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES users(id),
  PRIMARY KEY (org_id, event_id),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CHECK (on_court_foreign_max + on_court_local_min <= 5)
);

CREATE TABLE roster_local_qualifications (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  entry_id uuid NOT NULL REFERENCES roster_entries(id),
  user_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('APPROVED', 'REVOKED')),
  basis text NOT NULL CHECK (basis = btrim(basis) AND char_length(basis) BETWEEN 2 AND 200),
  reviewer_id uuid NOT NULL REFERENCES users(id),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  FOREIGN KEY (org_id, team_id) REFERENCES teams(org_id, id),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CHECK (reviewer_id <> user_id),
  CHECK ((status = 'REVOKED') = (revoked_at IS NOT NULL AND revoked_by IS NOT NULL)),
  CHECK (revoked_at IS NULL OR revoked_at >= reviewed_at)
);

CREATE UNIQUE INDEX roster_local_one_active
  ON roster_local_qualifications(entry_id)
  WHERE status = 'APPROVED';

CREATE TABLE player_market_eligibility_checks (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  match_id uuid,
  deal_id uuid,
  actor_id uuid NOT NULL REFERENCES users(id),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  snapshot_hash char(64) NOT NULL CHECK (snapshot_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (org_id, team_id) REFERENCES teams(org_id, id),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id)
);

CREATE INDEX player_market_eligibility_deal
  ON player_market_eligibility_checks(deal_id, created_at DESC)
  WHERE deal_id IS NOT NULL;

CREATE FUNCTION pm02_eligibility_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Eligibility checks are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER player_market_eligibility_guard
  BEFORE UPDATE OR DELETE ON player_market_eligibility_checks
  FOR EACH ROW EXECUTE FUNCTION pm02_eligibility_guard();

ALTER TABLE player_market_deals ADD CONSTRAINT pm02_purpose CHECK (
  (terms->>'purpose' IS NULL OR terms->>'purpose' IN ('FREE', 'EVENT'))
  AND (
    terms->>'purpose' IS DISTINCT FROM 'EVENT'
    OR (
      terms->>'eventId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND (
        terms->>'matchId' IS NULL
        OR terms->>'matchId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      )
    )
  )
  AND (
    terms->>'purpose' IS DISTINCT FROM 'FREE'
    OR (terms->>'eventId' IS NULL AND terms->>'matchId' IS NULL)
  )
);
