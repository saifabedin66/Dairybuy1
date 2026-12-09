-- P6.5 contract regression: COD checkout keeps the full-table temp snapshot
-- rewrite but explicitly scopes it with WHERE true for Supabase safe-update.
BEGIN;
SELECT extensions.plan(3);

WITH definition AS (
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  ) AS body
)
SELECT extensions.ok(
  pg_catalog.strpos(body,
    'UPDATE pg_temp.dby_checkout_lines SET delivery_fee=0,line_total=(unit_price::bigint*quantity)::integer WHERE true;'
  ) > 0,
  'COD checkout temp-table normalization has an explicit WHERE true guard'
) FROM definition;

WITH definition AS (
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  ) AS body
)
SELECT extensions.is(
  pg_catalog.strpos(body,
    'UPDATE pg_temp.dby_checkout_lines SET delivery_fee=0,line_total=(unit_price::bigint*quantity)::integer;'
  ),
  0,
  'COD checkout no longer contains the unfiltered temp-table update'
) FROM definition;

WITH definition AS (
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  ) AS body
)
SELECT extensions.ok(
  pg_catalog.strpos(body, 'WHERE ctid=(SELECT ctid FROM pg_temp.dby_checkout_lines') > 0,
  'the subsequent deterministic single-row delivery-fee allocation remains intact'
) FROM definition;

SELECT * FROM extensions.finish();
ROLLBACK;
