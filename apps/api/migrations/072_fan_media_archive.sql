-- FANUI12. Manual curation is an overlay, not a change of ownership, consent or event access.
ALTER TABLE fan_media_assets
  ADD COLUMN archive_mode text NOT NULL DEFAULT 'auto',
  ADD COLUMN archive_day date,
  ADD COLUMN archive_event_id uuid,
  ADD COLUMN archive_match_id uuid,
  ADD COLUMN archive_name text,
  ADD COLUMN archive_note text NOT NULL DEFAULT '',
  ADD COLUMN archive_tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN media_created_at timestamptz,
  ADD CONSTRAINT fan_archive_scope CHECK (
    (archive_mode IN ('auto','pending') AND archive_day IS NULL AND archive_event_id IS NULL AND archive_match_id IS NULL)
    OR (archive_mode='manual' AND archive_day IS NOT NULL AND isfinite(archive_day)
        AND (archive_match_id IS NULL OR archive_event_id IS NOT NULL))
  ),
  ADD CONSTRAINT fan_archive_metadata CHECK (
    (archive_name IS NULL OR char_length(archive_name) BETWEEN 1 AND 120)
    AND char_length(archive_note) <= 200 AND cardinality(archive_tags) <= 10
  ),
  ADD FOREIGN KEY (org_id, archive_event_id) REFERENCES events(org_id,id),
  ADD FOREIGN KEY (org_id, archive_event_id, archive_match_id) REFERENCES published_matches(org_id,event_id,id);

CREATE INDEX fan_archive_active ON fan_media_assets(org_id,archive_day,uploaded_at DESC,id)
  WHERE trashed_at IS NULL AND purged_at IS NULL AND status <> 'uploading';

-- Dedicated append-only, org-scoped history. Do not broaden access to audit_logs.
CREATE TABLE fan_media_operations (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organizations(id),
  actor_id uuid NOT NULL REFERENCES users(id),
  asset_id uuid NOT NULL REFERENCES fan_media_assets(id),
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 80),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 200),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX fan_media_operations_org ON fan_media_operations(org_id,created_at DESC,id DESC);
