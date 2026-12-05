-- Restore the Stage C invoker-wrapper boundary after P4.2 receipt hardening.
-- The private SECURITY DEFINER function performs the Primary Admin check;
-- authenticated must be able to call it through the invoker wrapper.
DO $guard$
BEGIN
  IF to_regprocedure('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)') IS NULL
     OR to_regprocedure('public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)') IS NULL THEN
    RAISE EXCEPTION 'P4.2 Stage C boundary guard failed for inventory receipt RPC';
  END IF;

  IF NOT (SELECT p.prosecdef FROM pg_catalog.pg_proc p
          WHERE p.oid=to_regprocedure('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'))
     OR (SELECT p.prosecdef FROM pg_catalog.pg_proc p
         WHERE p.oid=to_regprocedure('public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'))
     OR pg_catalog.strpos(
          pg_catalog.pg_get_functiondef(
            to_regprocedure('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)')
          ),
          'private.is_admin_or_owner()'
        ) = 0
     OR pg_catalog.strpos(
          pg_catalog.pg_get_functiondef(
            to_regprocedure('public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)')
          ),
          'private.receive_inventory_stock('
        ) = 0 THEN
    RAISE EXCEPTION 'P4.2 Stage C boundary guard failed for inventory receipt authorization or wrapper definition';
  END IF;
END;
$guard$;

-- Keep the private implementation inaccessible to anon and service_role.
-- Its own SECURITY DEFINER body still rejects every non-Primary-Admin identity.
REVOKE ALL ON FUNCTION private.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)
  TO authenticated;

ALTER FUNCTION public.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)
  SECURITY INVOKER;
REVOKE ALL ON FUNCTION public.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid) IS
  'Authenticated-only SECURITY INVOKER wrapper. Calls the private SECURITY DEFINER implementation, which independently enforces the Primary Admin identity and validates receipt eligibility.';
