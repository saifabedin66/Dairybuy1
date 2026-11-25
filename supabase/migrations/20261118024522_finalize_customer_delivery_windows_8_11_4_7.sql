BEGIN;

-- Final customer-facing delivery windows approved by the owner.
-- Preserve the existing same-day order cut-offs and cancellation deadlines.
UPDATE public.delivery_slots
SET label = 'Morning (8 AM - 11 AM)',
    start_time = TIME '08:00',
    end_time = TIME '11:00'
WHERE slot_code = 'morning_slot';

UPDATE public.delivery_slots
SET label = 'Evening (4 PM - 7 PM)',
    start_time = TIME '16:00',
    end_time = TIME '19:00'
WHERE slot_code = 'evening_slot';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.delivery_slots
      WHERE is_active = TRUE
        AND ((slot_code = 'morning_slot' AND start_time = TIME '08:00' AND end_time = TIME '11:00')
          OR (slot_code = 'evening_slot' AND start_time = TIME '16:00' AND end_time = TIME '19:00'))) <> 2 THEN
    RAISE EXCEPTION 'Dairybuy final delivery slot configuration was not applied exactly';
  END IF;
END;
$$;

COMMIT;