-- Optional setup details; imports do not confer team membership or approval.
CREATE TABLE organizer_settings (
 org_id uuid NOT NULL, event_id uuid NOT NULL,
 region text NOT NULL CHECK (char_length(region) <= 20),
 players_per_side integer NOT NULL CHECK (players_per_side IN (3,5)),
 team_count integer NOT NULL CHECK (team_count BETWEEN 2 AND 32),
 cover text NOT NULL CHECK (cover IN ('court','live')),
 PRIMARY KEY (org_id,event_id),
 FOREIGN KEY (org_id,event_id) REFERENCES events(org_id,id)
);
CREATE TABLE organizer_entries (
 org_id uuid NOT NULL, event_id uuid NOT NULL, entry_id uuid NOT NULL,
 group_key text CHECK (group_key ~ '^[A-H]$'),
 declared_count integer CHECK (declared_count BETWEEN 0 AND 99),
 PRIMARY KEY (org_id,event_id,entry_id),
 FOREIGN KEY (org_id,event_id,entry_id) REFERENCES entries(org_id,event_id,id)
);
-- Reports are bound to a particular result. Reopening hides the previous edition.
CREATE TABLE match_reports (
 org_id uuid NOT NULL, event_id uuid NOT NULL, match_id uuid NOT NULL,
 confirmation_id uuid NOT NULL,
 title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
 body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1200),
 poster_png bytea NOT NULL CHECK (octet_length(poster_png) BETWEEN 1 AND 524288),
 method text NOT NULL CHECK (method IN ('RULES','AI','EDITOR')),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 reviewed_by uuid REFERENCES users(id), published_at timestamptz,
 CHECK ((reviewed_by IS NULL)=(published_at IS NULL)),
 PRIMARY KEY (org_id,event_id,match_id,confirmation_id),
 FOREIGN KEY (org_id,event_id,match_id) REFERENCES published_matches(org_id,event_id,id),
 FOREIGN KEY (org_id,match_id,confirmation_id) REFERENCES result_confirmations(org_id,match_id,id)
);
