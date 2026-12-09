-- P6.5 contract regression: if the current COD implementation uses the
-- temp checkout snapshot, its normalization must carry the explicit safe-update
-- predicate. Older implementations without this temp table remain unaffected.
BEGIN;
SELECT extensions.plan(3);

WITH definition AS (
  SELECT pg_catalog.regexp_replace(
    pg_catalog.pg_get_functiondef(
      'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
    ),
    '[[:space:]]+', ' ', 'g'
  ) AS body
)
SELECT extensions.ok(
  pg_catalog.strpos(body, 'pg_temp.dby_checkout_lines') = 0
  OR pg_catalog.strpos(body,
    'UPDATE pg_temp.dby_checkout_lines SET delivery_fee=0,line_total=(unit_price::bigint*quantity)::integer WHERE true;'
  ) > 0,
  'COD checkout temp-table normalization is guarded when that implementation is present'
) FROM definition;

WITH definition AS (
  SELECT pg_catalog.regexp_replace(
    pg_catalog.pg_get_functiondef(
      'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
    ),
    '[[:space:]]+', ' ', 'g'
  ) AS body
)
SELECT extensions.is(
  pg_catalog.strpos(body,
    'UPDATE pg_temp.dby_checkout_lines SET delivery_fee=0,line_total=(unit_price::bigint*quantity)::integer;'
  ),
  0,
  'COD checkout does not retain the unfiltered temp-table update'
) FROM definition;

WITH definition AS (
  SELECT pg_catalog.regexp_replace(
    pg_catalog.pg_get_functiondef(
      'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
    ),
    '[[:space:]]+', ' ', 'g'
  ) AS body
)
SELECT extensions.ok(
  pg_catalog.strpos(body, 'pg_temp.dby_checkout_lines') = 0
  OR pg_catalog.strpos(body, 'WHERE ctid=(SELECT ctid FROM pg_temp.dby_checkout_lines') > 0,
  'the deterministic delivery-fee allocation remains intact when the temp-table implementation is present'
) FROM definition;

SELECT * FROM extensions.finish();
ROLLBACK;
