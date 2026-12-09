-- Profile contact numbers may be shared by separate customer accounts.
BEGIN;
SELECT extensions.plan(3);

SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'u'
      AND conkey = ARRAY[
        (SELECT attnum FROM pg_attribute
         WHERE attrelid = 'public.profiles'::regclass AND attname = 'phone')
      ]::smallint[]
  ),
  'profiles.phone is not constrained to be unique'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND indexname = 'idx_profiles_phone_nonunique'
      AND indexdef NOT LIKE 'CREATE UNIQUE INDEX%'
  ),
  'profiles phone lookup uses a non-unique index'
);

SELECT extensions.ok(
  has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
  AND has_table_privilege('authenticated', 'public.profiles', 'SELECT'),
  'authenticated customers retain profile update and verification access'
);

ROLLBACK;
