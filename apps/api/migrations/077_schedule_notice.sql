-- A notice is a revocable public schedule, never a registration freeze or a scoreable match.
ALTER TABLE organizer_settings ADD COLUMN schedule_notice jsonb
  CHECK (schedule_notice IS NULL OR (
    jsonb_typeof(schedule_notice) = 'object'
    AND schedule_notice ?& ARRAY['publicEventId','teams','rows','slots']
    AND (schedule_notice->>'publicEventId') ~ '^[A-Za-z0-9_-]{43}$'
    AND jsonb_array_length(schedule_notice->'teams') = 32
    AND jsonb_array_length(schedule_notice->'rows') = 48
    AND jsonb_array_length(schedule_notice->'slots') = 8
  ) IS TRUE);
CREATE UNIQUE INDEX organizer_schedule_notice_public_id
  ON organizer_settings ((schedule_notice->>'publicEventId')) WHERE schedule_notice IS NOT NULL;

-- Re-enabling an organization must not silently republish withdrawn public links.
CREATE FUNCTION notice01_disable_organization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE organizer_settings SET schedule_notice=NULL
    WHERE org_id=NEW.id AND schedule_notice IS NOT NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER notice01_disable_organization
  AFTER UPDATE OF status ON organizations
  FOR EACH ROW WHEN (OLD.status='ACTIVE' AND NEW.status<>'ACTIVE')
  EXECUTE FUNCTION notice01_disable_organization();
REVOKE ALL ON FUNCTION notice01_disable_organization() FROM PUBLIC;
