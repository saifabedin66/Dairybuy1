-- COD order-level delivery fee: charge the highest applicable line component once.
-- Preserve the existing SECURITY DEFINER wrapper, search_path, auth, idempotency,
-- address/slot validation, inventory reservation, and grants.
DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  ) INTO v_definition;

  v_old := $old$
    v_line_total:=(v_price::bigint*v_line.quantity+v_fee)::integer;
    v_subtotal:=v_subtotal+(v_price::bigint*v_line.quantity);
    v_delivery_total:=v_delivery_total+v_fee;
    v_total:=v_total+v_line_total;
    IF v_total>2147483647 OR v_subtotal>2147483647 OR v_delivery_total>2147483647 THEN RAISE EXCEPTION 'Order total exceeds supported limit' USING ERRCODE='22003'; END IF;
$old$;
  v_new := $new$
    v_line_total:=(v_price::bigint*v_line.quantity)::integer;
    v_subtotal:=v_subtotal+(v_price::bigint*v_line.quantity);
    v_delivery_total:=greatest(v_delivery_total,v_fee);
    v_total:=v_total+v_line_total;
    IF v_total>2147483647 OR v_subtotal>2147483647 OR v_delivery_total>2147483647 THEN RAISE EXCEPTION 'Order total exceeds supported limit' USING ERRCODE='22003'; END IF;
$new$;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'COD pricing calculation anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  v_old := $old$
  IF v_total<=0 THEN RAISE EXCEPTION 'Order total is invalid' USING ERRCODE='23514'; END IF;
$old$;
  v_new := $new$
  -- Allocate the single order-level fee to one deterministic snapshot row so
  -- existing row-level total = unit price * quantity + fee constraints remain valid.
  UPDATE pg_temp.dby_checkout_lines
    SET delivery_fee=0,line_total=(unit_price::bigint*quantity)::integer
    WHERE true;
  UPDATE pg_temp.dby_checkout_lines
    SET delivery_fee=v_delivery_total,
        line_total=(unit_price::bigint*quantity+v_delivery_total)::integer
    WHERE ctid=(
      SELECT ctid FROM pg_temp.dby_checkout_lines
      ORDER BY variant_id,COALESCE(vendor_id,''),quantity
      LIMIT 1
    );
  v_total:=v_subtotal+v_delivery_total;
  IF v_total>2147483647 OR v_subtotal>2147483647 OR v_delivery_total>2147483647 THEN
    RAISE EXCEPTION 'Order total exceeds supported limit' USING ERRCODE='22003';
  END IF;
  IF v_total<=0 THEN RAISE EXCEPTION 'Order total is invalid' USING ERRCODE='23514'; END IF;
$new$;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'COD total/snapshot anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  EXECUTE v_definition;
END;
$migration$;