-- Single authorized rehearsal per operator configuration. No invitation, SDK or CDN secrets.
CREATE TABLE cloud_director_tests (
 org_id uuid NOT NULL, match_id uuid NOT NULL,
 document jsonb NOT NULL CHECK (jsonb_typeof(document)='object'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (org_id,match_id),
 FOREIGN KEY (org_id,match_id) REFERENCES published_matches(org_id,id)
);
