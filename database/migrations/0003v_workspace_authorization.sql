BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT USAGE ON SCHEMA gruman_security
TO gruman_app_user;

GRANT EXECUTE ON FUNCTION
gruman_security.resolve_workspace_identity(text, uuid)
TO gruman_app_user;

DO $test$
DECLARE
  v_role TEXT;
BEGIN

  IF NOT has_function_privilege(
    'gruman_app_user',
    'gruman_security.resolve_workspace_identity(text,uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Workspace permission missing';
  END IF;

  RAISE NOTICE '01 App resolver permission: PASS';

  FOREACH v_role IN ARRAY ARRAY[
    'gruman_worker_user',
    'gruman_webhook_ingestor',
    'gruman_auth_user'
  ]
  LOOP
    IF has_function_privilege(
      v_role,
      'gruman_security.resolve_workspace_identity(text,uuid)',
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Unexpected resolver permission';
    END IF;
  END LOOP;

  RAISE NOTICE '02 Runtime role isolation: PASS';

  IF has_any_column_privilege(
    'gruman_app_user',
    'public.user_sessions',
    'SELECT,INSERT,UPDATE,REFERENCES'
  ) OR has_table_privilege(
    'gruman_app_user',
    'public.user_sessions',
    'DELETE,TRUNCATE,TRIGGER'
  ) THEN
    RAISE EXCEPTION 'Direct session access exposed';
  END IF;

  RAISE NOTICE '03 Direct session access blocked: PASS';

END;
$test$;

SAVEPOINT tenant_tests;

DO $test$
DECLARE
  v_token_a TEXT :=
    replace(gen_random_uuid()::TEXT, '-', '') ||
    replace(gen_random_uuid()::TEXT, '-', '');

  v_token_b TEXT :=
    replace(gen_random_uuid()::TEXT, '-', '') ||
    replace(gen_random_uuid()::TEXT, '-', '');

  v_user_a UUID;
  v_user_b UUID;
  v_session_a UUID;
  v_session_b UUID;
  v_workspace_a UUID;
  v_workspace_b UUID;
  v_identity RECORD;

BEGIN

  SELECT g.user_id, g.session_id
  INTO v_user_a, v_session_a
  FROM gruman_security.complete_google_identity(
    'synthetic-' || gen_random_uuid()::TEXT,
    gen_random_uuid()::TEXT || '@example.invalid',
    'Tenant Test A',
    encode(sha256(convert_to(v_token_a, 'UTF8')), 'hex')
  ) g;

  SELECT g.user_id, g.session_id
  INTO v_user_b, v_session_b
  FROM gruman_security.complete_google_identity(
    'synthetic-' || gen_random_uuid()::TEXT,
    gen_random_uuid()::TEXT || '@example.invalid',
    'Tenant Test B',
    encode(sha256(convert_to(v_token_b, 'UTF8')), 'hex')
  ) g;

  SELECT id INTO STRICT v_workspace_a
  FROM public.workspaces
  WHERE owner_id = v_user_a;

  SELECT id INTO STRICT v_workspace_b
  FROM public.workspaces
  WHERE owner_id = v_user_b;

  IF v_workspace_a = v_workspace_b THEN
    RAISE EXCEPTION 'Fixture isolation failed';
  END IF;

  RAISE NOTICE '04 Independent tenant fixtures: PASS';

  EXECUTE 'SET LOCAL ROLE gruman_app_user';

  SELECT *
  INTO STRICT v_identity
  FROM gruman_security.resolve_workspace_identity(
    v_token_a,
    v_workspace_a
  );

  IF v_identity.authenticated_user_id
      IS DISTINCT FROM v_user_a
    OR v_identity.authenticated_session_id
      IS DISTINCT FROM v_session_a
    OR v_identity.authenticated_workspace_id
      IS DISTINCT FROM v_workspace_a
    OR v_identity.authenticated_workspace_role
      IS DISTINCT FROM 'owner'
  THEN
    RAISE EXCEPTION 'Owner identity mismatch';
  END IF;

  RAISE NOTICE '05 Owner identity resolution: PASS';

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      v_token_a,
      v_workspace_b
    );

    RAISE EXCEPTION 'Cross-tenant access accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '06 Cross-tenant access rejected: PASS';
  END;

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      v_token_b,
      v_workspace_a
    );

    RAISE EXCEPTION 'Reverse cross-tenant access accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '07 Reverse tenant access rejected: PASS';
  END;

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      'invalid-token',
      v_workspace_a
    );

    RAISE EXCEPTION 'Invalid token accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '08 Invalid token rejected: PASS';
  END;

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      repeat('f',64),
      v_workspace_a
    );

    RAISE EXCEPTION 'Unknown token accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '09 Unknown token rejected: PASS';
  END;

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      v_token_a,
      gen_random_uuid()
    );

    RAISE EXCEPTION 'Unknown workspace accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '10 Unknown workspace rejected: PASS';
  END;

  EXECUTE 'RESET ROLE';

  INSERT INTO public.workspace_members (
    id,
    workspace_id,
    user_id,
    role
  )
  VALUES (
    gen_random_uuid(),
    v_workspace_a,
    v_user_b,
    'editor'
  );

  EXECUTE 'SET LOCAL ROLE gruman_app_user';

  SELECT *
  INTO STRICT v_identity
  FROM gruman_security.resolve_workspace_identity(
    v_token_b,
    v_workspace_a
  );

  IF v_identity.authenticated_workspace_role
    IS DISTINCT FROM 'editor'
  THEN
    RAISE EXCEPTION 'Editor role mismatch';
  END IF;

  RAISE NOTICE '11 Editor membership resolved: PASS';

  EXECUTE 'RESET ROLE';

  UPDATE public.workspace_members
  SET role = 'viewer'
  WHERE workspace_id = v_workspace_a
    AND user_id = v_user_b;

  EXECUTE 'SET LOCAL ROLE gruman_app_user';

  SELECT *
  INTO STRICT v_identity
  FROM gruman_security.resolve_workspace_identity(
    v_token_b,
    v_workspace_a
  );

  IF v_identity.authenticated_workspace_role
    IS DISTINCT FROM 'viewer'
  THEN
    RAISE EXCEPTION 'Viewer role mismatch';
  END IF;

  RAISE NOTICE '12 Role downgrade reflected: PASS';

  EXECUTE 'RESET ROLE';

  DELETE FROM public.workspace_members
  WHERE workspace_id = v_workspace_a
    AND user_id = v_user_b;

  EXECUTE 'SET LOCAL ROLE gruman_app_user';

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      v_token_b,
      v_workspace_a
    );

    RAISE EXCEPTION 'Removed membership accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '13 Removed membership rejected: PASS';
  END;

  EXECUTE 'RESET ROLE';

  UPDATE public.user_sessions
  SET revoked_at = clock_timestamp()
  WHERE id = v_session_a;

  EXECUTE 'SET LOCAL ROLE gruman_app_user';

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      v_token_a,
      v_workspace_a
    );

    RAISE EXCEPTION 'Revoked session accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '14 Revoked session rejected: PASS';
  END;

  EXECUTE 'RESET ROLE';

  UPDATE public.users
  SET status = 'suspended'
  WHERE id = v_user_b;

  EXECUTE 'SET LOCAL ROLE gruman_app_user';

  BEGIN
    PERFORM *
    FROM gruman_security.resolve_workspace_identity(
      v_token_b,
      v_workspace_b
    );

    RAISE EXCEPTION 'Suspended account accepted';

  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE '15 Suspended account rejected: PASS';
  END;

  EXECUTE 'RESET ROLE';

END;
$test$;

SET CONSTRAINTS ALL IMMEDIATE;

ROLLBACK TO SAVEPOINT tenant_tests;

RELEASE SAVEPOINT tenant_tests;

COMMIT;
