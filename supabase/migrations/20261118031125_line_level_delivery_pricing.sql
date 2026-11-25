-- Dairybuy: split product value from one delivery component per cart line.
-- Existing historical order snapshots are intentionally untouched.
BEGIN;

ALTER TABLE public.cart_items
  ADD COLUMN IF NOT EXISTS delivery_fee_paise integer NOT NULL DEFAULT 0;
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS delivery_fee_paise integer NOT NULL DEFAULT 0;

ALTER TABLE public.cart_items
  ADD CONSTRAINT chk_cart_items_delivery_fee_nonnegative
  CHECK (delivery_fee_paise >= 0);
ALTER TABLE public.order_items
  ADD CONSTRAINT chk_order_items_delivery_fee_nonnegative
  CHECK (delivery_fee_paise >= 0);

COMMENT ON COLUMN public.cart_items.unit_price_paise IS
  'Product amount for the selected delivery volume, excluding the one-time line delivery component.';
COMMENT ON COLUMN public.cart_items.delivery_fee_paise IS
  'Delivery component charged once for this cart line, independent of quantity.';
COMMENT ON COLUMN public.order_items.unit_price_paise IS
  'Product amount for the selected delivery volume, excluding the one-time line delivery component.';
COMMENT ON COLUMN public.order_items.delivery_fee_paise IS
  'Immutable delivery component charged once for this order line, independent of quantity. Historical rows retain their original inclusive unit_price snapshot and have zero in this new field.';

-- Replace the authenticated cart RPC without changing its owner-scoped atomic contract.
DO $migration$
DECLARE
  v_definition text;
  v_old text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.sync_active_cart(jsonb)'::regprocedure);

  v_old := 'unit_price_paise integer,' || pg_catalog.chr(10) || '      quantity_litres numeric';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'sync_active_cart signature changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'unit_price_paise integer,' || pg_catalog.chr(10) ||
    '      delivery_fee_paise integer,' || pg_catalog.chr(10) ||
    '      quantity_litres numeric');

  v_old := 'OR item.unit_price_paise IS NULL OR item.unit_price_paise < 0';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'sync_active_cart validation contract changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    v_old || pg_catalog.chr(10) ||
    '       OR item.delivery_fee_paise IS NULL OR item.delivery_fee_paise < 0');

  v_old := 'quantity, unit_price_paise, quantity_litres';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'sync_active_cart insert contract changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'quantity, unit_price_paise, delivery_fee_paise, quantity_litres');

  v_old := 'item.quantity, item.unit_price_paise, item.quantity_litres';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'sync_active_cart insert values changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'item.quantity, item.unit_price_paise, item.delivery_fee_paise, item.quantity_litres');

  EXECUTE v_definition;
END;
$migration$;

-- Database trigger remains the final authority for both price components.
DO $migration$
DECLARE
  v_definition text;
  v_old text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('private.validate_cart_item_snapshot()'::regprocedure);

  v_old := '  v_final_price integer;';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'cart price trigger declaration changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    v_old || pg_catalog.chr(10) ||
    '  v_purchase_price integer;' || pg_catalog.chr(10) ||
    '  v_delivery_component integer;' || pg_catalog.chr(10) ||
    '  v_expected_fee integer;');

  v_old := 'variant.is_orderable, variant.unit_quantity, variant.final_price_paise';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'cart price trigger variant query changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'variant.is_orderable, variant.unit_quantity, variant.purchase_price_paise, ' ||
    'variant.sheet_delivery_component_paise, variant.final_price_paise');

  v_old := 'v_variant_orderable, v_variant_quantity, v_final_price';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'cart price trigger variant target changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'v_variant_orderable, v_variant_quantity, v_purchase_price, v_delivery_component, v_final_price');

  v_old := 'IF v_final_price IS NULL OR v_final_price <= 0 OR NEW.unit_price_paise <> v_final_price THEN';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'catalogue price validation changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'IF v_purchase_price IS NULL OR v_delivery_component IS NULL OR v_purchase_price <= 0 ' ||
    'OR v_delivery_component < 0 OR v_final_price IS DISTINCT FROM (v_purchase_price + v_delivery_component) ' ||
    'OR NEW.unit_price_paise IS DISTINCT FROM v_purchase_price ' ||
    'OR NEW.delivery_fee_paise IS DISTINCT FROM v_delivery_component THEN');

  v_old := '  IF NEW.quantity_litres = 0.5 THEN' || pg_catalog.chr(10) ||
    '    v_expected_price := v_half_total;' || pg_catalog.chr(10) ||
    '  ELSE' || pg_catalog.chr(10) ||
    '    v_whole_litres := pg_catalog.floor(NEW.quantity_litres)::integer;' || pg_catalog.chr(10) ||
    '    v_has_half := NEW.quantity_litres - v_whole_litres = 0.5;' || pg_catalog.chr(10) ||
    '    v_expected_price := (v_whole_litres * v_one_base)' || pg_catalog.chr(10) ||
    '      + CASE WHEN v_has_half THEN v_half_base ELSE 0 END' || pg_catalog.chr(10) ||
    '      + v_one_fee;' || pg_catalog.chr(10) ||
    '  END IF;' || pg_catalog.chr(10) || pg_catalog.chr(10) ||
    '  IF NEW.unit_price_paise IS DISTINCT FROM v_expected_price THEN';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'milk price trigger calculation changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '  IF NEW.quantity_litres = 0.5 THEN' || pg_catalog.chr(10) ||
    '    v_expected_price := v_half_base;' || pg_catalog.chr(10) ||
    '    v_expected_fee := v_half_fee;' || pg_catalog.chr(10) ||
    '  ELSE' || pg_catalog.chr(10) ||
    '    v_whole_litres := pg_catalog.floor(NEW.quantity_litres)::integer;' || pg_catalog.chr(10) ||
    '    v_has_half := NEW.quantity_litres - v_whole_litres = 0.5;' || pg_catalog.chr(10) ||
    '    v_expected_price := (v_whole_litres * v_one_base)' || pg_catalog.chr(10) ||
    '      + CASE WHEN v_has_half THEN v_half_base ELSE 0 END;' || pg_catalog.chr(10) ||
    '    v_expected_fee := v_one_fee;' || pg_catalog.chr(10) ||
    '  END IF;' || pg_catalog.chr(10) || pg_catalog.chr(10) ||
    '  IF NEW.unit_price_paise IS DISTINCT FROM v_expected_price ' ||
    'OR NEW.delivery_fee_paise IS DISTINCT FROM v_expected_fee THEN');

  EXECUTE v_definition;
END;
$migration$;

DROP TRIGGER IF EXISTS cart_items_validate_snapshot ON public.cart_items;
CREATE TRIGGER cart_items_validate_snapshot
  BEFORE INSERT OR UPDATE OF cart_id, product_variant_id, vendor_id, milk_type,
    quantity, quantity_litres, unit_price_paise, delivery_fee_paise
  ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION private.validate_cart_item_snapshot();

-- COD checkout recalculates live prices and persists a line-level fee snapshot.
-- The installed RPC is transformed only at guarded, exact source fragments so its
-- idempotency, ownership, serviceability, cutoff, stock locking and payment flow remain intact.
DO $migration$
DECLARE
  v_definition text;
  v_old text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  );

  v_old := '  v_price integer;';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD price declarations changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    v_old || pg_catalog.chr(10) ||
    '  v_fee integer;' || pg_catalog.chr(10) ||
    '  v_subtotal bigint := 0;' || pg_catalog.chr(10) ||
    '  v_delivery_total bigint := 0;' || pg_catalog.chr(10) ||
    '  v_line_total integer;');

  v_old := 'quantity integer, litres numeric, unit_price integer, line_total integer,';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD temporary line schema changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'quantity integer, litres numeric, unit_price integer, delivery_fee integer, line_total integer,');

  v_old := '    v_price:=0; v_vendor.name:=NULL; v_half.id:=NULL; v_one.id:=NULL;';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD line initialization changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '    v_price:=0; v_fee:=0; v_vendor.name:=NULL; v_half.id:=NULL; v_one.id:=NULL;');

  v_old := '         v_variant.final_price_paise IS NULL OR v_variant.final_price_paise<=0 THEN';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD catalogue validation changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '         v_variant.final_price_paise IS NULL OR v_variant.purchase_price_paise IS NULL OR ' ||
    'v_variant.sheet_delivery_component_paise IS NULL OR v_variant.purchase_price_paise<=0 OR ' ||
    'v_variant.sheet_delivery_component_paise<0 OR ' ||
    'v_variant.final_price_paise<>(v_variant.purchase_price_paise+v_variant.sheet_delivery_component_paise) THEN');

  v_old := '      v_price:=v_variant.final_price_paise;';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD catalogue price assignment changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '      v_price:=v_variant.purchase_price_paise;' || pg_catalog.chr(10) ||
    '      v_fee:=v_variant.sheet_delivery_component_paise;');

  v_old := '      IF v_line.quantity_litres=0.5 THEN v_price:=v_half_price+v_half_fee;' || pg_catalog.chr(10) ||
    '      ELSE v_price:=pg_catalog.floor(v_line.quantity_litres)::integer*v_one_price+' || pg_catalog.chr(10) ||
    '        CASE WHEN v_line.quantity_litres-pg_catalog.floor(v_line.quantity_litres)=0.5 THEN v_half_price ELSE 0 END+v_one_fee;' || pg_catalog.chr(10) ||
    '      END IF;';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD milk calculation changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '      IF v_line.quantity_litres=0.5 THEN' || pg_catalog.chr(10) ||
    '        v_price:=v_half_price; v_fee:=v_half_fee;' || pg_catalog.chr(10) ||
    '      ELSE' || pg_catalog.chr(10) ||
    '        v_price:=pg_catalog.floor(v_line.quantity_litres)::integer*v_one_price+' ||
    ' CASE WHEN v_line.quantity_litres-pg_catalog.floor(v_line.quantity_litres)=0.5 THEN v_half_price ELSE 0 END;' || pg_catalog.chr(10) ||
    '        v_fee:=v_one_fee;' || pg_catalog.chr(10) ||
    '      END IF;');

  v_old := '    IF v_price<=0 OR v_price*v_line.quantity>2147483647 THEN RAISE EXCEPTION ''Calculated price invalid'' USING ERRCODE=''23514''; END IF;' || pg_catalog.chr(10) ||
    '    v_total:=v_total+(v_price*v_line.quantity);' || pg_catalog.chr(10) ||
    '    IF v_total>2147483647 THEN RAISE EXCEPTION ''Order total exceeds supported limit'' USING ERRCODE=''22003''; END IF;' || pg_catalog.chr(10) ||
    '    INSERT INTO pg_temp.dby_checkout_lines VALUES(' || pg_catalog.chr(10) ||
    '      v_variant.id,v_line.vendor_id,v_line.milk_type,v_line.quantity,v_litres,v_price,v_price*v_line.quantity,';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD line total and snapshot block changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '    IF v_price<=0 OR v_fee<0 OR v_price::bigint*v_line.quantity+v_fee>2147483647 THEN RAISE EXCEPTION ''Calculated price invalid'' USING ERRCODE=''23514''; END IF;' || pg_catalog.chr(10) ||
    '    v_line_total:=(v_price::bigint*v_line.quantity+v_fee)::integer;' || pg_catalog.chr(10) ||
    '    v_subtotal:=v_subtotal+(v_price::bigint*v_line.quantity);' || pg_catalog.chr(10) ||
    '    v_delivery_total:=v_delivery_total+v_fee;' || pg_catalog.chr(10) ||
    '    v_total:=v_total+v_line_total;' || pg_catalog.chr(10) ||
    '    IF v_total>2147483647 OR v_subtotal>2147483647 OR v_delivery_total>2147483647 THEN RAISE EXCEPTION ''Order total exceeds supported limit'' USING ERRCODE=''22003''; END IF;' || pg_catalog.chr(10) ||
    '    INSERT INTO pg_temp.dby_checkout_lines VALUES(' || pg_catalog.chr(10) ||
    '      v_variant.id,v_line.vendor_id,v_line.milk_type,v_line.quantity,v_litres,v_price,v_fee,v_line_total,');

  v_old := '''one_time'',''pending_confirmation'',v_total::integer,0,v_total::integer,''pending'',''cod'',';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD order header insert changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '''one_time'',''pending_confirmation'',v_subtotal::integer,v_delivery_total::integer,v_total::integer,''pending'',''cod'',');

  v_old := 'INSERT INTO public.order_items(order_id,product_variant_id,vendor_id,milk_type,quantity,unit_price_paise,total_price_paise,';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD order item insert changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'INSERT INTO public.order_items(order_id,product_variant_id,vendor_id,milk_type,quantity,unit_price_paise,delivery_fee_paise,total_price_paise,');

  v_old := 'VALUES(v_order,v_saved.variant_id,v_saved.vendor_id,v_saved.milk_type,v_saved.quantity,v_saved.unit_price,v_saved.line_total,';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD order item values changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    'VALUES(v_order,v_saved.variant_id,v_saved.vendor_id,v_saved.milk_type,v_saved.quantity,v_saved.unit_price,v_saved.delivery_fee,v_saved.line_total,');

  EXECUTE v_definition;
END;
$migration$;

COMMIT;
