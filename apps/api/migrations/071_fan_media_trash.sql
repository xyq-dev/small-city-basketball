-- FANUI12. Moderation and consent stay independent of trash and restore.
-- An irreversible purge claim must commit before any COS deletion.
ALTER TABLE fan_media_assets
  ADD COLUMN trashed_at timestamptz,
  ADD COLUMN trashed_by uuid REFERENCES users(id),
  ADD COLUMN trash_reason text,
  ADD COLUMN purge_requested_at timestamptz,
  ADD COLUMN purge_requested_by uuid REFERENCES users(id),
  ADD COLUMN purge_retry_at timestamptz,
  ADD CONSTRAINT fan_media_trash_state CHECK (
    (trashed_at IS NULL AND trashed_by IS NULL AND trash_reason IS NULL
      AND purge_requested_at IS NULL AND purge_requested_by IS NULL AND purge_retry_at IS NULL)
    OR (trashed_at IS NOT NULL AND trashed_by IS NOT NULL AND status <> 'uploading'
      AND trash_reason IS NOT NULL AND char_length(trash_reason) BETWEEN 1 AND 200
      AND (purge_requested_at IS NOT NULL OR
        (purge_requested_by IS NULL AND purge_retry_at IS NULL AND purged_at IS NULL)))
  );

CREATE INDEX fan_media_trash_org ON fan_media_assets (org_id, trashed_at DESC, id DESC)
  WHERE trashed_at IS NOT NULL AND purged_at IS NULL;
CREATE INDEX fan_media_trash_due ON fan_media_assets (trashed_at)
  WHERE trashed_at IS NOT NULL AND purged_at IS NULL;
CREATE INDEX fan_media_protected_shots ON fan_media_projects USING gin (shots jsonb_path_ops);
CREATE INDEX fan_media_protected_pack ON fan_media_pack_items(asset_id) WHERE excluded_reason = '';
