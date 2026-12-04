-- P3.3 COD collection, cash handover and financial report security contract.
BEGIN;
SELECT extensions.plan(57);

SELECT extensions.ok(to_regprocedure('public.record_cod_cash_collection(uuid,integer,text,text)') IS NOT NULL,
  'COD cash recording RPC exists');
SELECT extensions.ok(to_regprocedure('public.review_cod_cash_collection(uuid,text,text)') IS NOT NULL,
  'COD collection review RPC exists');
SELECT extensions.ok(to_regprocedure('public.get_admin_cod_collection(uuid)') IS NOT NULL,
  'Admin collection detail RPC exists');
SELECT extensions.ok(to_regprocedure('public.resolve_cod_collection_discrepancy(uuid,integer,text,text)') IS NOT NULL,
  'COD discrepancy correction RPC exists');
SELECT extensions.ok(to_regprocedure('public.submit_delivery_cash_handover(uuid[],integer,uuid)') IS NOT NULL,
  'cash handover submission RPC exists');
SELECT extensions.ok(to_regprocedure('public.review_delivery_cash_handover(uuid,text,text)') IS NOT NULL,
  'cash handover review RPC exists');
SELECT extensions.ok(to_regprocedure('public.correct_delivery_cash_handover(uuid,bigint,text,text)') IS NOT NULL,
  'cash handover recount RPC exists');
SELECT extensions.ok(to_regprocedure('public.get_my_unhanded_cod_collections()') IS NOT NULL,
  'operator unhanded collection RPC exists');
SELECT extensions.ok(to_regprocedure('public.get_admin_cod_financial_report(date,date,uuid,uuid)') IS NOT NULL,
  'legacy Admin COD report RPC remains compatible');
SELECT extensions.ok(to_regprocedure('public.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)') IS NOT NULL,
  'bounded paginated Admin COD report RPC exists');

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure)
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.review_cod_cash_collection(uuid,text,text)'::regprocedure)
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure),
  'collection and review private implementations pin SECURITY DEFINER search_path');
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure)
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.review_delivery_cash_handover(uuid,text,text)'::regprocedure)
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.correct_delivery_cash_handover(uuid,bigint,text,text)'::regprocedure),
  'handover private implementations pin SECURITY DEFINER search_path');
SELECT extensions.ok(
  has_function_privilege('authenticated','public.record_cod_cash_collection(uuid,integer,text,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.review_cod_cash_collection(uuid,text,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.resolve_cod_collection_discrepancy(uuid,integer,text,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.submit_delivery_cash_handover(uuid[],integer,uuid)','EXECUTE')
  AND has_function_privilege('authenticated','public.review_delivery_cash_handover(uuid,text,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.correct_delivery_cash_handover(uuid,bigint,text,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)','EXECUTE'),
  'authenticated role can reach the guarded public cash/report RPCs');
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.record_cod_cash_collection(uuid,integer,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.review_cod_cash_collection(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.submit_delivery_cash_handover(uuid[],integer,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)','EXECUTE'),
  'anonymous role cannot invoke cash or financial report RPCs');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.record_cod_cash_collection(uuid,integer,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure),
  'authenticated cannot execute private record_cod_cash_collection; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.review_cod_cash_collection(uuid,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.review_cod_cash_collection(uuid,text,text)'::regprocedure),
  'authenticated cannot execute private review_cod_cash_collection; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.get_admin_cod_collection(uuid)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.get_admin_cod_collection(uuid)'::regprocedure),
  'authenticated cannot execute private get_admin_cod_collection; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.resolve_cod_collection_discrepancy(uuid,integer,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure),
  'authenticated cannot execute private resolve_cod_collection_discrepancy; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.submit_delivery_cash_handover(uuid[],integer,uuid)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure),
  'authenticated cannot execute private submit_delivery_cash_handover; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.review_delivery_cash_handover(uuid,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.review_delivery_cash_handover(uuid,text,text)'::regprocedure),
  'authenticated cannot execute private review_delivery_cash_handover; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.correct_delivery_cash_handover(uuid,bigint,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.correct_delivery_cash_handover(uuid,bigint,text,text)'::regprocedure),
  'authenticated cannot execute private correct_delivery_cash_handover; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.get_my_unhanded_cod_collections()','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.get_my_unhanded_cod_collections()'::regprocedure),
  'authenticated cannot execute private get_my_unhanded_cod_collections; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.get_admin_cod_financial_report(date,date,uuid,uuid)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.get_admin_cod_financial_report(date,date,uuid,uuid)'::regprocedure),
  'authenticated cannot execute private get_admin_cod_financial_report; public wrapper is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)'::regprocedure),
  'authenticated cannot execute private get_admin_cod_financial_report_page; public wrapper is SECURITY DEFINER with pinned search_path');

SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.cod_collections'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_cash_handovers'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_cash_handover_items'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.cod_collection_adjustments'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_cash_handover_adjustments'::regclass),
  'all cash ledger and adjustment tables retain RLS');
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.cod_collections','SELECT')
  AND NOT has_table_privilege('authenticated','public.delivery_cash_handovers','SELECT')
  AND NOT has_table_privilege('authenticated','public.delivery_cash_handover_items','SELECT')
  AND NOT has_table_privilege('authenticated','public.cod_collection_adjustments','SELECT')
  AND NOT has_table_privilege('authenticated','public.delivery_cash_handover_adjustments','SELECT'),
  'authenticated clients have no direct cash ledger or adjustment table reads');
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.cod_collections','SELECT')
  AND NOT has_table_privilege('anon','public.delivery_cash_handovers','SELECT')
  AND NOT has_table_privilege('anon','public.delivery_cash_handover_items','SELECT'),
  'anonymous clients have no direct cash ledger reads');

SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
    AND indexname='uq_cod_collections_one_record_per_order'),
  'one COD collection record is allowed per order');
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
    AND indexname='delivery_cash_handovers_idempotency_key_key'),
  'cash handover idempotency key is unique');
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
    AND indexname='delivery_cash_handover_items_collection_id_key'),
  'a collection cannot be submitted in multiple handover batches');
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='delivery_cash_handovers'
      AND column_name='request_fingerprint' AND is_nullable='NO'),
  'handover stores a mandatory request fingerprint for payload-bound replay');

SELECT extensions.ok(
  position('FOR UPDATE' IN pg_get_functiondef('private.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure))>0
  AND position('status<>''delivered''' IN pg_get_functiondef('private.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure))>0,
  'cash recording locks the order and requires confirmed delivery');
SELECT extensions.ok(
  position('p_amount_collected_paise=v_order.total_paise' IN replace(pg_get_functiondef('private.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure),' ',''))>0
  AND position('status:=' IN pg_get_functiondef('private.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure))>0,
  'cash recording classifies exact versus discrepant amount without capturing payment');
SELECT extensions.ok(
  position('v_payment.status<>''pending''' IN pg_get_functiondef('private.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure))>0
  AND position('SET status = ''captured''' IN pg_get_functiondef('private.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure))=0,
  'cash recording refuses non-pending COD payment and never captures it');

SELECT extensions.ok(
  position('amount_collected_paise <> v_order.total_paise' IN pg_get_functiondef('private.review_cod_cash_collection(uuid,text,text)'::regprocedure))>0
  AND position('SET status = ''captured''' IN pg_get_functiondef('private.review_cod_cash_collection(uuid,text,text)'::regprocedure))>0,
  'collection verification requires exact cash and is the payment capture boundary');
SELECT extensions.ok(
  position('p_decision = ''reject''' IN pg_get_functiondef('private.review_cod_cash_collection(uuid,text,text)'::regprocedure))>0
  AND position('Rejection never captures or otherwise changes the pending payment.' IN pg_get_functiondef('private.review_cod_cash_collection(uuid,text,text)'::regprocedure))>0,
  'rejection is a separate audited branch and keeps payment pending');

SELECT extensions.ok(
  position('delivery_cash_handover_items' IN pg_get_functiondef('private.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure))>0
  AND position('status IN (''submitted'',''accepted'')' IN pg_get_functiondef('private.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure))>0,
  'collection discrepancy cannot be edited after cash has entered handover');
SELECT extensions.ok(
  position('INSERT INTO public.cod_collection_adjustments' IN pg_get_functiondef('private.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure))>0
  AND position('created_by' IN pg_get_functiondef('private.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure))>0,
  'collection corrections append actor-attributed evidence');
SELECT extensions.ok(
  position('PERFORM * FROM private.review_cod_cash_collection' IN pg_get_functiondef('private.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure))>0,
  'exact corrected collection is verified through the canonical payment review RPC');

SELECT extensions.ok(
  position('request_fingerprint<>v_fingerprint' IN replace(pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure),' ',''))>0,
  'same handover key with a changed collection set or amount is rejected');
SELECT extensions.ok(
  position('v_existing.request_fingerprint<>v_fingerprint' IN replace(pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure),' ',''))>0
  AND position('RETURN QUERY SELECT v_existing.id' IN pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure))>0,
  'identical handover request safely replays the existing batch');
SELECT extensions.ok(
  position('pg_advisory_xact_lock' IN pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure))>0,
  'concurrent first submissions using the same idempotency key are serialized before lookup'
);
SELECT extensions.ok(
  position('A handover batch must use one delivery date, slot and service area' IN pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure))>0
  AND position('da.staff_id=v_actor' IN pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure))>0,
  'handover requires authenticated operator ownership and one delivery group');

SELECT extensions.ok(
  position('p_received_amount_paise::bigint' IN replace(pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure),' ',''))>0,
  'handover result casts received paise to its declared bigint output'
);

SELECT extensions.ok(
  position('v_handover.received_amount_paise<>v_handover.expected_amount_paise' IN replace(pg_get_functiondef('private.review_delivery_cash_handover(uuid,text,text)'::regprocedure),' ',''))>0,
  'handover acceptance requires exact physical cash amount');
SELECT extensions.ok(
  position('payments' IN pg_get_functiondef('private.review_delivery_cash_handover(uuid,text,text)'::regprocedure))=0,
  'handover acceptance/dispute never mutates COD payment');
SELECT extensions.ok(
  position('INSERT INTO public.delivery_cash_handover_adjustments' IN pg_get_functiondef('private.correct_delivery_cash_handover(uuid,bigint,text,text)'::regprocedure))>0
  AND position('status=''submitted''' IN replace(pg_get_functiondef('private.correct_delivery_cash_handover(uuid,bigint,text,text)'::regprocedure),' ',''))>0,
  'disputed handover recount appends evidence and returns batch to submitted review');

SELECT extensions.ok(
  position('p_to_date-p_from_date>366' IN replace(pg_get_functiondef('private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)'::regprocedure),' ',''))>0
  AND position('p_limit>100' IN replace(pg_get_functiondef('private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)'::regprocedure),' ',''))>0
  AND position('LIMIT p_limit OFFSET p_offset' IN pg_get_functiondef('private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)'::regprocedure))>0,
  'paginated report enforces bounded date range, page size and offset');
SELECT extensions.ok(
  position('count(*) OVER()' IN pg_get_functiondef('private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)'::regprocedure))>0
  AND position('p_service_area_id' IN pg_get_functiondef('private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)'::regprocedure))>0
  AND position('p_staff_id' IN pg_get_functiondef('private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)'::regprocedure))>0,
  'paginated report returns total count and supports area/operator isolation');
SELECT extensions.ok(
  position('Asia/Kolkata' IN pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure))>0
  AND position('cod_cash_handover.submitted' IN pg_get_functiondef('private.submit_delivery_cash_handover(uuid[],integer,uuid)'::regprocedure))>0,
  'handover numbering uses Kolkata business date and writes an audit event');

-- Fixture-backed authorization and idempotency regression.
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('c1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('c2222222-2222-4222-8222-222222222222','authenticated','authenticated',
   'p3-cash-customer@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='c1111111-1111-4111-8111-111111111111';

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('c2222222-0000-4000-8000-000000000001','c2222222-2222-4222-8222-222222222222',
   '00000000-0000-0000-0000-000000000001','home','P3 cash test','9000000033',
   'P3 cash test address','Kolkata','West Bengal','700046',true);

INSERT INTO public.orders
  (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,idempotency_key,
   order_type,status,subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method)
VALUES
  ('c2222222-0000-4000-8000-000000000002','c2222222-2222-4222-8222-222222222222',
   'c2222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   'c2222222-aaaa-4aaa-8aaa-000000000002','one_time','delivered',10000,0,10000,'pending','cod'),
  ('c2222222-0000-4000-8000-000000000003','c2222222-2222-4222-8222-222222222222',
   'c2222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   'c2222222-aaaa-4aaa-8aaa-000000000003','one_time','delivered',12000,0,12000,'pending','cod');

INSERT INTO public.order_items
  (order_id,product_variant_id,quantity,unit_price_paise,total_price_paise)
VALUES
  ('c2222222-0000-4000-8000-000000000002','milk-cow-500ml',1,10000,10000),
  ('c2222222-0000-4000-8000-000000000003','milk-cow-500ml',1,12000,12000);

INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
VALUES
  ('c2222222-0000-4000-8000-000000000002',10000,'INR','cod','pending','cod'),
  ('c2222222-0000-4000-8000-000000000003',12000,'INR','cod','pending','cod');

SELECT set_config('request.jwt.claim.sub','c1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_my_unhanded_cod_collections()),
  0,
  'unhanded COD collection RPC executes with its declared result shape for the Primary Admin');

SELECT extensions.is(
  (SELECT was_replayed FROM public.record_cod_cash_collection(
    'c2222222-0000-4000-8000-000000000002',10000,'P3-ADMIN-RECEIPT','Primary Admin cash collection test')),
  false,
  'Primary Admin can record an eligible delivered COD collection through the public RPC'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.record_cod_cash_collection(
    'c2222222-0000-4000-8000-000000000002',10000,'P3-ADMIN-RECEIPT','Primary Admin cash collection test')),
  true,
  'identical Primary Admin collection retry is idempotently replayed'
);

SELECT extensions.is(
  (SELECT collection_status FROM public.get_admin_cod_collection(
    'c2222222-0000-4000-8000-000000000002')),
  'collected',
  'Primary Admin collection detail RPC returns the declared text status'
);

SELECT set_config('request.jwt.claim.sub','c2222222-2222-4222-8222-222222222222',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c2222222-2222-4222-8222-222222222222","role":"authenticated"}',true);

SELECT extensions.throws_ok(
  $$SELECT * FROM public.record_cod_cash_collection(
    'c2222222-0000-4000-8000-000000000003',12000,NULL,'customer must not collect cash')$$,
  '42501',
  'Only the assigned delivery staff or owner/admin can record this collection',
  'ordinary customer cannot record COD cash'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.review_cod_cash_collection(
    'c2222222-0000-4000-8000-000000000002','verify','unauthorized customer review')$$,
  '42501',
  'Only owner/admin can review COD cash collections',
  'ordinary customer cannot verify COD cash'
);

SELECT set_config('request.jwt.claim.sub','c1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);

SELECT extensions.is(
  (SELECT payment_status::text FROM public.review_cod_cash_collection(
    'c2222222-0000-4000-8000-000000000002','verify','Primary Admin verified exact cash')),
  'captured',
  'Primary Admin can verify an exact collection and capture the COD payment'
);

RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
