-- Delivery windows are finalized product rules, not editable Admin configuration.
-- Keep this as a forward-only migration: earlier migrations may already be
-- recorded in Dev and must never be rewritten.
BEGIN;

ALTER TABLE public.delivery_slots
  ADD CONSTRAINT delivery_slots_fixed_schedule_check
  CHECK (
    (id = '00000000-0000-0000-0000-000000000011'::uuid
     AND label = 'Morning'
     AND start_time = TIME '08:00'
     AND end_time = TIME '11:00'
     AND order_cutoff_time = TIME '07:00'
     AND cancellation_deadline_time = TIME '07:00'
     AND is_active = TRUE)
    OR
    (id = '00000000-0000-0000-0000-000000000012'::uuid
     AND label = 'Evening'
     AND start_time = TIME '17:00'
     AND end_time = TIME '21:00'
     AND order_cutoff_time = TIME '16:00'
     AND cancellation_deadline_time = TIME '16:00'
     AND is_active = TRUE)
  );

COMMIT;
