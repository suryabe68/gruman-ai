BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION gruman_security.create_oauth_transaction(
  p_state_hash TEXT,
  p_nonce_hash TEXT,
  p_browser_hash TEXT,
  p_verifier_ciphertext TEXT,
  p_redirect_path TEXT
)
RETURNS UUID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_id UUID := gen_random_uuid();
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN

  IF p_state_hash IS NULL
     OR p_state_hash !~ '^[0-9a-f]{64}$'
     OR p_nonce_hash IS NULL
     OR p_nonce_hash !~ '^[0-9a-f]{64}$'
     OR p_browser_hash IS NULL
     OR p_browser_hash !~ '^[0-9a-f]{64}$'
     OR p_verifier_ciphertext IS NULL
     OR p_verifier_ciphertext !~
       '^v1\.[0-9a-f]{24}\.[0-9a-f]{32}\.[0-9a-f]{86}$'
     OR p_redirect_path IS NULL
     OR p_redirect_path NOT IN (
       '/workspace',
       '/studio',
       '/assets'
     )
  THEN
    RETURN NULL;
  END IF;

  INSERT INTO gruman_security.oauth_transactions (
    id,
    provider,
    state_hash,
    nonce_hash,
    browser_binding_hash,
    verifier_ciphertext,
    redirect_path,
    created_at,
    expires_at
  )
  VALUES (
    v_id,
    'google',
    p_state_hash,
    p_nonce_hash,
    p_browser_hash,
    p_verifier_ciphertext,
    p_redirect_path,
    v_now,
    v_now + INTERVAL '600 seconds'
  )
  ON CONFLICT (state_hash) DO NOTHING;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN v_id;
END;
$$;

CREATE FUNCTION gruman_security.consume_oauth_transaction(
  p_state_hash TEXT,
  p_browser_hash TEXT
)
RETURNS TABLE (
  transaction_id UUID,
  nonce_hash TEXT,
  verifier_ciphertext TEXT,
  redirect_path TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_id UUID;
  v_now TIMESTAMPTZ;
BEGIN

  IF p_state_hash IS NULL
     OR p_state_hash !~ '^[0-9a-f]{64}$'
     OR p_browser_hash IS NULL
     OR p_browser_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN;
  END IF;

  SELECT t.id
  INTO v_id
  FROM gruman_security.oauth_transactions t
  WHERE t.state_hash = p_state_hash
    AND t.browser_binding_hash = p_browser_hash
    AND t.provider = 'google'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_now := clock_timestamp();

  RETURN QUERY
  UPDATE gruman_security.oauth_transactions t
  SET consumed_at = v_now
  WHERE t.id = v_id
    AND t.consumed_at IS NULL
    AND t.expires_at > v_now
  RETURNING
    t.id,
    t.nonce_hash,
    t.verifier_ciphertext,
    t.redirect_path;

END;
$$;

ALTER FUNCTION
gruman_security.create_oauth_transaction(
  TEXT, TEXT, TEXT, TEXT, TEXT
)
OWNER TO gruman_security_admin;

ALTER FUNCTION
gruman_security.consume_oauth_transaction(
  TEXT, TEXT
)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
  gruman_security.create_oauth_transaction(
    TEXT, TEXT, TEXT, TEXT, TEXT
  ),
  gruman_security.consume_oauth_transaction(
    TEXT, TEXT
  )
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

COMMIT;
