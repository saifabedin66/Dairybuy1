-- P3.4 deterministic cancellation cutoff, ownership and transition boundary contract.
BEGIN;
SELECT extensions.plan(20);

SELECT extensions.ok(
  to_regprocedure('private.is_customer_cod_cancellation_open(date,time without time zone,timestamp without time zone)') IS NOT NULL,
  'deterministic Kolkata cancellation predicate exists'
);
SELECT extensions.ok(
  (SELECT provolatile='i' AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc WHERE oid='private.is_customer_cod_cancellation_open(date,time without time zone,timestamp without time zone)'::regprocedure),
  'cutoff predicate is immutable and pins an empty search_path'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.is_customer_cod_cancellation_open(date,time without time zone,timestamp without time zone)','EXECUTE')
  AND NOT has_function_privilege('anon','private.is_customer_cod_cancellation_open(date,time without time zone,timestamp without time zone)','EXECUTE'),
  'cutoff helper is not directly executable by API roles'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc WHERE oid='private.cancel_customer_cod_order(uuid)'::regprocedure),
  'customer cancellation remains SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.cancel_customer_cod_order(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.cancel_customer_cod_order(uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.cancel_customer_cod_order(uuid)','EXECUTE'),
  'only authenticated callers reach the guarded public cancellation wrapper'
);
SELECT extensions.ok(
  position('private.is_customer_cod_cancellation_open' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))>0,
  'live cancellation RPC delegates its cutoff decision to the deterministic predicate'
);

SELECT extensions.ok(
  private.is_customer_cod_cancellation_open(DATE '2026-12-04',TIME '07:00',TIMESTAMP '2026-12-04 06:59:59.999999'),
  'morning cancellation is allowed immediately before 07:00 Kolkata'
);
SELECT extensions.ok(
  private.is_customer_cod_cancellation_open(DATE '2026-12-04',TIME '07:00',TIMESTAMP '2026-12-04 07:00:00'),
  'morning cancellation is allowed exactly at 07:00 Kolkata'
);
SELECT extensions.ok(
  NOT private.is_customer_cod_cancellation_open(DATE '2026-12-04',TIME '07:00',TIMESTAMP '2026-12-04 07:00:00.000001'),
  'morning cancellation is blocked immediately after 07:00 Kolkata'
);
SELECT extensions.ok(
  private.is_customer_cod_cancellation_open(DATE '2026-12-04',TIME '16:00',TIMESTAMP '2026-12-04 15:59:59.999999'),
  'evening cancellation is allowed immediately before 16:00 Kolkata'
);
SELECT extensions.ok(
  private.is_customer_cod_cancellation_open(DATE '2026-12-04',TIME '16:00',TIMESTAMP '2026-12-04 16:00:00'),
  'evening cancellation is allowed exactly at 16:00 Kolkata'
);
SELECT extensions.ok(
  NOT private.is_customer_cod_cancellation_open(DATE '2026-12-04',TIME '16:00',TIMESTAMP '2026-12-04 16:00:00.000001'),
  'evening cancellation is blocked immediately after 16:00 Kolkata'
);
SELECT extensions.ok(
  NOT private.is_customer_cod_cancellation_open(NULL,TIME '07:00',TIMESTAMP '2026-12-04 06:00:00'),
  'missing delivery date fails closed'
);
SELECT extensions.ok(
  NOT private.is_customer_cod_cancellation_open(DATE '2026-12-04',NULL,TIMESTAMP '2026-12-04 06:00:00'),
  'missing slot cutoff fails closed'
);
SELECT extensions.ok(
  NOT private.is_customer_cod_cancellation_open(DATE '2026-12-04',TIME '07:00',NULL),
  'missing database clock input fails closed'
);

SELECT extensions.ok(
  position('FOR UPDATE' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))>0,
  'cancellation serializes against dispatch on the order row'
);
SELECT extensions.ok(
  position('v_order.status NOT IN' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))>0
  AND position('out_for_delivery' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))=0,
  'cancellation only accepts pre-dispatch customer order states'
);
SELECT extensions.ok(
  position('order_reservation_release' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))>0
  AND position('order_status_history' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))>0,
  'cancellation atomically releases reserved inventory and appends status history');
SELECT extensions.ok(
  position('payments' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))=0
  AND position('cod_collections' IN pg_get_functiondef('private.cancel_customer_cod_order(uuid)'::regprocedure))=0,
  'cancellation creates no refund or COD collection and never captures payment');
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.order_status_history'::regclass)
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='orders' AND cmd IN ('UPDATE','ALL')),
  'order history remains RLS-protected and customer direct order updates stay disabled'
);

SELECT * FROM extensions.finish();
ROLLBACK;
