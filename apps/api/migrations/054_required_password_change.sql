-- Neutral for every existing account. Only offline maintenance may require a
-- password change; runtime can consume the marker while changing credentials.
ALTER TABLE users ADD COLUMN password_change_required boolean NOT NULL DEFAULT false;

CREATE FUNCTION auth01_password_change_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_user='scb_runtime' THEN
  IF TG_OP='INSERT' THEN
   IF NEW.password_change_required THEN
    RAISE EXCEPTION 'Password change requirements need maintenance identity' USING ERRCODE='23514';
   END IF;
  ELSIF NEW.password_change_required IS DISTINCT FROM OLD.password_change_required THEN
   IF NEW.password_change_required OR
      NEW.password_hash IS NOT DISTINCT FROM OLD.password_hash OR
      NEW.password_hash !~ '^scrypt[$]131072[$]8[$]1[$][A-Za-z0-9_-]{22}[$][A-Za-z0-9_-]{86}$' OR
      NEW.credential_reset_at IS NULL OR NOT isfinite(NEW.credential_reset_at) OR
      NEW.credential_reset_at<COALESCE(OLD.credential_reset_at,'-infinity'::timestamptz) OR
      NEW.credential_reset_at<statement_timestamp() OR NEW.credential_reset_at>clock_timestamp() THEN
    RAISE EXCEPTION 'Password change requirement needs a fresh credential reset' USING ERRCODE='23514';
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER auth01_password_change_required BEFORE INSERT OR UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION auth01_password_change_guard();
