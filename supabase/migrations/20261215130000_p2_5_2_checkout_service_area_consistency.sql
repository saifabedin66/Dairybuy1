-- P2.5.2: keep saved customer address service-area snapshots aligned with the
-- authoritative active pincode mapping used by checkout and subscription RPCs.
BEGIN;

CREATE OR REPLACE FUNCTION private.resolve_customer_address_service_area()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- Serialize address writes against Primary Admin service-area edits. The
  -- admin RPC holds the matching exclusive transaction advisory lock.
  IF pg_catalog.pg_trigger_depth() = 1 THEN
    PERFORM pg_catalog.pg_advisory_xact_lock_shared(
      pg_catalog.hashtextextended('dairybuy:service-area-management', 0)
    );
  END IF;

  SELECT sp.service_area_id
    INTO NEW.service_area_id
  FROM public.service_area_pincodes sp
  JOIN public.service_areas sa ON sa.id = sp.service_area_id
  WHERE sp.pincode = NEW.pincode
    AND sp.is_active = TRUE
    AND sa.is_active = TRUE
  LIMIT 1;

  -- An address outside the current active service map remains saved, but is
  -- explicitly non-serviceable until its pincode is assigned again.
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.sync_customer_address_service_area(p_pincode text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_pincode IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.customer_addresses ca
  SET service_area_id = (
        SELECT sp.service_area_id
        FROM public.service_area_pincodes sp
        JOIN public.service_areas sa ON sa.id = sp.service_area_id
        WHERE sp.pincode = p_pincode
          AND sp.is_active = TRUE
          AND sa.is_active = TRUE
        LIMIT 1
      ),
      updated_at = pg_catalog.now()
  WHERE ca.pincode = p_pincode
    AND ca.service_area_id IS DISTINCT FROM (
      SELECT sp.service_area_id
      FROM public.service_area_pincodes sp
      JOIN public.service_areas sa ON sa.id = sp.service_area_id
      WHERE sp.pincode = p_pincode
        AND sp.is_active = TRUE
        AND sa.is_active = TRUE
      LIMIT 1
    );
END;
$function$;

CREATE OR REPLACE FUNCTION private.sync_customer_addresses_after_pincode_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM private.sync_customer_address_service_area(OLD.pincode);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.pincode IS DISTINCT FROM NEW.pincode THEN
    PERFORM private.sync_customer_address_service_area(OLD.pincode);
  END IF;

  PERFORM private.sync_customer_address_service_area(NEW.pincode);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.sync_customer_addresses_after_service_area_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_pincode text;
BEGIN
  IF OLD.is_active IS NOT DISTINCT FROM NEW.is_active THEN
    RETURN NEW;
  END IF;

  FOR v_pincode IN
    SELECT sp.pincode
    FROM public.service_area_pincodes sp
    WHERE sp.service_area_id = NEW.id
  LOOP
    PERFORM private.sync_customer_address_service_area(v_pincode);
  END LOOP;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.resolve_customer_address_service_area() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.sync_customer_address_service_area(text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.sync_customer_addresses_after_pincode_change() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.sync_customer_addresses_after_service_area_change() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS customer_addresses_resolve_service_area ON public.customer_addresses;
CREATE TRIGGER customer_addresses_resolve_service_area
BEFORE INSERT OR UPDATE OF pincode, service_area_id
ON public.customer_addresses
FOR EACH ROW
EXECUTE FUNCTION private.resolve_customer_address_service_area();

DROP TRIGGER IF EXISTS service_area_pincodes_sync_customer_addresses ON public.service_area_pincodes;
CREATE TRIGGER service_area_pincodes_sync_customer_addresses
AFTER INSERT OR UPDATE OR DELETE
ON public.service_area_pincodes
FOR EACH ROW
EXECUTE FUNCTION private.sync_customer_addresses_after_pincode_change();

DROP TRIGGER IF EXISTS service_areas_sync_customer_addresses ON public.service_areas;
CREATE TRIGGER service_areas_sync_customer_addresses
AFTER UPDATE OF is_active
ON public.service_areas
FOR EACH ROW
EXECUTE FUNCTION private.sync_customer_addresses_after_service_area_change();

-- Repair existing saved addresses against the current active mapping.
UPDATE public.customer_addresses ca
SET service_area_id = (
      SELECT sp.service_area_id
      FROM public.service_area_pincodes sp
      JOIN public.service_areas sa ON sa.id = sp.service_area_id
      WHERE sp.pincode = ca.pincode
        AND sp.is_active = TRUE
        AND sa.is_active = TRUE
      LIMIT 1
    ),
    updated_at = pg_catalog.now()
WHERE ca.service_area_id IS DISTINCT FROM (
  SELECT sp.service_area_id
  FROM public.service_area_pincodes sp
  JOIN public.service_areas sa ON sa.id = sp.service_area_id
  WHERE sp.pincode = ca.pincode
    AND sp.is_active = TRUE
    AND sa.is_active = TRUE
  LIMIT 1
);

COMMENT ON FUNCTION private.resolve_customer_address_service_area() IS
  'Derives customer_addresses.service_area_id from the current active pincode map and serializes address writes against admin service-area edits.';
COMMENT ON FUNCTION private.sync_customer_address_service_area(text) IS
  'Synchronizes saved customer addresses to the current active service-area assignment for one pincode.';
COMMENT ON FUNCTION private.sync_customer_addresses_after_pincode_change() IS
  'Keeps saved customer address service-area IDs aligned when a pincode mapping is inserted, moved, deactivated or deleted.';
COMMENT ON FUNCTION private.sync_customer_addresses_after_service_area_change() IS
  'Keeps saved customer address service-area IDs aligned when a service area is activated or deactivated.';

COMMIT;
