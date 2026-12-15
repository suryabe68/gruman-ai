BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE gruman_security.oauth_transactions
ADD COLUMN completed_at TIMESTAMPTZ;

ALTER TABLE gruman_security.oauth_transactions
ADD CONSTRAINT oauth_completion_valid
CHECK (
  completed_at IS NULL
  OR (
    consumed_at IS NOT NULL
    AND completed_at >= consumed_at
    AND completed_at < expires_at
  )
);

CREATE FUNCTION gruman_security.complete_guarded_google_identity(
  p_transaction_id UUID,
  p_state_hash TEXT,
  p_browser_hash TEXT,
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
  v_transaction_id UUID;
  v_now TIMESTAMPTZ;
  v_count INTEGER;
BEGIN

  IF p_transaction_id IS NULL
    OR p_state_hash IS NULL
    OR p_state_hash !~ '^[0-9a-f]{64}$'
    OR p_browser_hash IS NULL
    OR p_browser_hash !~ '^[0-9a-f]{64}$'
    OR p_session_token_hash IS NULL
    OR p_session_token_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN;
  END IF;

  SELECT t.id
  INTO v_transaction_id
  FROM gruman_security.oauth_transactions t
  WHERE t.id = p_transaction_id
    AND t.provider = 'google'
    AND t.state_hash = p_state_hash
    AND t.browser_binding_hash = p_browser_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_now := clock_timestamp();

  UPDATE gruman_security.oauth_transactions t
  SET completed_at = v_now
  WHERE t.id = v_transaction_id
    AND t.consumed_at IS NOT NULL
    AND t.completed_at IS NULL
    AND t.expires_at > v_now;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count <> 1 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT g.user_id, g.session_id
  FROM gruman_security.complete_google_identity(
    p_subject,
    p_email,
    p_full_name,
    p_session_token_hash
  ) g;

END;
$function$;

ALTER FUNCTION
gruman_security.complete_guarded_google_identity(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
gruman_security.complete_guarded_google_identity(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
)
FROM PUBLIC,
  gruman_auth_user,
  gruman_app_user,
  gruman_worker_user,
  gruman_webhook_ingestor;

SAVEPOINT guarded_google_tests;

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

  v_hash TEXT :=
    encode(sha256(convert_to(
      gen_random_uuid()::TEXT, 'UTF8'
    )), 'hex');

  v_cipher TEXT :=
    'v1.' || repeat('a',24) ||
    '.' || repeat('b',32) ||
    '.' || repeat('c',86);

  v_subject TEXT :=
    'synthetic-' || gen_random_uuid()::TEXT;

  v_email TEXT :=
    gen_random_uuid()::TEXT || '@example.invalid';

  v_transaction UUID;
  v_user UUID;
  v_session UUID;
  v_count INTEGER;
  v_role TEXT;

BEGIN

  v_transaction :=
    gruman_security.create_oauth_transaction(
      v_state,
      v_nonce,
      v_browser,
      v_cipher,
      '/workspace'
    );

  IF v_transaction IS NULL THEN
    RAISE EXCEPTION 'Transaction creation failed';
  END IF;

  RAISE NOTICE '01 OAuth transaction created: PASS';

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

  RAISE NOTICE '02 Unconsumed transaction rejected: PASS';

  SELECT count(*)
  INTO v_count
  FROM gruman_security.consume_oauth_transaction(
    v_state,
    v_browser
  );

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Transaction consumption failed';
  END IF;

  RAISE NOTICE '03 Transaction consumed: PASS';

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_guarded_google_identity(
      v_transaction,
      v_state,
      repeat('f',64),
      v_subject,
      v_email,
      'Synthetic User',
      v_hash
    )
  ) THEN
    RAISE EXCEPTION 'Wrong browser accepted';
  END IF;

  RAISE NOTICE '04 Browser mismatch rejected: PASS';

  IF EXISTS (
    SELECT 1
    FROM gruman_security.complete_guarded_google_identity(
      v_transaction,
      repeat('e',64),
      v_browser,
      v_subject,
      v_email,
      'Synthetic User',
      v_hash
    )
  ) THEN
    RAISE EXCEPTION 'Wrong state accepted';
  END IF;

  RAISE NOTICE '05 State mismatch rejected: PASS';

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
    RAISE EXCEPTION 'Guarded completion failed';
  END IF;

  RAISE NOTICE '06 Guarded account and session creation: PASS';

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
    RAISE EXCEPTION 'Completion replay accepted';
  END IF;

  RAISE NOTICE '07 Completion replay rejected: PASS';

  SELECT count(*)
  INTO v_count
  FROM public.user_sessions s
  WHERE s.user_id = v_user;

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Unexpected session count';
  END IF;

  RAISE NOTICE '08 Single session per transaction: PASS';

  IF NOT EXISTS (
    SELECT 1
    FROM gruman_security.oauth_transactions t
    WHERE t.id = v_transaction
      AND t.completed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Completion timestamp missing';
  END IF;

  RAISE NOTICE '09 Completion timestamp integrity: PASS';

  FOREACH v_role IN ARRAY ARRAY[
    'gruman_auth_user',
    'gruman_app_user',
    'gruman_worker_user',
    'gruman_webhook_ingestor'
  ]
  LOOP

    IF has_function_privilege(
      v_role,
      'gruman_security.complete_guarded_google_identity(uuid,text,text,text,text,text,text)',
      'EXECUTE'
    ) OR has_function_privilege(
      v_role,
      'gruman_security.complete_google_identity(text,text,text,text)',
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Unexpected runtime permission';
    END IF;

  END LOOP;

  RAISE NOTICE '10 Runtime permission isolation: PASS';

END;
$test$;

SET CONSTRAINTS ALL IMMEDIATE;

ROLLBACK TO SAVEPOINT guarded_google_tests;

RELEASE SAVEPOINT guarded_google_tests;

COMMIT;
