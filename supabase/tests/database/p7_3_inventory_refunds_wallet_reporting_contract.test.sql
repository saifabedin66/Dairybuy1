-- P7.3 inventory and refunds/wallet report contracts.
BEGIN;
SELECT extensions.plan(14);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_reporting_inventory_summary(date,date,uuid)') IS NOT NULL,
  'public inventory summary RPC exists'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
        WHERE oid=to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)')) END,
  'private inventory implementation is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_inventory_summary(date,date,uuid)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
        WHERE oid=to_regprocedure('public.get_admin_reporting_inventory_summary(date,date,uuid)')) END,
  'public inventory wrapper has pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_inventory_summary(date,date,uuid)') IS NULL THEN false
  ELSE has_function_privilege('authenticated',to_regprocedure('public.get_admin_reporting_inventory_summary(date,date,uuid)'),'EXECUTE')
       AND NOT has_function_privilege('anon',to_regprocedure('public.get_admin_reporting_inventory_summary(date,date,uuid)'),'EXECUTE')
  END,
  'inventory report wrapper is callable by authenticated only'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)') IS NULL THEN false
  ELSE position('auth.uid()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)'))) > 0
       AND position('private.is_admin_or_owner()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)'))) > 0
  END,
  'inventory report enforces Primary Admin inside private boundary'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)') IS NULL THEN false
  ELSE position('p_to_date - p_from_date > 366' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)'))) > 0
       AND position('Asia/Kolkata' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)'))) > 0
  END,
  'inventory movement cohort is bounded and uses Kolkata business dates'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)') IS NULL THEN false
  ELSE position('public.inventory_movements' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)'))) > 0
       AND position('public.inventory' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_inventory_summary(date,date,uuid)'))) > 0
  END,
  'inventory report reads current stock and immutable movement ledger'
);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_reporting_refunds_wallet_summary(date,date)') IS NOT NULL,
  'public refunds wallet summary RPC exists'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
        WHERE oid=to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)')) END,
  'private refunds wallet implementation is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_refunds_wallet_summary(date,date)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
        WHERE oid=to_regprocedure('public.get_admin_reporting_refunds_wallet_summary(date,date)')) END,
  'public refunds wallet wrapper has pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_refunds_wallet_summary(date,date)') IS NULL THEN false
  ELSE has_function_privilege('authenticated',to_regprocedure('public.get_admin_reporting_refunds_wallet_summary(date,date)'),'EXECUTE')
       AND NOT has_function_privilege('anon',to_regprocedure('public.get_admin_reporting_refunds_wallet_summary(date,date)'),'EXECUTE')
  END,
  'refunds wallet report wrapper is callable by authenticated only'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)') IS NULL THEN false
  ELSE position('auth.uid()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)'))) > 0
       AND position('private.is_admin_or_owner()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)'))) > 0
  END,
  'refunds wallet report enforces Primary Admin inside private boundary'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)') IS NULL THEN false
  ELSE position('p_to_date - p_from_date > 366' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)'))) > 0
       AND position('Asia/Kolkata' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)'))) > 0
  END,
  'refunds wallet activity cohort is bounded and uses Kolkata business dates'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)') IS NULL THEN false
  ELSE position('public.subscription_refund_requests' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)'))) > 0
       AND position('public.customer_wallet_transactions' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)'))) > 0
       AND position('public.customer_wallet_accounts' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_refunds_wallet_summary(date,date)'))) > 0
  END,
  'refunds wallet report reconciles requests, immutable ledger and current balances'
);

SELECT * FROM extensions.finish();
ROLLBACK;
