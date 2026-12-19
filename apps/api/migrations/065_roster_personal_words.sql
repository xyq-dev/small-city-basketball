-- A player's optional, revocable private profile is independent of all season records.
-- Clearing it leaves only the version fence. No old photographs are silently enrolled.
CREATE TABLE roster_personal_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  key_id text CHECK (key_id ~ '^[0-9a-f]{64}$'),
  payload_ciphertext text CHECK (payload_ciphertext LIKE 'pm1.%'),
  consent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((key_id IS NULL) = (payload_ciphertext IS NULL)),
  CHECK ((consent_at IS NULL) = (payload_ciphertext IS NULL))
);

-- Sealed identity, addresses and age for one approved application. Portrait bytes stay
-- with roster_avatars, which is already keyed to this specific season entry.
CREATE TABLE roster_entry_details (
  entry_id uuid PRIMARY KEY REFERENCES roster_entries(id),
  key_id text NOT NULL CHECK (key_id ~ '^[0-9a-f]{64}$'),
  payload_ciphertext text NOT NULL CHECK (payload_ciphertext LIKE 'pm1.%'),
  consent_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- A withdrawn draft can never re-enter through its former application.
-- Build the new uniqueness fence before retiring the old constraint; existing
-- members all remain active. Retain the original row for audit, never rebind it.
ALTER TABLE roster_entries ADD COLUMN withdrawn_at timestamptz,
  ADD CONSTRAINT roster_withdrawn_returned CHECK (withdrawn_at IS NULL OR status='RETURNED');
CREATE UNIQUE INDEX roster_entries_one_active_per_team
  ON roster_entries(org_id, team_id, event_id, user_id) WHERE withdrawn_at IS NULL;
ALTER TABLE roster_entries DROP CONSTRAINT roster_entries_org_id_team_id_event_id_user_id_key;

ALTER TABLE roster_sheets
  ADD COLUMN leader_phone text CHECK (leader_phone IS NULL OR leader_phone ~ '^[0-9+ -]{6,20}$'),
  ADD COLUMN jersey_colors text CHECK (jersey_colors IS NULL OR char_length(jersey_colors) BETWEEN 2 AND 60),
  ADD COLUMN deadline date,
  ADD COLUMN candidate_entry_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(candidate_entry_ids) <= 60),
  ADD COLUMN word_leader_ids uuid[],
  ADD COLUMN word_event_name text,
  ADD COLUMN word_season text;
