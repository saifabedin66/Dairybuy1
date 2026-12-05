-- P3.3 security repair: restore the intended SECURITY DEFINER public wrappers
-- and keep their private implementations inaccessible to API roles.
--
-- Stage C converted authenticated SECURITY DEFINER SQL wrappers to SECURITY
-- INVOKER and granted authenticated EXECUTE on their private targets. For the
-- COD cash RPCs this exposed private implementation entry points directly.
-- The public wrappers already perform the intended auth/role checks through
-- their private SECURITY DEFINER implementations, so restore the wrapper
-- boundary and revoke direct private execution.
BEGIN;

ALTER FUNCTION public.record_cod_cash_collection(uuid,integer,text,text)
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.record_cod_cash_collection(uuid,integer,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.review_cod_cash_collection(uuid,text,text)
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.review_cod_cash_collection(uuid,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.get_admin_cod_collection(uuid)
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.get_admin_cod_collection(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.resolve_cod_collection_discrepancy(uuid,integer,text,text)
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.resolve_cod_collection_discrepancy(uuid,integer,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.review_delivery_cash_handover(uuid,text,text)
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.review_delivery_cash_handover(uuid,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.correct_delivery_cash_handover(uuid,bigint,text,text)
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.correct_delivery_cash_handover(uuid,bigint,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.get_my_unhanded_cod_collections()
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.get_my_unhanded_cod_collections()
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.get_admin_cod_financial_report(date,date,uuid,uuid)
  SECURITY DEFINER;
REVOKE ALL ON FUNCTION private.get_admin_cod_financial_report(date,date,uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
