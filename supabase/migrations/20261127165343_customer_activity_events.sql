-- Customer activity timeline foundation.
-- Events are telemetry, not authoritative order/payment state. Business tables remain
-- the source of truth for commerce operations.
BEGIN;

CREATE TABLE IF NOT EXISTS public.customer_activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN (
    'sign_in',
    'sign_out',
    'auth_callback_completed',
    'product_view',
    'cart_add',
    'cart_remove',
    'vendor_selected',
    'checkout_started'
  )),
  entity_type text,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object' AND pg_column_size(metadata) <= 4096),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_activity_entity_type_length
    CHECK (entity_type IS NULL OR char_length(entity_type) <= 64),
  CONSTRAINT customer_activity_entity_id_length
    CHECK (entity_id IS NULL OR char_length(entity_id) <= 128)
);

CREATE INDEX IF NOT EXISTS customer_activity_user_created_idx
  ON public.customer_activity_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_activity_type_created_idx
  ON public.customer_activity_events (event_type, created_at DESC);

ALTER TABLE public.customer_activity_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.customer_activity_events FROM anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.customer_activity_events TO authenticated;

DROP POLICY IF EXISTS customer_activity_insert_self ON public.customer_activity_events;
CREATE POLICY customer_activity_insert_self
  ON public.customer_activity_events
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND event_type IN (
      'sign_in',
      'sign_out',
      'auth_callback_completed',
      'product_view',
      'cart_add',
      'cart_remove',
      'vendor_selected',
      'checkout_started'
    )
  );

DROP POLICY IF EXISTS customer_activity_admin_read ON public.customer_activity_events;
CREATE POLICY customer_activity_admin_read
  ON public.customer_activity_events
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin_or_owner()));

COMMENT ON TABLE public.customer_activity_events IS
  'Customer self-attributed activity telemetry for the Admin timeline. Not authoritative commerce state; passwords, tokens and payment credentials must never be stored here.';

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'customer_activity_events'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.customer_activity_events;
  END IF;
END;
$publication$;

COMMIT;
