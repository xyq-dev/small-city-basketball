-- A single mini program owns this identity namespace. The runtime cannot switch its AppID.
CREATE TABLE wechat_app_credentials (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  app_id text NOT NULL CHECK (app_id ~ '^wx[a-fA-F0-9]{16}$'),
  version integer NOT NULL CHECK (version > 0),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) BETWEEN 16 AND 256),
  nonce bytea NOT NULL CHECK (octet_length(nonce) = 12),
  tag bytea NOT NULL CHECK (octet_length(tag) = 16),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
