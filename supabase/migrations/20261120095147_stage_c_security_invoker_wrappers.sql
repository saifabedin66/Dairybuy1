-- Stage C follow-up: keep SECURITY DEFINER privilege in private implementations,
-- not in the exposed public SQL wrappers. Each private implementation is
-- authenticated and performs identity/ownership/role checks.
BEGIN;
SET LOCAL search_path = pg_catalog, public, private;

REVOKE USAGE ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

DO $migration$
DECLARE
  v_wrapper record;
  v_target_count integer;
BEGIN
  FOR v_wrapper IN
    SELECT
      p.proname AS wrapper_name,
      oidvectortypes(p.proargtypes) AS argument_types,
      substring(
        p.prosrc
        FROM '(?:FROM|SELECT) private\.([a-z_][a-z0-9_]*)[[:space:]]*\('
      ) AS target_name,
      p.proargtypes
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    JOIN pg_language AS l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND l.lanname = 'sql'
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND p.prosrc ~ '(FROM|SELECT)[[:space:]]+private\.'
    ORDER BY p.proname
  LOOP
    SELECT count(*)::integer
    INTO v_target_count
    FROM pg_proc AS target
    WHERE target.pronamespace = 'private'::regnamespace
      AND target.proname = v_wrapper.target_name
      AND target.proargtypes = v_wrapper.proargtypes
      AND target.prosecdef
      AND target.prosrc ILIKE '%auth.uid()%'
      AND (target.prosrc ILIKE '%raise exception%' OR target.prosrc ILIKE '%42501%');

    IF v_target_count <> 1 THEN
      RAISE EXCEPTION
        'Refusing to convert public wrapper %. Private target % must be unique, SECURITY DEFINER, and enforce authenticated identity',
        v_wrapper.wrapper_name, v_wrapper.target_name;
    END IF;

    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION private.%I(%s) TO authenticated',
      v_wrapper.target_name,
      v_wrapper.argument_types
    );

    EXECUTE format(
      'ALTER FUNCTION public.%I(%s) SECURITY INVOKER',
      v_wrapper.wrapper_name,
      v_wrapper.argument_types
    );
  END LOOP;
END;
$migration$;

COMMIT;
