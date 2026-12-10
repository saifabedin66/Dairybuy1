-- Batch 4 (W1): enforce append-only wallet ledger at the database boundary.
-- Privileges alone do not stop service_role/owner UPDATE or DELETE; this
-- guard trigger raises for every role (except a superuser who explicitly
-- disables triggers). All application flows only INSERT ledger rows.
BEGIN;

CREATE OR REPLACE FUNCTION private.prevent_customer_wallet_transaction_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Customer wallet transactions are append-only and cannot be modified (%)', TG_OP
    USING ERRCODE = '42501';
END;
$function$;

REVOKE ALL ON FUNCTION private.prevent_customer_wallet_transaction_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_prevent_customer_wallet_transaction_mutation ON public.customer_wallet_transactions;
CREATE TRIGGER trg_prevent_customer_wallet_transaction_mutation
  BEFORE UPDATE OR DELETE ON public.customer_wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION private.prevent_customer_wallet_transaction_mutation();

DROP TRIGGER IF EXISTS trg_prevent_customer_wallet_transaction_truncate ON public.customer_wallet_transactions;
CREATE TRIGGER trg_prevent_customer_wallet_transaction_truncate
  BEFORE TRUNCATE ON public.customer_wallet_transactions
  FOR EACH STATEMENT EXECUTE FUNCTION private.prevent_customer_wallet_transaction_mutation();

COMMIT;
