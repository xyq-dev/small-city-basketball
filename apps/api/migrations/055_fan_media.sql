-- Fan submissions stay outside staff match_media and the 8 MiB media_files quota.
-- Originals are private COS objects. Runtime cannot delete rows; cleanup marks purged_at.

CREATE TABLE fan_media_settings (
  org_id uuid PRIMARY KEY REFERENCES organizations(id),
  image_max_bytes integer NOT NULL,
  video_max_bytes bigint NOT NULL,
  max_files_per_batch integer NOT NULL,
  org_quota_bytes bigint NOT NULL,
  retention_days integer NOT NULL,
  promo_days integer NOT NULL,
  commercial_days integer NOT NULL,
  terms_version text NOT NULL,
  terms_promo text NOT NULL,
  terms_commercial text NOT NULL,
  updated_at timestamptz NOT NULL,
  updated_by uuid NOT NULL REFERENCES users(id),
  CONSTRAINT fan_media_settings_bounds CHECK (
    image_max_bytes BETWEEN 1024 AND 20971520
    AND video_max_bytes BETWEEN 1048576 AND 2147483648
    AND max_files_per_batch BETWEEN 1 AND 30
    AND org_quota_bytes BETWEEN 1048576 AND 2199023255552
    AND retention_days BETWEEN 7 AND 3650
    AND promo_days BETWEEN 1 AND 3650
    AND commercial_days BETWEEN 1 AND 3650
    AND char_length(terms_version) BETWEEN 1 AND 40
    AND char_length(terms_promo) BETWEEN 1 AND 500
    AND char_length(terms_commercial) BETWEEN 1 AND 500
  )
);

CREATE TABLE fan_media_batches (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  event_id uuid NOT NULL,
  match_id uuid,
  contributor_id uuid NOT NULL REFERENCES users(id),
  client_batch_id uuid NOT NULL,
  display_name text NOT NULL,
  note text NOT NULL DEFAULT '',
  captured_at timestamptz,
  home_team_name text,
  away_team_name text,
  public_event_id text,
  public_match_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CONSTRAINT fan_media_batches_names CHECK (
    char_length(display_name) BETWEEN 1 AND 40
    AND char_length(note) <= 200
    AND (public_event_id IS NULL OR public_event_id ~ '^[A-Za-z0-9_-]{43}$')
    AND (public_match_id IS NULL OR public_match_id ~ '^[A-Za-z0-9_-]{43}$')
  )
);

CREATE UNIQUE INDEX fan_media_batches_client ON fan_media_batches(contributor_id, client_batch_id);
CREATE INDEX fan_media_batches_event ON fan_media_batches(org_id, event_id, created_at DESC);

CREATE TABLE fan_media_assets (
  id uuid PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES fan_media_batches(id),
  org_id uuid NOT NULL,
  event_id uuid NOT NULL,
  match_id uuid,
  contributor_id uuid NOT NULL REFERENCES users(id),
  client_asset_id uuid NOT NULL,
  kind text NOT NULL,
  category text NOT NULL,
  filename text NOT NULL,
  content_type text,
  byte_length bigint NOT NULL,
  sha256 text,
  width integer,
  height integer,
  duration_ms integer,
  orientation text NOT NULL DEFAULT 'unknown',
  highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  caption text NOT NULL DEFAULT '',
  minor_depicted boolean NOT NULL DEFAULT false,
  identifiable_people boolean NOT NULL DEFAULT false,
  credit_name text NOT NULL,
  people_clearance text NOT NULL,
  status text NOT NULL,
  review_note text NOT NULL DEFAULT '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  cos_bucket text,
  cos_region text,
  cos_key text,
  upload_id text,
  bytes_received bigint NOT NULL DEFAULT 0,
  purged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CONSTRAINT fan_media_assets_kind CHECK (kind IN ('image', 'video')),
  CONSTRAINT fan_media_assets_category CHECK (
    category IN ('goal', 'drive', 'three', 'dunk', 'defense', 'cheer', 'bts', 'team_photo', 'award', 'other')
  ),
  CONSTRAINT fan_media_assets_status CHECK (
    status IN ('uploading', 'pending_review', 'needs_changes', 'accepted', 'rejected', 'adopted', 'withdrawn')
  ),
  CONSTRAINT fan_media_assets_clearance CHECK (
    people_clearance IN ('not_required', 'pending', 'cleared', 'blocked')
  ),
  CONSTRAINT fan_media_assets_orientation CHECK (orientation IN ('landscape', 'portrait', 'square', 'unknown')),
  CONSTRAINT fan_media_assets_shape CHECK (
    byte_length > 0
    AND bytes_received >= 0
    AND (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$')
    AND char_length(filename) BETWEEN 1 AND 120
    AND char_length(caption) <= 200
    AND char_length(credit_name) BETWEEN 1 AND 40
    AND char_length(review_note) <= 200
  )
);

CREATE UNIQUE INDEX fan_media_assets_client ON fan_media_assets(contributor_id, client_asset_id);
CREATE UNIQUE INDEX fan_media_assets_digest ON fan_media_assets(org_id, sha256)
  WHERE sha256 IS NOT NULL AND status IN ('pending_review', 'needs_changes', 'accepted', 'adopted');
CREATE INDEX fan_media_assets_event ON fan_media_assets(org_id, event_id, status, created_at DESC);
CREATE INDEX fan_media_assets_owner ON fan_media_assets(contributor_id, created_at DESC);

CREATE FUNCTION fan_media_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.event_id IS DISTINCT FROM OLD.event_id
    OR NEW.match_id IS DISTINCT FROM OLD.match_id
    OR NEW.contributor_id IS DISTINCT FROM OLD.contributor_id
    OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
    OR NEW.client_asset_id IS DISTINCT FROM OLD.client_asset_id
    OR NEW.kind IS DISTINCT FROM OLD.kind
  ) THEN
    RAISE EXCEPTION 'fan media identity is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER fan_media_assets_guard BEFORE UPDATE ON fan_media_assets
  FOR EACH ROW EXECUTE FUNCTION fan_media_guard();

CREATE TABLE fan_media_parts (
  id uuid PRIMARY KEY,
  asset_id uuid NOT NULL REFERENCES fan_media_assets(id),
  part_number integer NOT NULL,
  sha256 text NOT NULL,
  byte_length integer NOT NULL,
  etag text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fan_media_parts_shape CHECK (
    part_number BETWEEN 1 AND 10000
    AND byte_length BETWEEN 1 AND 5242880
    AND sha256 ~ '^[0-9a-f]{64}$'
    AND char_length(etag) BETWEEN 1 AND 128
  ),
  UNIQUE (asset_id, part_number)
);

CREATE TABLE fan_media_consents (
  id uuid PRIMARY KEY,
  asset_id uuid NOT NULL REFERENCES fan_media_assets(id),
  contributor_id uuid NOT NULL REFERENCES users(id),
  org_id uuid NOT NULL,
  event_id uuid NOT NULL,
  purpose text NOT NULL,
  brand text NOT NULL DEFAULT '',
  channels jsonb NOT NULL DEFAULT '[]'::jsonb,
  terms_version text NOT NULL,
  granted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  withdrawn_at timestamptz,
  withdrawn_by uuid,
  status text NOT NULL,
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CONSTRAINT fan_media_consents_purpose CHECK (purpose IN ('promo', 'commercial')),
  CONSTRAINT fan_media_consents_status CHECK (status IN ('active', 'withdrawn', 'expired')),
  UNIQUE (asset_id, purpose)
);

CREATE INDEX fan_media_consents_org ON fan_media_consents(org_id, status, expires_at);

CREATE TABLE fan_media_reviews (
  id uuid PRIMARY KEY,
  asset_id uuid NOT NULL REFERENCES fan_media_assets(id),
  org_id uuid NOT NULL REFERENCES organizations(id),
  actor_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fan_media_reviews_action CHECK (
    action IN ('approve', 'return', 'reject', 'adopt', 'clear_people', 'block_people', 'withdraw', 'duplicate')
  )
);

CREATE INDEX fan_media_reviews_asset ON fan_media_reviews(asset_id, created_at);

CREATE TABLE fan_media_packs (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations(id),
  event_id uuid NOT NULL,
  name text NOT NULL,
  purpose text NOT NULL,
  brand text NOT NULL DEFAULT '',
  channels jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  manifest jsonb,
  export_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  CONSTRAINT fan_media_packs_purpose CHECK (purpose IN ('promo', 'commercial')),
  CONSTRAINT fan_media_packs_status CHECK (status IN ('draft', 'exporting', 'ready', 'failed')),
  CONSTRAINT fan_media_packs_name CHECK (char_length(name) BETWEEN 1 AND 40)
);

CREATE TABLE fan_media_pack_items (
  pack_id uuid NOT NULL REFERENCES fan_media_packs(id),
  asset_id uuid NOT NULL REFERENCES fan_media_assets(id),
  excluded_reason text NOT NULL DEFAULT '',
  PRIMARY KEY (pack_id, asset_id)
);

CREATE TABLE fan_media_downloads (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations(id),
  asset_id uuid REFERENCES fan_media_assets(id),
  pack_id uuid REFERENCES fan_media_packs(id),
  actor_id uuid NOT NULL REFERENCES users(id),
  purpose text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fan_media_downloads_purpose CHECK (purpose IN ('promo', 'commercial', 'owner')),
  CONSTRAINT fan_media_downloads_target CHECK (asset_id IS NOT NULL OR pack_id IS NOT NULL)
);

CREATE INDEX fan_media_downloads_asset ON fan_media_downloads(asset_id, created_at DESC);

CREATE TABLE fan_media_withdrawals (
  id uuid PRIMARY KEY,
  asset_id uuid NOT NULL REFERENCES fan_media_assets(id),
  consent_id uuid NOT NULL REFERENCES fan_media_consents(id),
  contributor_id uuid NOT NULL REFERENCES users(id),
  org_id uuid NOT NULL REFERENCES organizations(id),
  purpose text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL,
  resolution text NOT NULL DEFAULT '',
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT fan_media_withdrawals_purpose CHECK (purpose IN ('promo', 'commercial')),
  CONSTRAINT fan_media_withdrawals_status CHECK (status IN ('open', 'paused', 'resolved'))
);

CREATE INDEX fan_media_withdrawals_org ON fan_media_withdrawals(org_id, status, created_at DESC);
