-- Optional personal display choices, independent of legal roster identities and photos.
CREATE TABLE user_display_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  nickname text CHECK (nickname = btrim(nickname) AND char_length(nickname) BETWEEN 1 AND 16),
  avatar_jpeg bytea CHECK (octet_length(avatar_jpeg) BETWEEN 1 AND 262144),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
