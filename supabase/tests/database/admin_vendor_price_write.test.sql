-- P2 primary-Admin vendor pricing RPC boundary and free-delivery contract.
BEGIN;
SELECT extensions.plan(15);

SELECT extensions.ok(
  to_regprocedure('public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)') IS NOT NULL,
  'audited vendor price RPC exists'
);
SELECT extensions.ok(
  has_table_privilege('authenticated','public.vendors','SELECT'),
  'cookie-scoped Admin can read vendors through the existing RLS policy'
);
SELECT extensions.ok(
  has_table_privilege('authenticated','public.product_variants','SELECT'),
  'cookie-scoped Admin can read product variants through the existing RLS policy'
);
SELECT extensions.ok(
  has_table_privilege('authenticated','public.product_variants','INSERT')
  AND has_table_privilege('authenticated','public.product_variants','UPDATE'),
  'cookie-scoped Admin can create and update product variants through existing RLS policies'
);
SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc
       WHERE oid='public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure),
  'vendor price RPC is SECURITY INVOKER'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)','EXECUTE'),
  'authenticated users can reach the guarded vendor price RPC'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)','EXECUTE'),
  'anonymous users cannot execute the vendor price RPC'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure),
  'vendor price RPC pins an empty search_path'
);
SELECT extensions.ok(
  pg_get_functiondef('public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure)
    LIKE '%p_delivery_fee_paise IS DISTINCT FROM 0%',
  'new vendor rates enforce the active FREE delivery policy'
);
SELECT extensions.ok(
  pg_get_functiondef('public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure)
    LIKE '%public.write_admin_audit_log%',
  'vendor price change is recorded through the guarded Admin audit writer'
);
SELECT extensions.ok(
  to_regprocedure('public.set_primary_product_image(uuid)') IS NOT NULL,
  'primary product image RPC exists'
);
SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc
       WHERE oid='public.set_primary_product_image(uuid)'::regprocedure),
  'primary product image RPC is SECURITY INVOKER'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.set_primary_product_image(uuid)','EXECUTE'),
  'authenticated users can reach the guarded primary image RPC'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.set_primary_product_image(uuid)','EXECUTE'),
  'anonymous users cannot execute the primary image RPC'
);
SELECT extensions.ok(
  pg_get_functiondef('public.set_primary_product_image(uuid)'::regprocedure)
    LIKE '%public.write_admin_audit_log%',
  'primary image changes are recorded through the guarded Admin audit writer'
);

SELECT * FROM extensions.finish();
ROLLBACK;
