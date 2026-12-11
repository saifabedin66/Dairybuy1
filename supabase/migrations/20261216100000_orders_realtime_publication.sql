-- Publish one-time orders so admin and customer order pages can receive live
-- status updates. Existing RLS on public.orders (owner or primary admin) is
-- enforced by Supabase Realtime for authenticated subscribers.
--
-- REPLICA IDENTITY FULL is required for Realtime to evaluate RLS against the
-- previous row on UPDATE events. This migration is idempotent.

ALTER TABLE public.orders REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
END
$$;
