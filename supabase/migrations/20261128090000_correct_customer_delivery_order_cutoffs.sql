BEGIN;

-- Match the existing customer delivery contract and regression suite:
-- Morning delivery (08:00–11:00): order cutoff 07:00; cancellation deadline 07:00.
-- Evening delivery (17:00–21:00): order cutoff 16:00; cancellation deadline 16:00.

UPDATE public.delivery_slots
SET order_cutoff_time = TIME '07:00'
WHERE slot_code = 'morning_slot';

UPDATE public.delivery_slots
SET order_cutoff_time = TIME '16:00'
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
          AND order_cutoff_time = TIME '07:00'
          AND cancellation_deadline_time = TIME '07:00')
        OR
        (slot_code = 'evening_slot'
          AND start_time = TIME '17:00'
          AND end_time = TIME '21:00'
          AND order_cutoff_time = TIME '16:00'
          AND cancellation_deadline_time = TIME '16:00')
      )
  ) <> 2 THEN
    RAISE EXCEPTION 'Customer delivery windows, order cutoffs or cancellation deadlines do not match the approved policy';
  END IF;
END;
$validation$;

COMMIT;
