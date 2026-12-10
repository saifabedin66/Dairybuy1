-- Restrict customer activity metadata to explicitly approved, non-sensitive fields.
-- Current auth instrumentation only needs a fixed source label.
BEGIN;

ALTER TABLE public.customer_activity_events
  DROP CONSTRAINT IF EXISTS customer_activity_metadata_allowlist_check;

ALTER TABLE public.customer_activity_events
  ADD CONSTRAINT customer_activity_metadata_allowlist_check
  CHECK (
    jsonb_typeof(metadata) = 'object'
    AND pg_column_size(metadata) <= 4096
    AND (metadata - 'source') = '{}'::jsonb
    AND (
      NOT (metadata ? 'source')
      OR (
        jsonb_typeof(metadata -> 'source') = 'string'
        AND char_length(metadata ->> 'source') <= 64
        AND metadata ->> 'source' IN (
          'server_auth_action',
          'email_auth_callback'
        )
      )
    )
  );

COMMENT ON COLUMN public.customer_activity_events.metadata IS
  'Strict allowlist: optional source label only (server_auth_action or email_auth_callback). Never store credentials, tokens, payment data, contact details, or arbitrary user-provided values.';

COMMIT;
