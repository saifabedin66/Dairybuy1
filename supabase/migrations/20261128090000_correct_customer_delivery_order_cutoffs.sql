BEGIN;

-- Keep order cutoffs separate from cancellation deadlines.
-- Morning delivery (08:00–11:00): orders close at midnight at the start of
-- the delivery day (the previous day ends immediately before this cutoff).
-- Evening delivery (17:00–21:00): orders close at 15:00 on the delivery day.
-- Cancellation remains independently available until 07:00 and 16:00.

UPDATE public.delivery_slots
SET order_cutoff_time = TIME '00:00'
WHERE slot_code = 'morning_slot';

UPDATE public.delivery_slots
SET order_cutoff_time = TIME '15:00'
WHERE slot_code = 'evening_slot';

DO $validation$
BEGIN
  IF (
    SELECT count(*)
    FROM public.delivery_slots
    WHERE is_active
      AND (
        (slot_code = 'morning_slot'
          AND start_time = TIME '08:00'
          AND end_time = TIME '11:00'
          AND order_cutoff_time = TIME '00:00'
          AND cancellation_deadline_time = TIME '07:00')
        OR
        (slot_code = 'evening_slot'
          AND start_time = TIME '17:00'
          AND end_time = TIME '21:00'
          AND order_cutoff_time = TIME '15:00'
          AND cancellation_deadline_time = TIME '16:00')
      )
  ) <> 2 THEN
    RAISE EXCEPTION 'Delivery windows, order cutoffs or cancellation deadlines do not match the approved customer policy';
  END IF;
END;
$validation$;

COMMIT;
