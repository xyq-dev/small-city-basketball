-- FANUI03. Home uploads no longer require an event.
-- EVENT rows keep their event link. DIRECT rows stay in the receiving organization.
-- 001–063 are unchanged. This file does not move existing COS objects.

ALTER TABLE fan_media_batches ADD COLUMN source text NOT NULL DEFAULT 'EVENT';
ALTER TABLE fan_media_assets ADD COLUMN source text NOT NULL DEFAULT 'EVENT';
ALTER TABLE fan_media_assets ADD COLUMN uploaded_at timestamptz;
ALTER TABLE fan_media_assets ADD COLUMN assigned_event_id uuid;
ALTER TABLE fan_media_assets ADD COLUMN assigned_match_id uuid;
ALTER TABLE fan_media_assets ADD COLUMN assigned_at timestamptz;
ALTER TABLE fan_media_assets ADD COLUMN assigned_by uuid;

UPDATE fan_media_assets
SET uploaded_at = updated_at
WHERE status IN ('pending_review', 'needs_changes', 'accepted', 'adopted')
  AND uploaded_at IS NULL;

ALTER TABLE fan_media_batches DROP CONSTRAINT fan_media_batches_org_id_event_id_fkey;
ALTER TABLE fan_media_assets DROP CONSTRAINT fan_media_assets_org_id_event_id_fkey;
ALTER TABLE fan_media_consents DROP CONSTRAINT fan_media_consents_org_id_event_id_fkey;
ALTER TABLE fan_media_packs DROP CONSTRAINT fan_media_packs_org_id_event_id_fkey;

ALTER TABLE fan_media_batches ALTER COLUMN event_id DROP NOT NULL;
ALTER TABLE fan_media_assets ALTER COLUMN event_id DROP NOT NULL;
ALTER TABLE fan_media_consents ALTER COLUMN event_id DROP NOT NULL;
ALTER TABLE fan_media_packs ALTER COLUMN event_id DROP NOT NULL;

ALTER TABLE fan_media_batches
  ADD CONSTRAINT fan_media_batches_org_fk FOREIGN KEY (org_id) REFERENCES organizations(id),
  ADD CONSTRAINT fan_media_batches_event_fk FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  ADD CONSTRAINT fan_media_batches_source CHECK (
    source IN ('DIRECT', 'EVENT')
    AND (
      (source = 'EVENT' AND event_id IS NOT NULL)
      OR (
        source = 'DIRECT'
        AND event_id IS NULL
        AND match_id IS NULL
        AND public_event_id IS NULL
        AND public_match_id IS NULL
      )
    )
  );

ALTER TABLE fan_media_assets
  ADD CONSTRAINT fan_media_assets_org_fk FOREIGN KEY (org_id) REFERENCES organizations(id),
  ADD CONSTRAINT fan_media_assets_event_fk FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  ADD CONSTRAINT fan_media_assets_assigned_event_fk FOREIGN KEY (org_id, assigned_event_id) REFERENCES events(org_id, id),
  ADD CONSTRAINT fan_media_assets_assigned_by_fk FOREIGN KEY (assigned_by) REFERENCES users(id),
  ADD CONSTRAINT fan_media_assets_source CHECK (
    source IN ('DIRECT', 'EVENT')
    AND (
      (source = 'EVENT' AND event_id IS NOT NULL)
      OR (source = 'DIRECT' AND event_id IS NULL AND match_id IS NULL)
    )
  ),
  ADD CONSTRAINT fan_media_assets_uploaded CHECK (
    (
      status IN ('pending_review', 'needs_changes', 'accepted', 'adopted')
      AND uploaded_at IS NOT NULL
    )
    OR status IN ('uploading', 'rejected', 'withdrawn')
  ),
  ADD CONSTRAINT fan_media_assets_assignment CHECK (
    (
      assigned_event_id IS NULL
      AND assigned_match_id IS NULL
      AND assigned_at IS NULL
      AND assigned_by IS NULL
    )
    OR (
      source = 'DIRECT'
      AND assigned_event_id IS NOT NULL
      AND assigned_at IS NOT NULL
      AND assigned_by IS NOT NULL
    )
  );

ALTER TABLE fan_media_consents
  ADD CONSTRAINT fan_media_consents_org_fk FOREIGN KEY (org_id) REFERENCES organizations(id),
  ADD CONSTRAINT fan_media_consents_event_fk FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id);

ALTER TABLE fan_media_packs
  ADD CONSTRAINT fan_media_packs_event_fk FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id);

CREATE INDEX fan_media_assets_uploaded ON fan_media_assets (org_id, uploaded_at DESC, id DESC)
  WHERE uploaded_at IS NOT NULL AND purged_at IS NULL;
CREATE INDEX fan_media_assets_source ON fan_media_assets (org_id, source, uploaded_at DESC);

CREATE OR REPLACE FUNCTION fan_media_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.event_id IS DISTINCT FROM OLD.event_id
    OR NEW.match_id IS DISTINCT FROM OLD.match_id
    OR NEW.contributor_id IS DISTINCT FROM OLD.contributor_id
    OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
    OR NEW.client_asset_id IS DISTINCT FROM OLD.client_asset_id
    OR NEW.kind IS DISTINCT FROM OLD.kind
    OR NEW.source IS DISTINCT FROM OLD.source
    OR (OLD.uploaded_at IS NOT NULL AND NEW.uploaded_at IS DISTINCT FROM OLD.uploaded_at)
  ) THEN
    RAISE EXCEPTION 'fan media identity is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE fan_media_intake (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  org_id uuid REFERENCES organizations(id),
  auto_when_single_org boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users(id),
  CONSTRAINT fan_media_intake_choice CHECK (org_id IS NULL OR auto_when_single_org = false)
);

INSERT INTO fan_media_intake(singleton, auto_when_single_org) VALUES (true, false);
