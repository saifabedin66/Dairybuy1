BEGIN;

-- Owner-approved Dairybuy delivery policy.
-- Keep order cutoffs separate from cancellation deadlines; only customer-facing
-- slot start/end values are exposed by the public delivery-slots endpoint.
UPDATE public.delivery_slots
SET label = 'Morning',
    start_time = TIME '08:00',
    end_time = TIME '11:00',
    cancellation_deadline_time = TIME '07:00'
WHERE slot_code = 'morning_slot';

UPDATE public.delivery_slots
SET label = 'Evening',
    start_time = TIME '17:00',
    end_time = TIME '21:00',
    cancellation_deadline_time = TIME '16:00'
WHERE slot_code = 'evening_slot';

DO $validation$
BEGIN
  IF (
    SELECT count(*)
    FROM public.delivery_slots
    WHERE is_active
      AND (
        (slot_code = 'morning_slot'
          AND label = 'Morning'
          AND start_time = TIME '08:00'
          AND end_time = TIME '11:00'
          AND cancellation_deadline_time = TIME '07:00')
        OR
        (slot_code = 'evening_slot'
          AND label = 'Evening'
          AND start_time = TIME '17:00'
          AND end_time = TIME '21:00'
          AND cancellation_deadline_time = TIME '16:00')
      )
  ) <> 2 THEN
    RAISE EXCEPTION 'Dairybuy delivery windows or cancellation deadlines do not match the approved policy';
  END IF;
END;
$validation$;

COMMIT;
