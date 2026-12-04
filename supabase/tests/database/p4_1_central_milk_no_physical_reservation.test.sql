-- P4.1 contract: subscriptions contain milk only and milk is centrally supplied.
-- Generated subscription deliveries must not reserve physical inventory.
BEGIN;
SELECT extensions.plan(3);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'public.inventory') = 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'public.inventory_movements') = 0,
  'subscription delivery generation does not read or mutate physical inventory'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'payment_verified_at IS NOT NULL') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'p.status=''captured''') > 0,
  'subscription delivery generation retains verified captured-payment gates'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'INSERT INTO public.orders') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'INSERT INTO public.order_items') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'INSERT INTO public.subscription_deliveries') > 0,
  'subscription delivery generation continues to create delivery, order and item snapshots'
);

SELECT * FROM extensions.finish();
ROLLBACK;
