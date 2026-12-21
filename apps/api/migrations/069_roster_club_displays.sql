-- Private, revocable roster projections keyed by specific club admissions.
-- No historical profile, display avatar or season consent opts anyone in.
ALTER TABLE roster_personal_profiles
  ADD COLUMN club_displays jsonb
    CHECK (club_displays IS NULL OR
           (payload_ciphertext IS NOT NULL AND jsonb_typeof(club_displays) = 'object'));
