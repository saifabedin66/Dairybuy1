-- P3.3 CI repair: make private COD RPC RETURN QUERY expressions match
-- their declared text output columns exactly. Preserve function bodies,
-- security attributes, ownership and ACLs; only cast the status expressions.
--
-- Anchors are copied verbatim from the stored function bodies that precede
-- this migration. Each function is repaired even if it is in a mixed state
-- (some occurrences already cast, others not). A fully repaired function is
-- skipped; an unknown body fails closed rather than being silently ignored.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
  v_signature regprocedure;
  v_label text;
  v_anchor text;
  v_replacement text;
  v_repairs text[][] := ARRAY[
    ARRAY[
      'private.review_cod_cash_collection(uuid,text,text)',
      'review_cod_cash_collection replay status',
      'v_collection.status, v_payment.status, true;',
      'v_collection.status::text, v_payment.status, true;'
    ],
    ARRAY[
      'private.resolve_cod_collection_discrepancy(uuid,integer,text,text)',
      'resolve_cod_collection_discrepancy replay status',
      'v_collection.id,p_order_id,v_collection.status,v_payment.status,true;',
      'v_collection.id,p_order_id,v_collection.status::text,v_payment.status,true;'
    ],
    ARRAY[
      'private.get_admin_cod_financial_report(date,date,uuid,uuid)',
      'get_admin_cod_financial_report status',
      'COALESCE(c.status,''not_recorded''),COALESCE(c.amount_collected_paise,0)',
      'COALESCE(c.status,''not_recorded'')::text,COALESCE(c.amount_collected_paise,0)'
    ]
  ];
BEGIN
  FOR i IN 1 .. array_length(v_repairs, 1) LOOP
    v_signature := v_repairs[i][1]::regprocedure;
    v_label := v_repairs[i][2];
    v_anchor := v_repairs[i][3];
    v_replacement := v_repairs[i][4];

    v_definition := pg_catalog.pg_get_functiondef(v_signature);

    -- If the uncast anchor is absent, accept only an already repaired body.
    IF pg_catalog.strpos(v_definition, v_anchor) = 0 THEN
      IF pg_catalog.strpos(v_definition, v_replacement) > 0 THEN
        CONTINUE;
      END IF;
      RAISE EXCEPTION 'P3.3 repair anchor mismatch: %', v_label;
    END IF;

    -- Replace every remaining uncast occurrence, including mixed states.
    v_updated := pg_catalog.replace(v_definition, v_anchor, v_replacement);

    IF pg_catalog.strpos(v_updated, v_anchor) > 0
       OR pg_catalog.strpos(v_updated, v_replacement) = 0 THEN
      RAISE EXCEPTION 'P3.3 repair incomplete or ambiguous: %', v_label;
    END IF;

    EXECUTE v_updated;
  END LOOP;
END;
$migration$;

COMMIT;
