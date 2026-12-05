-- P4.4 fixture-backed reservation ledger visibility checks.
BEGIN;
SELECT extensions.plan(18);

CREATE TEMP TABLE p44_context ON COMMIT DROP AS
SELECT i.id AS inventory_id,i.product_variant_id,i.service_area_id,
       p.id AS product_id,sp.pincode
FROM public.inventory i
JOIN public.product_variants pv ON pv.id=i.product_variant_id
JOIN public.products p ON p.id=pv.product_id
JOIN public.service_areas sa ON sa.id=i.service_area_id AND sa.is_active IS TRUE
JOIN public.service_area_pincodes sp ON sp.service_area_id=sa.id AND sp.is_active IS TRUE
WHERE p.product_type::text='grocery_dairy'
  AND p.is_active IS TRUE AND pv.is_orderable IS TRUE
ORDER BY i.id,sp.pincode
LIMIT 1;

CREATE TEMP TABLE p44_slot ON COMMIT DROP AS
SELECT id AS delivery_slot_id FROM public.delivery_slots
WHERE is_active IS TRUE ORDER BY start_time,id LIMIT 1;

CREATE TEMP TABLE p44_milk_variant ON COMMIT DROP AS
SELECT pv.id AS product_variant_id
FROM public.product_variants pv
JOIN public.products p ON p.id=pv.product_id
WHERE p.product_type::text IN ('standard_milk','canteen_milk')
ORDER BY pv.id LIMIT 1;

SELECT extensions.ok(EXISTS(SELECT 1 FROM p44_context) AND EXISTS(SELECT 1 FROM p44_slot),
  'disposable database has an eligible physical SKU, serviceable area and delivery slot');
SELECT extensions.ok(EXISTS(SELECT 1 FROM p44_milk_variant),
  'disposable catalogue has a milk variant for exclusion coverage');

INSERT INTO public.inventory(product_variant_id,service_area_id,available_stock,reserved_stock)
SELECT m.product_variant_id,c.service_area_id,0,0
FROM p44_milk_variant m CROSS JOIN p44_context c
ON CONFLICT (product_variant_id,service_area_id) DO NOTHING;

CREATE TEMP TABLE p44_milk_inventory ON COMMIT DROP AS
SELECT i.id AS inventory_id,i.product_variant_id
FROM public.inventory i
JOIN p44_milk_variant m ON m.product_variant_id=i.product_variant_id
CROSS JOIN p44_context c
WHERE i.service_area_id=c.service_area_id;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('c4440000-0000-4000-8000-000000000001','authenticated','authenticated',
   'Dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('c4440000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p44-reservation-customer@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles SET role='admin'
WHERE user_id='c4440000-0000-4000-8000-000000000001';

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
SELECT 'c4440000-0000-4000-8000-000000000010','c4440000-0000-4000-8000-000000000002',
       c.service_area_id,'home','P4.4 Reservation Fixture','9000000044',
       'P4.4 test address','Kolkata','West Bengal',c.pincode,true
FROM p44_context c;

CREATE TEMP TABLE p44_order_fixtures ON COMMIT DROP AS
SELECT v.order_id::uuid AS order_id,v.order_number,v.order_status::public.order_status_enum AS order_status,
       v.order_type::public.order_type_enum AS order_type,v.payment_method,v.quantity,
       CASE WHEN v.uses_milk THEN m.product_variant_id ELSE c.product_variant_id END AS product_variant_id,
       CASE WHEN v.uses_milk THEN mi.inventory_id ELSE c.inventory_id END AS inventory_id
FROM (VALUES
  ('c4440000-0000-4000-8000-000000000101','P44-A-001','confirmed','one_time','cod',5,false),
  ('c4440000-0000-4000-8000-000000000102','P44-A-002','pending_confirmation','one_time','cod',4,false),
  ('c4440000-0000-4000-8000-000000000103','P44-X-003','cancelled','one_time','cod',3,false),
  ('c4440000-0000-4000-8000-000000000104','P44-X-004','delivered','one_time','cod',2,false),
  ('c4440000-0000-4000-8000-000000000105','P44-X-005','confirmed','one_time','online',1,false),
  ('c4440000-0000-4000-8000-000000000106','P44-X-006','confirmed','one_time','cod',4,true)
) AS v(order_id,order_number,order_status,order_type,payment_method,quantity,uses_milk)
CROSS JOIN p44_context c
CROSS JOIN p44_milk_variant m
CROSS JOIN p44_milk_inventory mi;

INSERT INTO public.orders
  (id,order_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   order_type,status,subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,
   delivery_date,idempotency_key,delivery_address_snapshot,delivery_address_snapshot_source,
   delivery_address_snapshot_at)
SELECT f.order_id,f.order_number,'c4440000-0000-4000-8000-000000000002',
       'c4440000-0000-4000-8000-000000000010',c.service_area_id,s.delivery_slot_id,
       f.order_type,f.order_status,f.quantity*100,0,f.quantity*100,'pending',f.payment_method,
       (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date+1,
       ('c4440000-0000-4000-8000-'||pg_catalog.lpad((200+row_number() OVER (ORDER BY f.order_number))::text,12,'0'))::uuid,
       '{}'::jsonb,'checkout',pg_catalog.now()
FROM p44_order_fixtures f CROSS JOIN p44_context c CROSS JOIN p44_slot s;

INSERT INTO public.order_items
  (order_id,product_variant_id,quantity,unit_price_paise,total_price_paise,
   product_name_snapshot,variant_name_snapshot,brand_snapshot,pack_size_snapshot)
SELECT f.order_id,f.product_variant_id,f.quantity,100,f.quantity*100,
       CASE WHEN f.order_number='P44-A-001' THEN 'Historical P4.4 Label' ELSE 'Other P4.4 Label' END,
       'Snapshot Pack','P4.4 Brand','1 unit'
FROM p44_order_fixtures f;

INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT f.inventory_id,m.change_amount,m.movement_type,f.order_id::text,'P4.4 test ledger',
       'c4440000-0000-4000-8000-000000000001'
FROM (VALUES
  ('P44-A-001',5,'order_reservation'),('P44-A-001',-2,'order_reservation_release'),
  ('P44-A-002',1,'order_reservation'),('P44-A-002',3,'order_reservation'),
  ('P44-X-003',3,'order_reservation'),('P44-X-003',-3,'order_reservation_release'),
  ('P44-X-004',2,'order_reservation'),('P44-X-004',-2,'order_fulfilled'),
  ('P44-X-005',1,'order_reservation'),('P44-X-006',4,'order_reservation')
) AS m(order_number,change_amount,movement_type)
JOIN p44_order_fixtures f ON f.order_number=m.order_number;

SELECT set_config('request.jwt.claim.sub','c4440000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c4440000-0000-4000-8000-000000000001","role":"authenticated"}',true);

CREATE TEMP TABLE p44_result (
  order_id uuid,order_number text,delivery_date date,delivery_slot_label text,inventory_id uuid,
  product_variant_id varchar,product_label text,service_area_name text,
  initial_reserved_units integer,released_units integer,fulfilled_units integer,
  active_reserved_units integer,order_status text,has_duplicate_movements boolean,has_more boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p44_page_one (LIKE p44_result) ON COMMIT DROP;
CREATE TEMP TABLE p44_page_two (LIKE p44_result) ON COMMIT DROP;
CREATE TEMP TABLE p44_status_filter (LIKE p44_result) ON COMMIT DROP;
CREATE TEMP TABLE p44_area_filter (LIKE p44_result) ON COMMIT DROP;
GRANT SELECT ON p44_context TO authenticated;
GRANT INSERT,SELECT ON p44_result,p44_page_one,p44_page_two,p44_status_filter,p44_area_filter TO authenticated;

SET LOCAL ROLE authenticated;
INSERT INTO p44_result
SELECT * FROM public.get_admin_inventory_reservations(50,0,NULL,NULL);
INSERT INTO p44_page_one
SELECT * FROM public.get_admin_inventory_reservations(1,0,NULL,NULL);
INSERT INTO p44_page_two
SELECT * FROM public.get_admin_inventory_reservations(1,1,NULL,NULL);
INSERT INTO p44_status_filter
SELECT * FROM public.get_admin_inventory_reservations(50,0,'confirmed',NULL);
INSERT INTO p44_area_filter
SELECT * FROM public.get_admin_inventory_reservations(50,0,NULL,
  (SELECT service_area_id FROM p44_context));
RESET ROLE;

SELECT extensions.is((SELECT count(*)::integer FROM p44_result),2,
  'only active one-time COD physical grocery reservation rows are returned');
SELECT extensions.is((SELECT initial_reserved_units FROM p44_result WHERE order_number='P44-A-001'),5,
  'initial reservation units come from immutable reservation movements');
SELECT extensions.is((SELECT released_units FROM p44_result WHERE order_number='P44-A-001'),2,
  'released units are reported as a positive amount');
SELECT extensions.is((SELECT active_reserved_units FROM p44_result WHERE order_number='P44-A-001'),3,
  'outstanding reserved units subtract releases from the initial reservation');
SELECT extensions.is((SELECT active_reserved_units FROM p44_result WHERE order_number='P44-A-002'),4,
  'duplicate reservation movement quantities are summed for the active balance');
SELECT extensions.ok((SELECT has_duplicate_movements FROM p44_result WHERE order_number='P44-A-002'),
  'duplicate reservation movements are flagged for Admin review');
SELECT extensions.is((SELECT product_label FROM p44_result WHERE order_number='P44-A-001'),
  'P4.4 Brand Historical P4.4 Label Snapshot Pack 1 unit',
  'display product name comes from the immutable order item snapshot');
SELECT extensions.ok((SELECT delivery_date IS NOT NULL AND delivery_slot_label<>''
    AND service_area_name<>'' AND order_status='confirmed'
  FROM p44_result WHERE order_number='P44-A-001'),
  'reservation result includes delivery, area and current order status');
SELECT extensions.ok(NOT EXISTS (SELECT 1 FROM p44_result WHERE order_number LIKE 'P44-X-%'),
  'cancelled, delivered, non-COD and centrally supplied milk reservations are excluded');
SELECT extensions.is((SELECT count(*)::integer FROM p44_status_filter),1,
  'order-status filter narrows reservation results');
SELECT extensions.is((SELECT count(*)::integer FROM p44_area_filter),2,
  'service-area filter returns only matching physical reservations');
SELECT extensions.is((SELECT order_number FROM p44_page_one), 'P44-A-001',
  'first page uses stable order-number ordering');
SELECT extensions.ok((SELECT has_more FROM p44_page_one),
  'bounded first page signals that another page exists');
SELECT extensions.is((SELECT order_number FROM p44_page_two), 'P44-A-002',
  'offset pagination returns the next stable reservation row');
SELECT extensions.ok(NOT (SELECT has_more FROM p44_page_two),
  'last page signals that no further rows remain');

UPDATE public.user_roles SET role='customer'
WHERE user_id='c4440000-0000-4000-8000-000000000001';
SELECT set_config('request.jwt.claim.sub','c4440000-0000-4000-8000-000000000001',true);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.get_admin_inventory_reservations(50,0,NULL,NULL)$$,
  '42501',NULL,'non-Admin authenticated callers are denied by the RPC');

SELECT * FROM extensions.finish();
ROLLBACK;
