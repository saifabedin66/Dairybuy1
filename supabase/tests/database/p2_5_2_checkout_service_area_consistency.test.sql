BEGIN;
SELECT extensions.plan(16);

SELECT extensions.ok(
  to_regprocedure('private.resolve_customer_address_service_area()') IS NOT NULL,
  'customer address resolver trigger function exists'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.resolve_customer_address_service_area()'::regprocedure),
  'customer address resolver is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.resolve_customer_address_service_area()'::regprocedure),
  'customer address resolver pins an empty search_path'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='customer_addresses_resolve_service_area' AND tgrelid='public.customer_addresses'::regclass AND NOT tgisinternal),
  'customer address writes resolve service area from the current pincode map'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='service_area_pincodes_sync_customer_addresses' AND tgrelid='public.service_area_pincodes'::regclass AND NOT tgisinternal),
  'pincode assignment changes synchronize existing customer addresses'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='service_areas_sync_customer_addresses' AND tgrelid='public.service_areas'::regclass AND NOT tgisinternal),
  'service-area activation changes synchronize existing customer addresses'
);
SELECT extensions.ok(
  pg_get_functiondef('private.resolve_customer_address_service_area()'::regprocedure) LIKE '%pg_advisory_xact_lock_shared%',
  'address writes serialize against the Primary Admin service-area management lock'
);

INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES ('c2525252-2525-4252-8252-252525252525','authenticated','authenticated','p2525-checkout@test.invalid','',now(),
        '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.service_areas(id,code,name,city,state,description,is_active)
VALUES
 ('c2525252-0000-4000-8000-000000000001','p2525-area-a','P2.5.2 Area A','Kolkata','West Bengal','test',TRUE),
 ('c2525252-0000-4000-8000-000000000002','p2525-area-b','P2.5.2 Area B','Kolkata','West Bengal','test',TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.service_area_pincodes(id,service_area_id,pincode,is_active)
VALUES
 ('c2525252-0000-4000-8000-000000000011','c2525252-0000-4000-8000-000000000001','700046',TRUE),
 ('c2525252-0000-4000-8000-000000000012','c2525252-0000-4000-8000-000000000002','700047',TRUE)
ON CONFLICT (pincode) DO UPDATE SET service_area_id=EXCLUDED.service_area_id,is_active=EXCLUDED.is_active;

INSERT INTO public.customer_addresses(
  id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default
)
VALUES (
  'c2525252-0000-4000-8000-000000000021',
  'c2525252-2525-4252-8252-252525252525',
  NULL,'home','P2.5.2 Customer','9876543210','10 P2.5.2 Test Road',
  'Kolkata','West Bengal','700046',TRUE
)
ON CONFLICT (id) DO UPDATE SET pincode=EXCLUDED.pincode,service_area_id=EXCLUDED.service_area_id;

SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  'c2525252-0000-4000-8000-000000000001'::uuid,
  'newly saved address receives the active service area for its pincode'
);

UPDATE public.service_area_pincodes
SET service_area_id='c2525252-0000-4000-8000-000000000002'
WHERE pincode='700046';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  'c2525252-0000-4000-8000-000000000002'::uuid,
  'reassigning a pincode moves saved addresses to the new active service area'
);

UPDATE public.service_area_pincodes SET is_active=FALSE WHERE pincode='700046';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  NULL::uuid,
  'deactivating a pincode clears its saved address service area'
);

UPDATE public.service_area_pincodes SET is_active=TRUE WHERE pincode='700046';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  'c2525252-0000-4000-8000-000000000002'::uuid,
  'reactivating a pincode restores its saved address service area'
);

UPDATE public.service_areas SET is_active=FALSE WHERE id='c2525252-0000-4000-8000-000000000002';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  NULL::uuid,
  'deactivating a service area clears affected saved address service areas'
);

UPDATE public.service_areas SET is_active=TRUE WHERE id='c2525252-0000-4000-8000-000000000002';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  'c2525252-0000-4000-8000-000000000002'::uuid,
  'reactivating a service area restores affected saved address service areas'
);

-- The address trigger must ignore a stale/client-supplied service_area_id.
UPDATE public.customer_addresses
SET pincode='700047',service_area_id='c2525252-0000-4000-8000-000000000001'
WHERE id='c2525252-0000-4000-8000-000000000021';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  'c2525252-0000-4000-8000-000000000002'::uuid,
  'address edits derive service area from pincode rather than trusting supplied IDs'
);

DELETE FROM public.service_area_pincodes WHERE pincode='700047';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  NULL::uuid,
  'deleting a pincode mapping clears its saved address service area'
);

UPDATE public.customer_addresses
SET pincode='700099',service_area_id='c2525252-0000-4000-8000-000000000002'
WHERE id='c2525252-0000-4000-8000-000000000021';
SELECT extensions.is(
  (SELECT service_area_id FROM public.customer_addresses WHERE id='c2525252-0000-4000-8000-000000000021'),
  NULL::uuid,
  'an unserviceable pincode clears stale service-area IDs'
);

SELECT * FROM extensions.finish();
ROLLBACK;
