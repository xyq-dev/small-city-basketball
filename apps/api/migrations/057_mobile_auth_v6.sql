-- WXAUTH06: mobile-only principals have no password or email. Existing
-- password-backed accounts, including disabled maintenance actors, are unchanged.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_mobile_credential_pair CHECK (
  (email IS NOT NULL AND password_hash IS NOT NULL) OR
  (email IS NULL AND password_hash IS NULL AND login_name IS NULL
    AND email_verified_at IS NULL AND NOT password_change_required)
);

-- The runtime may not convert legacy password accounts to mobile-only or add
-- email/password to a mobile-only participant. It must retain the existing
-- credential model; any future model migration requires a reviewed migration.
CREATE FUNCTION wxauth06_user_credential_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user='scb_runtime' AND ((OLD.email IS NULL) IS DISTINCT FROM (NEW.email IS NULL)) THEN
    RAISE EXCEPTION 'Account credential model cannot be changed by runtime' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER mobile_user_credential_guard BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION wxauth06_user_credential_guard();

-- A persistent fingerprint prevents accidentally rotating the keyed phone
-- namespace and thereby bypassing the global uniqueness/ownership fence.
CREATE TABLE mobile_auth_configuration (
  singleton boolean PRIMARY KEY CHECK (singleton),
  phone_key_id char(64) NOT NULL CHECK (phone_key_id ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER mobile_auth_configuration_immutable BEFORE UPDATE OR DELETE ON mobile_auth_configuration
FOR EACH ROW EXECUTE FUNCTION p05_reject_history_mutation();

-- Session ownership is used by one-time, purpose-bound step-up authorization.
ALTER TABLE sessions ADD CONSTRAINT sessions_id_user_unique UNIQUE (id,user_id);

-- A keyed HMAC indexes the canonical phone number without retaining raw numbers.
-- The last four digits are for display on the owner's account security screen only.
CREATE TABLE mobile_phone_identities (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  phone_hash char(64) NOT NULL UNIQUE CHECK (phone_hash ~ '^[0-9a-f]{64}$'),
  phone_last4 char(4) NOT NULL CHECK (phone_last4 ~ '^[0-9]{4}$'),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  CHECK ((status='ACTIVE' AND revoked_at IS NULL) OR (status='REVOKED' AND revoked_at IS NOT NULL))
);
CREATE UNIQUE INDEX mobile_phone_one_active_per_user ON mobile_phone_identities(user_id) WHERE status='ACTIVE';

-- A revoked principal cannot be recycled into another account (including after
-- an SMS provider reassigns a telephone number). Only the owner can reactivate
-- a formerly linked identity after a new proof and a separate step-up.
CREATE FUNCTION wxauth06_phone_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' OR NEW.version<>OLD.version+1 OR
    (to_jsonb(NEW)-ARRAY['status','version','updated_at','revoked_at']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['status','version','updated_at','revoked_at']) OR NEW.status=OLD.status THEN
    RAISE EXCEPTION 'Mobile phone identity ownership is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER mobile_phone_identities_guard BEFORE UPDATE OR DELETE ON mobile_phone_identities
FOR EACH ROW EXECUTE FUNCTION wxauth06_phone_identity_guard();

CREATE TABLE mobile_auth_challenges (
  id uuid PRIMARY KEY,
  method text NOT NULL CHECK (method IN ('WECHAT','PHONE')),
  purpose text NOT NULL CHECK (purpose IN ('LOGIN','BIND','REAUTH')),
  action text CHECK (action IN ('BIND','UNBIND','CLOSE_REQUEST','CLOSE_CANCEL')),
  user_id uuid REFERENCES users(id),
  session_id uuid REFERENCES sessions(id),
  state_hash char(64) NOT NULL UNIQUE CHECK (state_hash ~ '^[0-9a-f]{64}$'),
  phone_hash char(64) CHECK (phone_hash ~ '^[0-9a-f]{64}$'),
  phone_last4 char(4) CHECK (phone_last4 ~ '^[0-9]{4}$'),
  otp_hash char(64) CHECK (otp_hash ~ '^[0-9a-f]{64}$'),
  provider_code_hash char(64) UNIQUE CHECK (provider_code_hash ~ '^[0-9a-f]{64}$'),
  agreement_version text CHECK (agreement_version = btrim(agreement_version) AND char_length(agreement_version) BETWEEN 1 AND 128),
  agreement_digest char(64) CHECK (agreement_digest ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CLAIMED','COMPLETE','FAILED')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (session_id,user_id) REFERENCES sessions(id,user_id),
  CHECK (isfinite(created_at) AND isfinite(expires_at) AND expires_at>created_at AND expires_at<=created_at+interval '10 minutes'),
  CHECK ((purpose='LOGIN' AND user_id IS NULL AND session_id IS NULL AND action IS NULL) OR
    (purpose='BIND' AND user_id IS NOT NULL AND session_id IS NOT NULL AND action IS NULL) OR
    (purpose='REAUTH' AND user_id IS NOT NULL AND session_id IS NOT NULL AND action IS NOT NULL)),
  CHECK ((agreement_version IS NULL)=(agreement_digest IS NULL)),
  CHECK ((method='PHONE' AND phone_hash IS NOT NULL AND phone_last4 IS NOT NULL AND otp_hash IS NOT NULL AND provider_code_hash IS NULL) OR
    (method='WECHAT' AND phone_hash IS NULL AND phone_last4 IS NULL AND otp_hash IS NULL
      AND attempts<=1 AND ((status IN ('CLAIMED','COMPLETE') AND provider_code_hash IS NOT NULL AND attempts=1) OR status IN ('PENDING','FAILED')))),
  CHECK (status<>'PENDING' OR (provider_code_hash IS NULL AND attempts<5)),
  CHECK (status NOT IN ('CLAIMED','COMPLETE') OR attempts>0)
);
CREATE INDEX mobile_auth_challenges_expiry ON mobile_auth_challenges(expires_at);
CREATE FUNCTION wxauth06_challenge_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF current_user='scb_runtime' AND OLD.expires_at>clock_timestamp()-interval '10 minutes' THEN
      RAISE EXCEPTION 'Current mobile authentication attempts cannot be deleted' USING ERRCODE='23514';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'PENDING' OR NEW.attempts<>0 OR NEW.provider_code_hash IS NOT NULL THEN
      RAISE EXCEPTION 'Mobile authentication attempt must start pending' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW)-ARRAY['status','attempts','provider_code_hash']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['status','attempts','provider_code_hash']) OR
    NOT (
      (OLD.method='PHONE' AND OLD.status='PENDING' AND NEW.provider_code_hash IS NULL AND
        ((NEW.status='PENDING' AND NEW.attempts=OLD.attempts+1) OR
         (NEW.status='CLAIMED' AND NEW.attempts=OLD.attempts+1) OR
         (NEW.status='FAILED' AND NEW.attempts IN (OLD.attempts,OLD.attempts+1)))) OR
      (OLD.method='PHONE' AND OLD.status='CLAIMED' AND NEW.status IN ('COMPLETE','FAILED')
         AND NEW.provider_code_hash IS NULL AND NEW.attempts=OLD.attempts) OR
      (OLD.method='WECHAT' AND
        ((OLD.status='PENDING' AND NEW.status='CLAIMED' AND NEW.provider_code_hash IS NOT NULL AND NEW.attempts=1) OR
         (OLD.status='PENDING' AND NEW.status='FAILED' AND NEW.provider_code_hash IS NULL AND NEW.attempts=0) OR
         (OLD.status='CLAIMED' AND NEW.status IN ('COMPLETE','FAILED') AND NEW.provider_code_hash=OLD.provider_code_hash AND NEW.attempts=OLD.attempts)))
    ) THEN
    RAISE EXCEPTION 'Mobile authentication challenges are immutable, single-use receipts' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER mobile_auth_challenges_guard BEFORE INSERT OR UPDATE OR DELETE ON mobile_auth_challenges
FOR EACH ROW EXECUTE FUNCTION wxauth06_challenge_guard();

-- Audit acceptance by the exact canonical policy digest, never a client boolean
-- alone. A new policy digest/version requires new acceptance. No raw phone or
-- IP address is recorded by this receipt.
CREATE TABLE mobile_policy_consents (
  user_id uuid NOT NULL REFERENCES users(id),
  version text NOT NULL CHECK (version=btrim(version) AND char_length(version) BETWEEN 1 AND 128),
  digest char(64) NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  method text NOT NULL CHECK (method IN ('WECHAT','PHONE')),
  agreed_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK (isfinite(agreed_at)),
  PRIMARY KEY(user_id,version,digest)
);
CREATE TRIGGER mobile_policy_consents_immutable BEFORE UPDATE OR DELETE ON mobile_policy_consents
FOR EACH ROW EXECUTE FUNCTION p05_reject_history_mutation();

-- Authorization is bound to the existing session, action, active identity and
-- identity version. The application checks the current credential on consumption.
CREATE TABLE mobile_reauth_tokens (
  token_hash char(64) PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid NOT NULL REFERENCES users(id),
  session_id uuid NOT NULL REFERENCES sessions(id),
  action text NOT NULL CHECK (action IN ('BIND','UNBIND','CLOSE_REQUEST','CLOSE_CANCEL')),
  method text NOT NULL CHECK (method IN ('WECHAT','PHONE')),
  credential_id uuid NOT NULL,
  credential_version integer NOT NULL CHECK (credential_version>0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  FOREIGN KEY (session_id,user_id) REFERENCES sessions(id,user_id),
  CHECK (isfinite(created_at) AND isfinite(expires_at) AND expires_at>created_at AND expires_at<=created_at+interval '5 minutes'),
  CHECK (consumed_at IS NULL OR (isfinite(consumed_at) AND consumed_at>=created_at))
);
CREATE INDEX mobile_reauth_tokens_expiry ON mobile_reauth_tokens(expires_at);
CREATE INDEX mobile_reauth_tokens_by_user ON mobile_reauth_tokens(user_id);
CREATE FUNCTION wxauth06_reauth_token_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF current_user='scb_runtime' AND OLD.expires_at>clock_timestamp()-interval '10 minutes' THEN
      RAISE EXCEPTION 'Current mobile step-up receipts cannot be deleted' USING ERRCODE='23514';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.consumed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Mobile step-up must start unconsumed' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.consumed_at IS NOT NULL OR NEW.consumed_at IS NULL OR
    (to_jsonb(NEW)-'consumed_at') IS DISTINCT FROM (to_jsonb(OLD)-'consumed_at') THEN
    RAISE EXCEPTION 'Mobile step-up receipts can be consumed only once' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER mobile_reauth_tokens_guard BEFORE INSERT OR UPDATE OR DELETE ON mobile_reauth_tokens
FOR EACH ROW EXECUTE FUNCTION wxauth06_reauth_token_guard();
