-- LIVEWX01. A public homepage is not a verification of a live relay.
CREATE TABLE event_channel_profiles (
  org_id uuid NOT NULL,
  event_id uuid NOT NULL,
  name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 40),
  finder_user_name text NOT NULL CHECK(finder_user_name ~ '^sph[A-Za-z0-9]{5,64}$'),
  enabled boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK(version > 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (org_id, event_id),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id)
);

-- Existing E01 accounts remain organization-scoped. New match credentials are
-- immutable, replaced by revoking the previous record in the same transaction.
ALTER TABLE live_channel_accounts
  ADD COLUMN event_id uuid,
  ADD COLUMN match_id uuid,
  ADD CONSTRAINT channel_scope CHECK (
    (event_id IS NULL AND match_id IS NULL) OR
    (event_id IS NOT NULL AND match_id IS NOT NULL AND platform='WECHAT_CHANNELS')
  ),
  ADD FOREIGN KEY (org_id, event_id, match_id) REFERENCES published_matches(org_id, event_id, id);

CREATE UNIQUE INDEX one_active_match_channel ON live_channel_accounts(org_id, event_id, match_id)
  WHERE match_id IS NOT NULL AND revoked_at IS NULL;
