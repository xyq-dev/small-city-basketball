-- A self-created club confers no organization, official team, or event privilege.
-- The optional official pair is only a shortcut; re-check the manager grant on every read.
CREATE TABLE clubs (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id),
  client_request_id uuid NOT NULL,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  name text NOT NULL CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 20),
  region text NOT NULL DEFAULT '' CHECK (region = btrim(region) AND char_length(region) <= 24),
  tone text NOT NULL DEFAULT 'navy' CHECK (tone IN ('navy','green','red')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  official_org_id uuid,
  official_team_id uuid,
  invite_hash text UNIQUE CHECK (invite_hash ~ '^[0-9a-f]{64}$'),
  invite_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(owner_id,client_request_id),
  FOREIGN KEY (official_org_id,official_team_id) REFERENCES teams(org_id,id) MATCH FULL,
  CHECK ((invite_hash IS NULL) = (invite_expires_at IS NULL))
);

-- An approved application is the membership. The captain is implicit in clubs.owner_id.
-- Keep terminal applications so a delayed request cannot recreate an old membership.
CREATE TABLE club_applications (
  id uuid PRIMARY KEY,
  club_id uuid NOT NULL REFERENCES clubs(id),
  user_id uuid NOT NULL REFERENCES users(id),
  member_name text NOT NULL CHECK (member_name = btrim(member_name) AND char_length(member_name) BETWEEN 1 AND 16),
  client_request_id uuid NOT NULL,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN','REMOVED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_at timestamptz,
  CHECK ((decided_at IS NULL) = (status = 'PENDING')),
  UNIQUE(user_id,client_request_id)
);
CREATE UNIQUE INDEX club_active_application ON club_applications(club_id,user_id)
  WHERE status IN ('PENDING','APPROVED');
CREATE INDEX club_review_queue ON club_applications(club_id,status,created_at,id);
CREATE INDEX club_my_progress ON club_applications(user_id,club_id,created_at DESC,id DESC);
