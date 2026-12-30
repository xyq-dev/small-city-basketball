-- YUWANG02: backward-compatible official fixed schedule metadata, optional per-event jersey range policy,
-- and generalized group-stage + cross-group play-in advancement (GROUP_PLAYIN_TOP16).
-- Existing events default to jersey_policy_enabled=false and advancement_mode='DIRECT_TOP2'.

ALTER TABLE event_rulesets ADD COLUMN jersey_policy_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE event_rulesets ADD COLUMN foreign_jersey_min integer CHECK (foreign_jersey_min IS NULL OR foreign_jersey_min BETWEEN 0 AND 99);
ALTER TABLE event_rulesets ADD COLUMN foreign_jersey_max integer CHECK (foreign_jersey_max IS NULL OR foreign_jersey_max BETWEEN 0 AND 99);
ALTER TABLE event_rulesets ADD COLUMN local_jersey_min integer CHECK (local_jersey_min IS NULL OR local_jersey_min BETWEEN 0 AND 99);
ALTER TABLE event_rulesets ADD COLUMN local_jersey_max integer CHECK (local_jersey_max IS NULL OR local_jersey_max BETWEEN 0 AND 99);
ALTER TABLE event_rulesets ADD CONSTRAINT event_rulesets_jersey_policy_check CHECK (
  (NOT jersey_policy_enabled AND foreign_jersey_min IS NULL AND foreign_jersey_max IS NULL AND local_jersey_min IS NULL AND local_jersey_max IS NULL) OR
  (jersey_policy_enabled AND foreign_jersey_min IS NOT NULL AND foreign_jersey_max IS NOT NULL AND local_jersey_min IS NOT NULL AND local_jersey_max IS NOT NULL
    AND foreign_jersey_min <= foreign_jersey_max AND local_jersey_min <= local_jersey_max
    AND (foreign_jersey_max < local_jersey_min OR local_jersey_max < foreign_jersey_min))
);

ALTER TABLE entry_roster_players ADD COLUMN player_kind text NOT NULL DEFAULT 'LOCAL' CHECK (player_kind IN ('LOCAL', 'FOREIGN'));

ALTER TABLE schedule_fixtures ADD COLUMN official_order integer CHECK (official_order IS NULL OR official_order BETWEEN 1 AND 999);

ALTER TABLE published_matches ADD COLUMN official_order integer CHECK (official_order IS NULL OR official_order BETWEEN 1 AND 999);
ALTER TABLE published_matches ADD COLUMN actual_started_at timestamptz CHECK (actual_started_at IS NULL OR isfinite(actual_started_at));
ALTER TABLE published_matches ADD COLUMN actual_ended_at timestamptz CHECK (actual_ended_at IS NULL OR isfinite(actual_ended_at));

ALTER TABLE organizer_settings ADD COLUMN advancement_mode text NOT NULL DEFAULT 'DIRECT_TOP2' CHECK (advancement_mode IN ('DIRECT_TOP2', 'GROUP_PLAYIN_TOP16'));
ALTER TABLE organizer_settings ADD COLUMN short_gap_confirmed boolean NOT NULL DEFAULT false;
ALTER TABLE organizer_settings ADD COLUMN short_gap_reason text CHECK (short_gap_reason IS NULL OR (short_gap_reason = btrim(short_gap_reason) AND char_length(short_gap_reason) BETWEEN 4 AND 500));
ALTER TABLE organizer_settings ADD COLUMN short_gap_confirmed_by uuid REFERENCES users(id);
ALTER TABLE organizer_settings ADD COLUMN short_gap_confirmed_at timestamptz CHECK (short_gap_confirmed_at IS NULL OR isfinite(short_gap_confirmed_at));

-- Placeholder play-in schedule slots (e.g. A2 vs C3) stored apart from real teams/entries until resolved.
CREATE TABLE event_playin_slots (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL,
  event_id uuid NOT NULL,
  slot_code text NOT NULL CHECK (slot_code ~ '^P0[1-8]$'),
  position_no integer NOT NULL CHECK (position_no BETWEEN 1 AND 8),
  official_order integer CHECK (official_order IS NULL OR official_order BETWEEN 1 AND 999),
  home_group_key text NOT NULL CHECK (home_group_key ~ '^[A-H]$'),
  home_group_rank integer NOT NULL CHECK (home_group_rank BETWEEN 1 AND 4),
  away_group_key text NOT NULL CHECK (away_group_key ~ '^[A-H]$'),
  away_group_rank integer NOT NULL CHECK (away_group_rank BETWEEN 1 AND 4),
  court_id uuid NOT NULL,
  starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
  ends_at timestamptz NOT NULL CHECK (isfinite(ends_at) AND ends_at > starts_at),
  resolved_match_id uuid,
  resolved_at timestamptz CHECK (resolved_at IS NULL OR isfinite(resolved_at)),
  resolved_by uuid REFERENCES users(id),
  source_hash char(64) CHECK (source_hash IS NULL OR source_hash ~ '^[0-9a-f]{64}$'),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (org_id, event_id, slot_code),
  UNIQUE (org_id, event_id, position_no),
  UNIQUE (org_id, event_id, home_group_key, home_group_rank),
  UNIQUE (org_id, event_id, away_group_key, away_group_rank),
  CHECK (home_group_key <> away_group_key),
  CHECK ((resolved_match_id IS NULL) = (resolved_at IS NULL)),
  FOREIGN KEY (org_id, event_id) REFERENCES events(org_id, id),
  FOREIGN KEY (org_id, court_id) REFERENCES courts(org_id, id),
  FOREIGN KEY (org_id, event_id, resolved_match_id) REFERENCES published_matches(org_id, event_id, id)
);
CREATE INDEX event_playin_slots_by_event ON event_playin_slots(org_id, event_id, position_no);

CREATE OR REPLACE FUNCTION p04_fixture_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  revision_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Scheduling fixtures cannot be deleted' USING ERRCODE = '23514';
  END IF;
  SELECT r.status INTO revision_status FROM schedule_revisions r
    WHERE r.org_id = NEW.org_id AND r.event_id = NEW.event_id AND r.id = NEW.revision_id FOR SHARE;
  IF TG_OP='INSERT' AND revision_status='PUBLISHED' AND
     c04_round_fixture_proof(NEW.org_id,NEW.revision_id,NEW.fixture_key) IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF revision_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Only draft fixtures may be written' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND
     (to_jsonb(NEW) - ARRAY['court_id', 'starts_at', 'ends_at', 'official_order']) IS DISTINCT FROM
     (to_jsonb(OLD) - ARRAY['court_id', 'starts_at', 'ends_at', 'official_order']) THEN
    RAISE EXCEPTION 'Fixture pairings are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION p04_match_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  revision_status text;
  fixture schedule_fixtures%ROWTYPE;
  proof match_reschedules%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Published matches cannot be deleted' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.version <> OLD.version + 1 THEN
      RAISE EXCEPTION 'Published match version must advance exactly once' USING ERRCODE = '23514';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status', 'version', 'actual_started_at', 'actual_ended_at']) IS NOT DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status', 'version', 'actual_started_at', 'actual_ended_at']) THEN
      RETURN NEW;
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status OR
       (to_jsonb(NEW) - ARRAY['version', 'court_id', 'court_name', 'starts_at', 'ends_at']) IS NOT DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['version', 'court_id', 'court_name', 'starts_at', 'ends_at']) THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'Published participants and source cannot be changed' USING ERRCODE = '23514';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Published participants and source cannot be changed' USING ERRCODE = '23514';
    END IF;
    SELECT * INTO proof FROM match_reschedules WHERE org_id = OLD.org_id AND match_id = OLD.id AND
      from_match_version = OLD.version AND to_match_version = NEW.version AND transaction_id = pg_current_xact_id();
    IF NOT FOUND OR OLD.status NOT IN ('SCHEDULED', 'READY') OR
       ROW(OLD.court_id, OLD.court_name, OLD.starts_at, OLD.ends_at) IS DISTINCT FROM
       ROW(proof.old_court_id, proof.old_court_name, proof.old_starts_at, proof.old_ends_at) OR
       ROW(NEW.court_id, NEW.court_name, NEW.starts_at, NEW.ends_at) IS DISTINCT FROM
       ROW(proof.new_court_id, proof.new_court_name, proof.new_starts_at, proof.new_ends_at) THEN
      RAISE EXCEPTION 'Published match plan requires exact transaction rescheduling proof' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  SELECT r.status INTO revision_status FROM schedule_revisions r
    WHERE r.org_id = NEW.org_id AND r.event_id = NEW.event_id AND r.id = NEW.revision_id FOR SHARE;
  IF (revision_status IS DISTINCT FROM 'DRAFT' AND
      NOT (revision_status='PUBLISHED' AND c04_round_fixture_proof(NEW.org_id,NEW.revision_id,NEW.fixture_key) IS NOT NULL)) OR
      NEW.status <> 'SCHEDULED' OR NEW.version <> 1 THEN
    RAISE EXCEPTION 'Matches can only be inserted during initial publication' USING ERRCODE = '23514';
  END IF;
  SELECT f.* INTO fixture FROM schedule_fixtures f
    WHERE f.org_id = NEW.org_id AND f.event_id = NEW.event_id AND f.revision_id = NEW.revision_id AND f.fixture_key = NEW.fixture_key FOR SHARE;
  IF NOT FOUND OR ROW(NEW.round_no, NEW.position_no, NEW.home_entry_id, NEW.away_entry_id,
       NEW.home_team_id, NEW.away_team_id, NEW.court_id, NEW.starts_at, NEW.ends_at, NEW.official_order) IS DISTINCT FROM
     ROW(fixture.round_no, fixture.position_no, fixture.home_entry_id, fixture.away_entry_id,
       fixture.home_team_id, fixture.away_team_id, fixture.court_id, fixture.starts_at, fixture.ends_at, fixture.official_order) THEN
    RAISE EXCEPTION 'Published match must match its source fixture' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION c05_draw_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e events%ROWTYPE;r schedule_revisions%ROWTYPE;cutoff integer;expected jsonb;actual jsonb;
BEGIN
 SELECT * INTO e FROM events WHERE org_id=NEW.org_id AND id=NEW.event_id FOR UPDATE;
 IF NOT FOUND OR e.format<>'GROUP_KNOCKOUT' OR e.status NOT IN ('SCHEDULED','RUNNING') OR e.current_schedule_revision_id<>NEW.revision_id OR e.locked_standings_ruleset_id IS DISTINCT FROM NEW.ruleset_id OR EXISTS(SELECT 1 FROM group_qualification_publications WHERE org_id=NEW.org_id AND event_id=NEW.event_id) THEN
  RAISE EXCEPTION 'Group draw requires current active group stage and locked ranking rules' USING ERRCODE='23514';
 END IF;
 SELECT * INTO r FROM schedule_revisions WHERE org_id=NEW.org_id AND event_id=NEW.event_id AND id=NEW.revision_id;
 cutoff:=CASE WHEN COALESCE(r.group_config->>'advancementMode','DIRECT_TOP2')='GROUP_PLAYIN_TOP16' THEN 3 ELSE 2 END;
 PERFORM c05_assert_group_sources(NEW.org_id,NEW.event_id,NEW.revision_id,NEW.sources,NEW.group_key);
 SELECT jsonb_agg(to_jsonb(rk.entry_id::text) ORDER BY rk.entry_id::text) INTO expected FROM c05_group_rankings(NEW.org_id,NEW.event_id,NEW.revision_id,NEW.ruleset_id) rk
 WHERE rk.group_key=NEW.group_key AND rk.rank_no IN(SELECT x.rank_no FROM c05_group_rankings(NEW.org_id,NEW.event_id,NEW.revision_id,NEW.ruleset_id) x WHERE x.group_key=NEW.group_key AND x.rank_no<=cutoff GROUP BY x.rank_no HAVING count(*)>1);
 SELECT jsonb_agg(value ORDER BY value #>> '{}') INTO actual FROM jsonb_array_elements(NEW.tied_entry_ids);
 IF expected IS NULL OR expected IS DISTINCT FROM actual THEN RAISE EXCEPTION 'Draw must cover precisely the unresolved qualification tie' USING ERRCODE='23514';END IF;
 SELECT jsonb_agg(value ORDER BY encode(sha256(convert_to('["'||NEW.seed||'","'||(value #>> '{}')||'"]','UTF8')),'hex'),value #>> '{}') INTO actual FROM jsonb_array_elements(NEW.tied_entry_ids);
 IF NEW.ordered_entry_ids IS DISTINCT FROM actual THEN RAISE EXCEPTION 'Draw order must replay the recorded seed' USING ERRCODE='23514';END IF;
 RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION c05_qualification_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e events%ROWTYPE;r schedule_revisions%ROWTYPE;adv_mode text;cutoff integer;g integer;k integer;max_size integer;group_index integer;group_key_value text;top_entries jsonb;top_by_group jsonb:='{}';fixed_slots jsonb:='[]';half integer;pair_index integer;pair_item jsonb;pair_defs jsonb;fixture jsonb;used_draws jsonb:='[]';participant jsonb;side integer;fixture_position integer;d group_tiebreak_draws%ROWTYPE;tie jsonb;subset jsonb;
BEGIN
 IF NEW.transaction_id IS DISTINCT FROM pg_current_xact_id() THEN RAISE EXCEPTION 'Qualification proof must belong to current transaction' USING ERRCODE='23514';END IF;
 PERFORM org_id FROM org_schedule_mutex WHERE org_id=NEW.org_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualification needs organization schedule mutex' USING ERRCODE='23514';END IF;
 SELECT * INTO e FROM events WHERE org_id=NEW.org_id AND id=NEW.event_id FOR UPDATE;
 SELECT * INTO r FROM schedule_revisions WHERE org_id=NEW.org_id AND event_id=NEW.event_id AND id=NEW.revision_id;
 IF e.format IS DISTINCT FROM 'GROUP_KNOCKOUT' OR e.status NOT IN ('SCHEDULED','RUNNING') OR e.version<>NEW.from_event_version OR e.current_schedule_revision_id<>NEW.revision_id OR r.algorithm_version IS DISTINCT FROM 'GK_BALANCED_V1' OR r.status<>'PUBLISHED' OR e.locked_standings_ruleset_id IS DISTINCT FROM NEW.ruleset_id THEN
  RAISE EXCEPTION 'Qualification needs current published group stage and locked rules' USING ERRCODE='23514';
 END IF;
 adv_mode:=COALESCE(r.group_config->>'advancementMode','DIRECT_TOP2');
 cutoff:=CASE WHEN adv_mode='GROUP_PLAYIN_TOP16' THEN 3 ELSE 2 END;
 g:=(r.group_config->>'groupCount')::integer;max_size:=ceil(jsonb_array_length(r.ordered_entry_ids)::numeric/g);k:=CASE WHEN max_size%2=0 THEN max_size-1 ELSE max_size END;
 IF adv_mode='GROUP_PLAYIN_TOP16' AND (g NOT IN (4,8) OR max_size<4) THEN
  RAISE EXCEPTION 'Play-in advancement requires 4 or 8 groups with at least 4 teams each' USING ERRCODE='23514';
 END IF;
 IF NEW.round_no<>k+1 OR jsonb_array_length(NEW.slots)<>g*2 OR jsonb_array_length(NEW.fixtures)<>g OR (SELECT count(DISTINCT value) FROM jsonb_array_elements(NEW.slots))<>g*2 OR EXISTS(SELECT 1 FROM published_matches WHERE org_id=NEW.org_id AND event_id=NEW.event_id AND round_no>k) THEN
  RAISE EXCEPTION 'Qualification must publish the first complete fixed knockout round' USING ERRCODE='23514';
 END IF;
 PERFORM c05_assert_group_sources(NEW.org_id,NEW.event_id,NEW.revision_id,NEW.sources);
 FOR group_index IN 0..g-1 LOOP
  group_key_value:=chr(65+group_index);
  SELECT jsonb_agg(to_jsonb(x.entry_id::text) ORDER BY x.entry_id::text) INTO tie FROM c05_group_rankings(NEW.org_id,NEW.event_id,NEW.revision_id,NEW.ruleset_id) x
   WHERE x.group_key=group_key_value AND x.rank_no IN(SELECT a.rank_no FROM c05_group_rankings(NEW.org_id,NEW.event_id,NEW.revision_id,NEW.ruleset_id) a WHERE a.group_key=group_key_value AND a.rank_no<=cutoff GROUP BY a.rank_no HAVING count(*)>1);
  d:=NULL;
  IF tie IS NOT NULL THEN
   SELECT * INTO d FROM group_tiebreak_draws WHERE org_id=NEW.org_id AND event_id=NEW.event_id AND revision_id=NEW.revision_id AND group_key=group_key_value AND NEW.draw_ids ? id::text;
   SELECT jsonb_agg(item.value ORDER BY item.value->>'matchId') INTO subset FROM jsonb_array_elements(NEW.sources) item(value)
    JOIN published_matches m ON m.org_id=NEW.org_id AND m.event_id=NEW.event_id AND m.id=(item.value->>'matchId')::uuid
    JOIN c05_group_members(NEW.org_id,NEW.revision_id) gm ON gm.entry_id=m.home_entry_id AND gm.group_key=group_key_value;
   IF d.id IS NULL OR d.ruleset_id<>NEW.ruleset_id OR NOT(d.tied_entry_ids @> tie AND tie @> d.tied_entry_ids) OR NOT(d.sources @> subset AND subset @> d.sources) THEN
    RAISE EXCEPTION 'Qualification needs a persisted draw of exactly the current tied sources' USING ERRCODE='23514';
   END IF;
   used_draws:=used_draws||jsonb_build_array(d.id::text);
  END IF;
  SELECT jsonb_agg(to_jsonb(ordered.entry_id::text) ORDER BY ordered.rank_no,ordered.draw_position) INTO top_entries FROM (
   SELECT rk.entry_id,rk.rank_no,(SELECT ordinality FROM jsonb_array_elements_text(COALESCE(d.ordered_entry_ids,'[]'::jsonb)) WITH ORDINALITY item(value,ordinality) WHERE item.value=rk.entry_id::text) AS draw_position
   FROM c05_group_rankings(NEW.org_id,NEW.event_id,NEW.revision_id,NEW.ruleset_id) rk WHERE rk.group_key=group_key_value
   ORDER BY rk.rank_no,draw_position NULLS LAST LIMIT cutoff) ordered;
  top_by_group:=top_by_group||jsonb_build_object(group_key_value,top_entries);
 END LOOP;
 IF NOT(NEW.draw_ids @> used_draws AND used_draws @> NEW.draw_ids) OR (SELECT count(DISTINCT value) FROM jsonb_array_elements(NEW.draw_ids))<>jsonb_array_length(NEW.draw_ids) THEN
  RAISE EXCEPTION 'Qualification must reference exactly its necessary tie draws' USING ERRCODE='23514';
 END IF;
 IF adv_mode='GROUP_PLAYIN_TOP16' THEN
  pair_defs:=COALESCE(r.group_config->'playinPairs', CASE WHEN g=8 THEN
   '[{"homeGroupKey":"A","homeGroupRank":2,"awayGroupKey":"C","awayGroupRank":3},{"homeGroupKey":"B","homeGroupRank":2,"awayGroupKey":"D","awayGroupRank":3},{"homeGroupKey":"E","homeGroupRank":2,"awayGroupKey":"G","awayGroupRank":3},{"homeGroupKey":"F","homeGroupRank":2,"awayGroupKey":"H","awayGroupRank":3},{"homeGroupKey":"C","homeGroupRank":2,"awayGroupKey":"A","awayGroupRank":3},{"homeGroupKey":"D","homeGroupRank":2,"awayGroupKey":"B","awayGroupRank":3},{"homeGroupKey":"G","homeGroupRank":2,"awayGroupKey":"E","awayGroupRank":3},{"homeGroupKey":"H","homeGroupRank":2,"awayGroupKey":"F","awayGroupRank":3}]'::jsonb
  ELSE
   '[{"homeGroupKey":"A","homeGroupRank":2,"awayGroupKey":"C","awayGroupRank":3},{"homeGroupKey":"B","homeGroupRank":2,"awayGroupKey":"D","awayGroupRank":3},{"homeGroupKey":"C","homeGroupRank":2,"awayGroupKey":"A","awayGroupRank":3},{"homeGroupKey":"D","homeGroupRank":2,"awayGroupKey":"B","awayGroupRank":3}]'::jsonb
  END);
  FOR pair_item IN SELECT value FROM jsonb_array_elements(pair_defs) LOOP
   fixed_slots:=fixed_slots||jsonb_build_array(
    top_by_group->(pair_item->>'homeGroupKey')->>((pair_item->>'homeGroupRank')::integer-1),
    top_by_group->(pair_item->>'awayGroupKey')->>((pair_item->>'awayGroupRank')::integer-1)
   );
  END LOOP;
 ELSE
  FOR half IN 0..1 LOOP FOR pair_index IN 0..g/2-1 LOOP
   fixed_slots:=fixed_slots||jsonb_build_array(top_by_group->chr(65+pair_index*2+half)->>0,top_by_group->chr(65+pair_index*2+1-half)->>1);
  END LOOP;END LOOP;
 END IF;
 IF NEW.slots IS DISTINCT FROM fixed_slots OR (SELECT count(DISTINCT value->>'fixtureKey') FROM jsonb_array_elements(NEW.fixtures))<>g OR (SELECT count(DISTINCT value->>'matchId') FROM jsonb_array_elements(NEW.fixtures))<>g THEN
  RAISE EXCEPTION 'Qualification seats must follow current top two and fixed cross-group bracket' USING ERRCODE='23514';
 END IF;
 FOR fixture IN SELECT value FROM jsonb_array_elements(NEW.fixtures) LOOP
  fixture_position:=(fixture->>'positionNo')::integer;
  IF fixture_position NOT BETWEEN 1 AND g OR (fixture->>'roundNo')::integer IS DISTINCT FROM NEW.round_no OR fixture->>'fixtureKey' IS DISTINCT FROM 'R'||NEW.round_no||'-P'||fixture_position OR
    fixture->>'homeEntryId' IS DISTINCT FROM NEW.slots->>((fixture_position-1)*2) OR fixture->>'awayEntryId' IS DISTINCT FROM NEW.slots->>((fixture_position-1)*2+1) THEN
    RAISE EXCEPTION 'Qualification fixtures must match every fixed seat' USING ERRCODE='23514';
  END IF;
  FOR side IN 0..1 LOOP
   SELECT value INTO participant FROM jsonb_array_elements(r.source->'entries') WHERE value->>'entryId'=fixture->>(CASE WHEN side=0 THEN 'homeEntryId' ELSE 'awayEntryId' END);
   IF participant IS NULL OR participant->>'teamId' IS DISTINCT FROM fixture->>(CASE WHEN side=0 THEN 'homeTeamId' ELSE 'awayTeamId' END) OR participant->>'teamName' IS DISTINCT FROM fixture->>(CASE WHEN side=0 THEN 'homeTeamName' ELSE 'awayTeamName' END) OR participant->>'rosterRevisionId' IS DISTINCT FROM fixture->>(CASE WHEN side=0 THEN 'homeRosterRevisionId' ELSE 'awayRosterRevisionId' END) THEN
    RAISE EXCEPTION 'Qualification must preserve frozen participant identities' USING ERRCODE='23514';
   END IF;
  END LOOP;
 END LOOP;
 RETURN NEW;
END;
$$;

-- Keep an already enabled LIVE public page stable when qualification or later
-- knockout matches are published: new matches receive public identities in the
-- same transaction instead of revoking the existing public event link.
CREATE OR REPLACE FUNCTION p05b_match_link_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  publication_xid xid8;
  publication_revoked_at timestamptz;
  match_created_here boolean;
BEGIN
  SELECT p.created_xid, p.revoked_at INTO publication_xid, publication_revoked_at FROM public_event_publications p
    WHERE p.org_id = NEW.org_id AND p.event_id = NEW.event_id AND p.id = NEW.publication_id
      AND p.schedule_publication_id = NEW.schedule_publication_id FOR SHARE;
  IF NOT FOUND OR publication_revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Public match identities must be inserted with their initial publication' USING ERRCODE = '23514';
  END IF;
  IF publication_xid = pg_current_xact_id() THEN
    RETURN NEW;
  END IF;
  SELECT m.xmin = txid_current()::text::xid INTO match_created_here
    FROM published_matches m
    WHERE m.org_id = NEW.org_id AND m.event_id = NEW.event_id AND m.id = NEW.match_id
      AND m.publication_id = NEW.schedule_publication_id;
  IF match_created_here IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Public match identities must be inserted with their initial publication' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION yuwang02_public_links_cover_new_matches() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE live_id uuid; expected_count integer; actual_count integer;
BEGIN
  SELECT p.id INTO live_id FROM public_event_publications p
    WHERE p.org_id = NEW.org_id AND p.event_id = NEW.event_id
      AND p.schedule_publication_id = NEW.publication_id
      AND p.revoked_at IS NULL AND p.purpose = 'LIVE';
  IF live_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT count(*) INTO expected_count FROM published_matches m
    WHERE m.org_id = NEW.org_id AND m.event_id = NEW.event_id AND m.publication_id = NEW.publication_id;
  SELECT count(*) INTO actual_count FROM public_match_links link
    WHERE link.org_id = NEW.org_id AND link.event_id = NEW.event_id AND link.publication_id = live_id;
  IF actual_count <> expected_count THEN
    RAISE EXCEPTION 'Public publication must map every official schedule match atomically' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER published_matches_public_links_guard
  AFTER INSERT ON published_matches
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION yuwang02_public_links_cover_new_matches();
