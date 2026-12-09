-- Customer contact phone numbers are not unique account identifiers.
-- Families may share a contact number across separate customer accounts.
BEGIN;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_phone_key;

CREATE INDEX IF NOT EXISTS idx_profiles_phone_nonunique
  ON public.profiles (phone)
  WHERE phone IS NOT NULL;

COMMIT;
