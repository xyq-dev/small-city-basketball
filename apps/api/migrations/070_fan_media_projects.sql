-- FANUI08. Personal shot lists reference existing originals, never a licence or a copied object.
CREATE TABLE fan_media_projects (
  org_id uuid NOT NULL,
  user_id uuid NOT NULL,
  id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  shots jsonb NOT NULL CHECK (jsonb_typeof(shots) = 'array' AND jsonb_array_length(shots) <= 100),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (org_id, user_id, id),
  FOREIGN KEY (org_id, user_id) REFERENCES organization_memberships(org_id, user_id)
);

CREATE INDEX fan_media_projects_by_owner ON fan_media_projects(org_id, user_id, updated_at DESC, id);
