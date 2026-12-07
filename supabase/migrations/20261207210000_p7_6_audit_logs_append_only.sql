-- P7.6.1: make audit history append-only through the guarded private writer.
-- The SECURITY DEFINER writer remains the only API-reachable insertion path.
BEGIN;

DROP POLICY IF EXISTS audit_logs_insert_all ON public.audit_logs;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
ON TABLE public.audit_logs
FROM PUBLIC, anon, authenticated;

COMMIT;
