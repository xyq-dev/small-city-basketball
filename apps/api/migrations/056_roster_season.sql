-- Season roster invites, applications and album exports.
-- Long-term team_member_bindings stay separate and never grant this season's place.
-- Invite secrets are stored only as SHA-256 hashes.

CREATE TABLE event_roster_rules (
  org_id uuid NOT NULL,
  event_id uuid NOT NULL,
  max_foreign_players integer NOT NULL CHECK (max_foreign_players BETWEEN 0 AND 60),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES users(id),
  PRIMARY KEY (org_id, event_id),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id)
);

CREATE TABLE roster_invites (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  token_hash char(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL REFERENCES users(id),
  max_uses integer NOT NULL CHECK (max_uses BETWEEN 1 AND 60),
  use_count integer NOT NULL DEFAULT 0 CHECK (use_count >= 0 AND use_count <= max_uses),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (org_id, team_id, event_id, id),
  FOREIGN KEY (org_id, team_id) REFERENCES teams(org_id, id),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '721 hours'),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);

CREATE INDEX roster_invites_by_team ON roster_invites(org_id, team_id, event_id, created_at DESC);

CREATE TABLE roster_applications (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  invite_id uuid NOT NULL,
  applicant_id uuid NOT NULL REFERENCES users(id),
  client_request_id uuid NOT NULL,
  display_name text NOT NULL CHECK (display_name = btrim(display_name) AND char_length(display_name) BETWEEN 1 AND 40),
  status text NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN')),
  review_reason text CHECK (review_reason IS NULL OR (review_reason = btrim(review_reason) AND char_length(review_reason) BETWEEN 2 AND 200)),
  reviewer_id uuid REFERENCES users(id),
  reviewed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (applicant_id, client_request_id),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, team_id, event_id, invite_id) REFERENCES roster_invites(org_id, team_id, event_id, id),
  CHECK ((status IN ('APPROVED', 'REJECTED')) = (reviewer_id IS NOT NULL AND review_reason IS NOT NULL AND reviewed_at IS NOT NULL)),
  CHECK (reviewer_id IS NULL OR reviewer_id <> applicant_id)
);

CREATE UNIQUE INDEX roster_applications_one_open
  ON roster_applications(org_id, team_id, event_id, applicant_id)
  WHERE status IN ('PENDING', 'APPROVED');

CREATE INDEX roster_applications_by_team
  ON roster_applications(org_id, team_id, event_id, status, created_at DESC);

CREATE TABLE roster_sheets (
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  unit_name text NOT NULL CHECK (unit_name = btrim(unit_name) AND char_length(unit_name) BETWEEN 1 AND 80),
  leader_name text NOT NULL CHECK (leader_name = btrim(leader_name) AND char_length(leader_name) BETWEEN 1 AND 40),
  coach_name text NOT NULL CHECK (coach_name = btrim(coach_name) AND char_length(coach_name) BETWEEN 1 AND 40),
  assistant_name text CHECK (assistant_name IS NULL OR (assistant_name = btrim(assistant_name) AND char_length(assistant_name) BETWEEN 1 AND 40)),
  liaison_name text NOT NULL CHECK (liaison_name = btrim(liaison_name) AND char_length(liaison_name) BETWEEN 1 AND 40),
  liaison_phone text CHECK (liaison_phone IS NULL OR liaison_phone ~ '^[0-9+ -]{6,20}$'),
  status text NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'RETURNED', 'LOCKED')),
  submitted_by uuid REFERENCES users(id),
  locked_by uuid REFERENCES users(id),
  locked_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (org_id, team_id, event_id),
  FOREIGN KEY (org_id, team_id) REFERENCES teams(org_id, id),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CHECK ((status = 'LOCKED') = (locked_by IS NOT NULL AND locked_at IS NOT NULL)),
  CHECK (locked_by IS NULL OR locked_by <> submitted_by)
);

CREATE TABLE roster_entries (
  id uuid PRIMARY KEY,
  application_id uuid NOT NULL UNIQUE REFERENCES roster_applications(id),
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  user_id uuid NOT NULL,
  player_name text NOT NULL CHECK (player_name = btrim(player_name) AND char_length(player_name) BETWEEN 1 AND 40),
  jersey_number text NOT NULL CHECK (jersey_number ~ '^(0|[1-9][0-9]{0,2}|00)$'),
  position text NOT NULL CHECK (position IN ('PG', 'SG', 'SF', 'PF', 'C')),
  height_cm integer CHECK (height_cm IS NULL OR height_cm BETWEEN 120 AND 250),
  weight_kg integer CHECK (weight_kg IS NULL OR weight_kg BETWEEN 30 AND 200),
  kind text NOT NULL CHECK (kind IN ('REGULAR', 'FOREIGN')),
  kind_confirmed text CHECK (kind_confirmed IS NULL OR kind_confirmed IN ('REGULAR', 'FOREIGN')),
  confirm_reason text CHECK (confirm_reason IS NULL OR (confirm_reason = btrim(confirm_reason) AND char_length(confirm_reason) BETWEEN 2 AND 200)),
  album_consent boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'RETURNED', 'LOCKED')),
  locked_snapshot jsonb,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (org_id, team_id, event_id, user_id),
  FOREIGN KEY (org_id, team_id, event_id) REFERENCES roster_sheets(org_id, team_id, event_id),
  CHECK ((kind_confirmed IS NULL) = (confirm_reason IS NULL)),
  CHECK ((status = 'LOCKED') = (locked_snapshot IS NOT NULL))
);

CREATE UNIQUE INDEX roster_entries_jersey
  ON roster_entries(org_id, team_id, event_id, jersey_number)
  WHERE status <> 'RETURNED';

CREATE TABLE roster_avatars (
  entry_id uuid PRIMARY KEY REFERENCES roster_entries(id),
  content_type text NOT NULL CHECK (content_type = 'image/jpeg'),
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 32 AND 1500000),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE roster_audit (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES users(id),
  application_id uuid,
  entry_id uuid,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 40),
  reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX roster_audit_by_org ON roster_audit(org_id, created_at DESC);

CREATE TABLE roster_exports (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  team_id uuid NOT NULL,
  event_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  page_count integer NOT NULL CHECK (page_count BETWEEN 1 AND 20),
  png bytea NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (org_id, team_id, event_id, version),
  FOREIGN KEY (org_id, team_id, event_id) REFERENCES roster_sheets(org_id, team_id, event_id)
);

CREATE TABLE roster_export_tokens (
  id uuid PRIMARY KEY,
  export_id uuid NOT NULL REFERENCES roster_exports(id),
  token_hash char(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '15 minutes')
);
