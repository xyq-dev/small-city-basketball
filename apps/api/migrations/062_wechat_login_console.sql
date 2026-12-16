-- Only published text becomes public. Versions are unique and history is append-only.
CREATE TABLE wechat_policy_publications (
  version text PRIMARY KEY CHECK (version ~ '^[A-Za-z0-9._-]{1,80}$'),
  digest char(64) NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  policy jsonb NOT NULL CHECK (jsonb_typeof(policy)='object' AND policy->>'version'=version),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE wechat_login_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  draft jsonb CHECK (jsonb_typeof(draft)='object'),
  published_version text REFERENCES wechat_policy_publications(version),
  wechat_login boolean NOT NULL DEFAULT false,
  auto_register boolean NOT NULL DEFAULT false,
  mobile_only boolean NOT NULL DEFAULT false,
  checked_version integer CHECK (checked_version > 0),
  checked_at timestamptz,
  check_status text CHECK (check_status IN ('OK','REJECTED','UNAVAILABLE')),
  CHECK (NOT auto_register OR wechat_login),
  CHECK (NOT wechat_login OR (mobile_only AND published_version IS NOT NULL)),
  CHECK ((checked_at IS NULL) = (checked_version IS NULL) AND (checked_at IS NULL) = (check_status IS NULL))
);
INSERT INTO wechat_login_settings(singleton) VALUES(true);
