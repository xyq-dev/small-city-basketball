-- One editorial workspace per official match or revocable public group match.
-- A supplemental score can never be a scoring state or result confirmation.
CREATE TABLE solo_live_sessions (
 org_id uuid NOT NULL, event_id uuid NOT NULL,
 match_key text NOT NULL CHECK (match_key ~ '^([a-f0-9-]{36}|[A-Za-z0-9_-]{43})$'),
 version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
 mode text CHECK (mode IN ('SYNC','MANUAL')),
 opening text NOT NULL DEFAULT '' CHECK (char_length(opening) <= 1600),
 opening_method text CHECK (opening_method IN ('AI','RULES')),
 report jsonb CHECK (report IS NULL OR (jsonb_typeof(report)='object'
   AND report ?& ARRAY['title','body','homeScore','awayScore','method'])),
 reviewed_by uuid REFERENCES users(id), published_at timestamptz,
 CHECK ((reviewed_by IS NULL)=(published_at IS NULL)),
 CHECK (published_at IS NULL OR (report IS NOT NULL AND mode IS NOT DISTINCT FROM 'MANUAL')),
 video jsonb CHECK (video IS NULL OR (jsonb_typeof(video)='object'
   AND video ?& ARRAY['id','status','received','size']
   AND video->>'status' IN ('UPLOADING','PROCESSING','READY','FAILED'))),
 video_updated_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,event_id,match_key),
 FOREIGN KEY(org_id,event_id) REFERENCES events(org_id,id)
);
CREATE INDEX solo_live_video_age ON solo_live_sessions(video_updated_at) WHERE video IS NOT NULL;
