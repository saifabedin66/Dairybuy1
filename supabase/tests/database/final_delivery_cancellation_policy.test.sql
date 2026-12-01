BEGIN;
SELECT plan(5);

SELECT is(
  (SELECT count(*)::integer FROM public.delivery_slots
   WHERE is_active AND slot_code='morning_slot'
     AND label='Morning' AND start_time=TIME '08:00'
     AND end_time=TIME '11:00' AND cancellation_deadline_time=TIME '07:00'),
  1,
  'morning delivery is 8 AM to 11 AM and cancellation cutoff is 7 AM'
);

SELECT is(
  (SELECT count(*)::integer FROM public.delivery_slots
   WHERE is_active AND slot_code='evening_slot'
     AND label='Evening' AND start_time=TIME '17:00'
     AND end_time=TIME '21:00' AND cancellation_deadline_time=TIME '16:00'),
  1,
  'evening delivery is 5 PM to 9 PM and cancellation cutoff is 4 PM'
);

SELECT ok(
  (SELECT order_cutoff_time IS NOT NULL
   FROM public.delivery_slots WHERE slot_code='morning_slot' AND is_active),
  'morning order cutoff remains a separately configured field'
);

SELECT ok(
  (SELECT order_cutoff_time IS NOT NULL
   FROM public.delivery_slots WHERE slot_code='evening_slot' AND is_active),
  'evening order cutoff remains a separately configured field'
);

SELECT ok(
  position(
    'v_local_time>v_slot.cancellation_deadline_time'
    IN replace(pg_get_functiondef('private.cancel_subscription(uuid,text)'::regprocedure), ' ', '')
  ) > 0,
  'subscription cancellation remains allowed at the exact cutoff and is blocked only after it'
);

SELECT * FROM finish();
ROLLBACK;
