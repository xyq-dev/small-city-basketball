-- PM01: fixed player offers require affirmative consent to immutable terms.
CREATE TABLE player_market_packs (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACTIVE','CANCELLED')),
  members jsonb NOT NULL CHECK (jsonb_typeof(members)='array' AND jsonb_array_length(members) BETWEEN 2 AND 5),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX player_market_pack_owner ON player_market_packs(owner_id) WHERE status<>'CANCELLED';
CREATE INDEX player_market_pack_members ON player_market_packs USING gin(members jsonb_path_ops) WHERE status<>'CANCELLED';
CREATE INDEX player_market_pack_active ON player_market_packs(updated_at DESC,id) WHERE status='ACTIVE';

CREATE FUNCTION pm01_pack_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  item jsonb;
  previous jsonb;
  participant uuid;
  confirmed integer := 0;
  changed integer := 0;
  participants uuid[] := '{}';
BEGIN
  IF TG_OP='DELETE' OR
     (TG_OP='INSERT' AND (NEW.status<>'OPEN' OR NEW.version<>1)) OR
     (TG_OP='UPDATE' AND (OLD.status='CANCELLED' OR NEW.version<>OLD.version+1 OR
       (NEW.id,NEW.owner_id,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.owner_id,OLD.created_at))) THEN
    RAISE EXCEPTION 'Invalid pack transition' USING ERRCODE='23514';
  END IF;
  -- Participants and restore isolation must be able to withdraw stale offers.
  IF NEW.status='CANCELLED' AND NEW.members IS NOT DISTINCT FROM OLD.members THEN RETURN NEW; END IF;
  IF NEW.status='CANCELLED' OR
     (TG_OP='UPDATE' AND (OLD.status<>'OPEN' OR jsonb_array_length(OLD.members)<>jsonb_array_length(NEW.members))) THEN
    RAISE EXCEPTION 'Invalid pack withdrawal or membership' USING ERRCODE='23514';
  END IF;
  FOR i IN 0..jsonb_array_length(NEW.members)-1 LOOP
    item := NEW.members->i;
    SELECT p.user_id INTO participant FROM booking_profiles p JOIN users u ON u.id=p.user_id
    WHERE p.id=(item->>'profileId')::uuid AND p.status='APPROVED' AND u.status='ACTIVE'
      AND item->'profileVersion'=to_jsonb(p.version)
      AND (item->>'serviceFen')::integer BETWEEN 1 AND p.price_fen
      AND item=jsonb_build_object('profileId',p.id,'profileVersion',p.version,
        'serviceFen',(item->>'serviceFen')::integer,'approved',(item->>'approved')::boolean)
      AND jsonb_typeof(item->'approved')='boolean' FOR SHARE OF p,u;
    IF NOT FOUND OR participant=ANY(participants) OR
       (participant=NEW.owner_id AND NOT (item->>'approved')::boolean) THEN
      RAISE EXCEPTION 'Invalid pack offer' USING ERRCODE='23514';
    END IF;
    participants := array_append(participants,participant);
    IF (item->>'approved')::boolean THEN confirmed := confirmed+1; END IF;
    IF TG_OP='UPDATE' THEN
      previous := OLD.members->i;
      IF item<>previous THEN
        IF item<>jsonb_set(previous,'{approved}','true') THEN
          RAISE EXCEPTION 'Pack offer is immutable' USING ERRCODE='23514';
        END IF;
        changed := changed+1;
      END IF;
    END IF;
  END LOOP;
  IF NOT (NEW.owner_id=ANY(participants)) OR
      (TG_OP='INSERT' AND confirmed<>1) OR (TG_OP='UPDATE' AND changed<>1) OR
      (NEW.status='ACTIVE') IS DISTINCT FROM (confirmed=jsonb_array_length(NEW.members)) THEN
    RAISE EXCEPTION 'Missing pack consent' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER player_market_pack_guard BEFORE INSERT OR UPDATE OR DELETE ON player_market_packs
  FOR EACH ROW EXECUTE FUNCTION pm01_pack_guard();
