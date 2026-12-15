BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT EXECUTE ON FUNCTION
gruman_security.complete_guarded_google_identity(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
)
TO gruman_auth_user;

DO $test$
DECLARE
  v_role TEXT;
BEGIN

  IF NOT has_function_privilege(
    'gruman_auth_user',
    'gruman_security.complete_guarded_google_identity(uuid,text,text,text,text,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Auth runtime permission missing';
  END IF;

  RAISE NOTICE '01 Guarded auth permission: PASS';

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
      RAISE EXCEPTION 'Raw account mapping exposed';
    END IF;

  END LOOP;

  RAISE NOTICE '02 Raw account mapping blocked: PASS';

  FOREACH v_role IN ARRAY ARRAY[
    'gruman_app_user',
    'gruman_worker_user',
    'gruman_webhook_ingestor'
  ]
  LOOP

    IF has_function_privilege(
      v_role,
      'gruman_security.complete_guarded_google_identity(uuid,text,text,text,text,text,text)',
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Unauthorized role permission';
    END IF;

  END LOOP;

  RAISE NOTICE '03 Other runtime roles isolated: PASS';

  FOREACH v_role IN ARRAY ARRAY[
    'gruman_auth_user',
    'gruman_app_user',
    'gruman_worker_user',
    'gruman_webhook_ingestor'
  ]
  LOOP

    IF has_any_column_privilege(
      v_role,
      'public.user_oauth_identities',
      'SELECT,INSERT,UPDATE,REFERENCES'
    ) OR has_table_privilege(
      v_role,
      'public.user_oauth_identities',
      'DELETE,TRUNCATE,TRIGGER'
    ) THEN
      RAISE EXCEPTION 'Direct identity table access exposed';
    END IF;

    IF has_any_column_privilege(
      v_role,
      'gruman_security.oauth_transactions',
      'SELECT,INSERT,UPDATE,REFERENCES'
    ) OR has_table_privilege(
      v_role,
      'gruman_security.oauth_transactions',
      'DELETE,TRUNCATE,TRIGGER'
    ) THEN
      RAISE EXCEPTION 'Direct OAuth transaction access exposed';
    END IF;

  END LOOP;

  RAISE NOTICE '04 Direct OAuth table access blocked: PASS';

END;
$test$;

SAVEPOINT runtime_google_tests;

SET LOCAL ROLE gruman_auth_user;

DO $test$
DECLARE
  v_state TEXT :=
    encode(sha256(convert_to(
      gen_random_uuid()::TEXT, 'UTF8'
    )), 'hex');

  v_nonce TEXT :=
    encode(sha256(convert_to(
      gen_random_uuid()::TEXT, 'UTF8'
    )), 'hex');

  v_browser TEXT :=
    encode(sha256(convert_to(
      gen_random_uuid()::TEXT, 'UTF8'
    )), 'hex');

  v_subject TEXT :=
    'synthetic-' || gen_random_uuid()::TEXT;

  v_email TEXT :=
    gen_random_uuid()::TEXT || '@example.invalid';

  v_token TEXT :=
    replace(gen_random_uuid()::TEXT, '-', '') ||
    replace(gen_random_uuid()::TEXT, '-', '');

  v_hash TEXT;
  v_transaction UUID;
  v_user UUID;
  v_session UUID;
  v_count INTEGER;

BEGIN

  v_hash :=
    encode(
      sha256(convert_to(v_token, 'UTF8')),
      'hex'
    );

  v_transaction :=
    gruman_security.create_oauth_transaction(
      v_state,
      v_nonce,
      v_browser,
      'v1.' || repeat('a',24) ||
      '.' || repeat('b',32) ||
      '.' || repeat('c',86),
      '/workspace'
    );

  IF v_transaction IS NULL THEN
    RAISE EXCEPTION 'Runtime transaction failed';
  END IF;

  RAISE NOTICE '05 Runtime OAuth creation: PASS';

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_guarded_google_identity(
      v_transaction,
      v_state,
      v_browser,
      v_subject,
      v_email,
      'Synthetic User',
      v_hash
    )
  ) THEN
    RAISE EXCEPTION 'Unconsumed transaction accepted';
  END IF;

  RAISE NOTICE '06 Runtime premature completion rejected: PASS';

  SELECT count(*)
  INTO v_count
  FROM gruman_security.consume_oauth_transaction(
    v_state,
    v_browser
  );

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Runtime consumption failed';
  END IF;

  RAISE NOTICE '07 Runtime transaction consumption: PASS';

  SELECT g.user_id, g.session_id
  INTO v_user, v_session
  FROM gruman_security.complete_guarded_google_identity(
    v_transaction,
    v_state,
    v_browser,
    v_subject,
    v_email,
    'Synthetic User',
    v_hash
  ) g;

  IF v_user IS NULL OR v_session IS NULL THEN
    RAISE EXCEPTION 'Runtime completion failed';
  END IF;

  RAISE NOTICE '08 Runtime account and session creation: PASS';

  IF NOT EXISTS (
    SELECT 1
    FROM gruman_security.resolve_session_token(
      v_token
    ) s
    WHERE s.user_id = v_user
      AND s.session_id = v_session
  ) THEN
    RAISE EXCEPTION 'Session resolution failed';
  END IF;

  RAISE NOTICE '09 Runtime session resolution: PASS';

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_guarded_google_identity(
      v_transaction,
      v_state,
      v_browser,
      v_subject,
      v_email,
      'Synthetic User',
      repeat('d',64)
    )
  ) THEN
    RAISE EXCEPTION 'Runtime replay accepted';
  END IF;

  RAISE NOTICE '10 Runtime replay rejected: PASS';

  IF NOT gruman_security.revoke_session_token(
    v_token
  ) THEN
    RAISE EXCEPTION 'Session revocation failed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM gruman_security.resolve_session_token(
      v_token
    )
  ) THEN
    RAISE EXCEPTION 'Revoked session remains valid';
  END IF;

  RAISE NOTICE '11 Runtime session revocation: PASS';

END;
$test$;

RESET ROLE;

SET CONSTRAINTS ALL IMMEDIATE;

ROLLBACK TO SAVEPOINT runtime_google_tests;

RELEASE SAVEPOINT runtime_google_tests;

COMMIT;
