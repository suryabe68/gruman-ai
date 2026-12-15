BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT SELECT (
  user_id,
  provider,
  provider_subject
)
ON public.user_oauth_identities
TO gruman_security_admin;

GRANT INSERT (
  user_id,
  provider,
  provider_subject,
  provider_email
)
ON public.user_oauth_identities
TO gruman_security_admin;

GRANT INSERT (email_verified_at)
ON public.users
TO gruman_security_admin;

CREATE FUNCTION gruman_security.complete_google_identity(
  p_subject TEXT,
  p_email TEXT,
  p_full_name TEXT,
  p_session_token_hash TEXT
)
RETURNS TABLE (
  user_id UUID,
  session_id UUID
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_user_id UUID;
  v_workspace_id UUID;
  v_session_id UUID;
BEGIN
  IF p_subject IS NULL
    OR char_length(p_subject) NOT BETWEEN 1 AND 255
    OR p_subject !~ '^[!-~]+$'
    OR p_email IS NULL
    OR octet_length(p_email) > 254
    OR p_email <> lower(btrim(p_email))
    OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    OR p_email ~ '[[:cntrl:]]'
    OR p_full_name IS NULL
    OR char_length(btrim(p_full_name)) NOT BETWEEN 1 AND 200
    OR octet_length(p_full_name) > 800
    OR p_full_name ~ '[[:cntrl:]]'
    OR p_session_token_hash IS NULL
    OR p_session_token_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      'gruman:google:subject:' || p_subject,
      0
    )
  );

  SELECT i.user_id
  INTO v_user_id
  FROM public.user_oauth_identities i
  WHERE i.provider = 'google'
    AND i.provider_subject = p_subject;

  IF v_user_id IS NOT NULL THEN

    PERFORM 1
    FROM public.users u
    WHERE u.id = v_user_id
      AND u.status = 'active'
      AND u.deleted_at IS NULL
      AND u.email_verified_at IS NOT NULL
    FOR SHARE;

    IF NOT FOUND THEN
      RETURN;
    END IF;

  ELSE

    IF EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.email = p_email
    ) THEN
      RETURN;
    END IF;

    v_user_id := gen_random_uuid();
    v_workspace_id := gen_random_uuid();

    BEGIN

      INSERT INTO public.users (
        id,
        email,
        full_name,
        email_verified_at
      )
      VALUES (
        v_user_id,
        p_email,
        btrim(p_full_name),
        clock_timestamp()
      );

      INSERT INTO public.user_oauth_identities (
        user_id,
        provider,
        provider_subject,
        provider_email
      )
      VALUES (
        v_user_id,
        'google',
        p_subject,
        p_email
      );

      INSERT INTO public.workspaces (
        id,
        owner_id,
        name,
        slug
      )
      VALUES (
        v_workspace_id,
        v_user_id,
        'Personal Workspace',
        'workspace-' || v_workspace_id::TEXT
      );

      INSERT INTO public.workspace_members (
        workspace_id,
        user_id,
        role
      )
      VALUES (
        v_workspace_id,
        v_user_id,
        'owner'
      );

    EXCEPTION
      WHEN unique_violation THEN
        RETURN;
    END;

  END IF;

  v_session_id :=
    gruman_security.create_auth_session(
      v_user_id,
      p_session_token_hash
    );

  IF v_session_id IS NULL THEN
    RAISE EXCEPTION 'Google session creation failed';
  END IF;

  RETURN QUERY
  SELECT v_user_id, v_session_id;

END;
$function$;

ALTER FUNCTION gruman_security.complete_google_identity(
  TEXT, TEXT, TEXT, TEXT
)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
  gruman_security.complete_google_identity(
    TEXT, TEXT, TEXT, TEXT
  )
FROM PUBLIC,
  gruman_auth_user,
  gruman_app_user,
  gruman_worker_user,
  gruman_webhook_ingestor;

SAVEPOINT google_mapping_tests;

DO $test$
DECLARE
  v_subject TEXT :=
    'synthetic-' || gen_random_uuid()::TEXT;

  v_email TEXT :=
    gen_random_uuid()::TEXT || '@example.invalid';

  v_user UUID;
  v_session UUID;
  v_repeat_user UUID;
  v_repeat_session UUID;
  v_count INTEGER;
  v_role TEXT;
BEGIN

  SELECT g.user_id, g.session_id
  INTO v_user, v_session
  FROM gruman_security.complete_google_identity(
    v_subject,
    v_email,
    'Synthetic Google User',
    encode(sha256(convert_to(
      gen_random_uuid()::TEXT, 'UTF8'
    )), 'hex')
  ) g;

  IF v_user IS NULL OR v_session IS NULL THEN
    RAISE EXCEPTION 'Account creation failed';
  END IF;

  RAISE NOTICE '01 Google account creation: PASS';

  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = v_user
      AND u.email_verified_at IS NOT NULL
      AND u.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Verified account missing';
  END IF;

  RAISE NOTICE '02 Verified email state: PASS';

  IF EXISTS (
    SELECT 1 FROM public.user_credentials c
    WHERE c.user_id = v_user
  ) THEN
    RAISE EXCEPTION 'Unexpected password credentials';
  END IF;

  RAISE NOTICE '03 Google-only credentials isolation: PASS';

  SELECT count(*)
  INTO v_count
  FROM public.workspaces w
  JOIN public.workspace_members m
    ON m.workspace_id = w.id
  WHERE w.owner_id = v_user
    AND m.user_id = v_user
    AND m.role = 'owner'
    AND w.credit_balance = 0
    AND w.reserved_credits = 0
    AND w.plan_tier = 'free';

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Workspace integrity failed';
  END IF;

  RAISE NOTICE '04 Personal workspace integrity: PASS';

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_oauth_identities i
    WHERE i.user_id = v_user
      AND i.provider = 'google'
      AND i.provider_subject = v_subject
  ) THEN
    RAISE EXCEPTION 'Identity mapping missing';
  END IF;

  RAISE NOTICE '05 Provider subject mapping: PASS';

  SELECT g.user_id, g.session_id
  INTO v_repeat_user, v_repeat_session
  FROM gruman_security.complete_google_identity(
    v_subject,
    v_email,
    'Synthetic Google User',
    encode(sha256(convert_to(
      gen_random_uuid()::TEXT, 'UTF8'
    )), 'hex')
  ) g;

  IF v_repeat_user IS DISTINCT FROM v_user
    OR v_repeat_session IS NULL
    OR v_repeat_session = v_session
  THEN
    RAISE EXCEPTION 'Existing identity login failed';
  END IF;

  RAISE NOTICE '06 Existing identity login: PASS';

  SELECT count(*)
  INTO v_count
  FROM public.workspaces w
  WHERE w.owner_id = v_user;

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Duplicate workspace created';
  END IF;

  RAISE NOTICE '07 Duplicate workspace prevention: PASS';

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_google_identity(
      v_subject || '-different',
      v_email,
      'Different Identity',
      repeat('a', 64)
    )
  ) THEN
    RAISE EXCEPTION 'Unsafe email-based account linking';
  END IF;

  RAISE NOTICE '08 Email collision rejected: PASS';

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_google_identity(
      'invalid subject',
      v_email,
      'Invalid Identity',
      repeat('b', 64)
    )
  ) THEN
    RAISE EXCEPTION 'Invalid subject accepted';
  END IF;

  RAISE NOTICE '09 Invalid subject rejected: PASS';

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_google_identity(
      v_subject,
      v_email,
      'Synthetic User',
      'invalid'
    )
  ) THEN
    RAISE EXCEPTION 'Invalid session hash accepted';
  END IF;

  RAISE NOTICE '10 Invalid session hash rejected: PASS';

  UPDATE public.users
  SET status = 'suspended'
  WHERE id = v_user;

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_google_identity(
      v_subject,
      v_email,
      'Synthetic User',
      repeat('c', 64)
    )
  ) THEN
    RAISE EXCEPTION 'Suspended account accepted';
  END IF;

  RAISE NOTICE '11 Suspended account rejected: PASS';

  UPDATE public.users
  SET status = 'deleted',
      deleted_at = clock_timestamp()
  WHERE id = v_user;

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_google_identity(
      v_subject,
      v_email,
      'Synthetic User',
      repeat('d', 64)
    )
  ) THEN
    RAISE EXCEPTION 'Deleted account accepted';
  END IF;

  RAISE NOTICE '12 Deleted account rejected: PASS';

  FOREACH v_role IN ARRAY ARRAY[
    'gruman_auth_user',
    'gruman_app_user',
    'gruman_worker_user',
    'gruman_webhook_ingestor'
  ]
  LOOP
    IF has_function_privilege(
      v_role,
      'gruman_security.complete_google_identity(text,text,text,text)',
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Unauthorized runtime permission';
    END IF;
  END LOOP;

  RAISE NOTICE '13 Runtime execution blocked: PASS';

END;
$test$;

SET CONSTRAINTS ALL IMMEDIATE;

ROLLBACK TO SAVEPOINT google_mapping_tests;

RELEASE SAVEPOINT google_mapping_tests;

COMMIT;
