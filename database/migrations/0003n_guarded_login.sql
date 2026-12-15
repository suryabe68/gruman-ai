BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE gruman_security.login_operation_tickets (
  id UUID PRIMARY KEY,

  email TEXT NOT NULL
    CHECK (
      octet_length(email) BETWEEN 3 AND 254
      AND email = lower(btrim(email))
    ),

  created_at TIMESTAMPTZ NOT NULL,

  expires_at TIMESTAMPTZ NOT NULL
    CHECK (
      expires_at > created_at
      AND expires_at <=
        created_at + INTERVAL '60 seconds'
    ),

  consumed_at TIMESTAMPTZ,

  CHECK (
    consumed_at IS NULL
    OR (
      consumed_at >= created_at
      AND consumed_at < expires_at
    )
  )
);

ALTER TABLE gruman_security.login_operation_tickets
OWNER TO gruman_security_admin;

CREATE INDEX login_operation_tickets_expiry_idx
ON gruman_security.login_operation_tickets(expires_at);

REVOKE ALL ON TABLE
gruman_security.login_operation_tickets
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

CREATE FUNCTION gruman_security.reserve_guarded_login(
  p_email TEXT,
  p_email_hash TEXT,
  p_ip_hash TEXT
)
RETURNS UUID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_ticket UUID;
  v_now TIMESTAMPTZ;
BEGIN

  IF p_email IS NULL
     OR octet_length(p_email) NOT BETWEEN 3 AND 254
     OR p_email <> lower(btrim(p_email))
     OR p_email ~ '[[:cntrl:]]'
     OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  THEN
    RETURN NULL;
  END IF;

  IF gruman_security.reserve_login_attempt(
    p_email_hash,
    p_ip_hash
  ) IS DISTINCT FROM TRUE THEN
    RETURN NULL;
  END IF;

  v_ticket := gen_random_uuid();
  v_now := clock_timestamp();

  INSERT INTO gruman_security.login_operation_tickets (
    id,
    email,
    created_at,
    expires_at
  )
  VALUES (
    v_ticket,
    p_email,
    v_now,
    v_now + INTERVAL '60 seconds'
  );

  RETURN v_ticket;

END;
$$;

GRANT UPDATE (user_id)
ON public.user_credentials
TO gruman_security_admin;

CREATE FUNCTION gruman_security.complete_guarded_login(
  p_ticket UUID,
  p_email TEXT,
  p_user_id UUID,
  p_verified_password_hash TEXT,
  p_session_token_hash TEXT
)
RETURNS UUID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ;
  v_count INTEGER;
  v_current_hash TEXT;
BEGIN

  IF p_ticket IS NULL
     OR p_email IS NULL
     OR p_user_id IS NULL
     OR p_verified_password_hash IS NULL
     OR octet_length(p_verified_password_hash) > 512
     OR p_session_token_hash IS NULL
     OR p_session_token_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN NULL;
  END IF;

  PERFORM 1
  FROM gruman_security.login_operation_tickets t
  WHERE t.id = p_ticket
    AND t.email = p_email
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_now := clock_timestamp();

  UPDATE gruman_security.login_operation_tickets
  SET consumed_at = v_now
  WHERE id = p_ticket
    AND email = p_email
    AND consumed_at IS NULL
    AND expires_at > v_now;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count <> 1 THEN
    RETURN NULL;
  END IF;

  SELECT c.password_hash
  INTO v_current_hash
  FROM public.users u
  JOIN public.user_credentials c
    ON c.user_id = u.id
  WHERE u.id = p_user_id
    AND u.email = p_email
    AND u.status = 'active'
    AND u.deleted_at IS NULL
    AND u.email_verified_at IS NOT NULL
  FOR SHARE OF u, c;

  IF NOT FOUND
     OR v_current_hash IS DISTINCT FROM
        p_verified_password_hash
  THEN
    RETURN NULL;
  END IF;

  RETURN gruman_security.create_auth_session(
    p_user_id,
    p_session_token_hash
  );

END;
$$;

ALTER FUNCTION
gruman_security.reserve_guarded_login(TEXT, TEXT, TEXT)
OWNER TO gruman_security_admin;

ALTER FUNCTION
gruman_security.complete_guarded_login(
  UUID, TEXT, UUID, TEXT, TEXT
)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
  gruman_security.reserve_guarded_login(
    TEXT, TEXT, TEXT
  ),
  gruman_security.complete_guarded_login(
    UUID, TEXT, UUID, TEXT, TEXT
  )
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

COMMIT;
