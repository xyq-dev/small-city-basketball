-- A NULL version keeps the avatar private, including all existing memberships.
-- The captain belongs to the club itself. Rejoining creates a fresh application.
ALTER TABLE clubs
  ADD COLUMN avatar_profile_version integer CHECK (avatar_profile_version > 0),
  ADD COLUMN avatar_revision integer NOT NULL DEFAULT 0 CHECK (avatar_revision >= 0);

ALTER TABLE club_applications
  ADD COLUMN avatar_profile_version integer CHECK (avatar_profile_version > 0),
  ADD COLUMN avatar_revision integer NOT NULL DEFAULT 0 CHECK (avatar_revision >= 0);

-- Store only one bounded thumbnail per profile, never a copy of a roster portrait.
ALTER TABLE user_display_profiles
  ADD COLUMN club_avatar_jpeg bytea CHECK (octet_length(club_avatar_jpeg) BETWEEN 1 AND 8192);
