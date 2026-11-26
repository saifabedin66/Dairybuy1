BEGIN;

DO $test$
DECLARE
  v_morning public.delivery_slots%ROWTYPE;
  v_evening public.delivery_slots%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_morning
  FROM public.delivery_slots WHERE slot_code = 'morning_slot' AND is_active;

  SELECT * INTO STRICT v_evening
  FROM public.delivery_slots WHERE slot_code = 'evening_slot' AND is_active;

  IF v_morning.start_time <> TIME '08:00'
     OR v_morning.end_time <> TIME '11:00'
     OR v_morning.cancellation_deadline_time <> TIME '07:00' THEN
    RAISE EXCEPTION 'Morning delivery policy mismatch';
  END IF;

  IF v_evening.start_time <> TIME '17:00'
     OR v_evening.end_time <> TIME '21:00'
     OR v_evening.cancellation_deadline_time <> TIME '16:00' THEN
    RAISE EXCEPTION 'Evening delivery policy mismatch';
  END IF;

  IF v_morning.order_cutoff_time IS NULL
     OR v_evening.order_cutoff_time IS NULL THEN
    RAISE EXCEPTION 'Order cutoffs must remain independently configured';
  END IF;
END;
$test$;

ROLLBACK;
