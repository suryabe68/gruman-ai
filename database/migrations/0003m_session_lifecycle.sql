BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT SELECT (
  id,
  user_id,
  active_workspace_id,
  session_token_hash,
  expires_at,
  absolute_expires_at,
  revoked_at,
  last_seen_at,
  created_at
)
ON public.user_sessions
TO gruman_security_admin;

GRANT INSERT (
  id,
  user_id,
  active_workspace_id,
  session_token_hash,
  expires_at,
  absolute_expires_at,
  last_seen_at,
  created_at
)
ON public.user_sessions
TO gruman_security_admin;

GRANT UPDATE (
  expires_at,
  last_seen_at,
  revoked_at
)
ON public.user_sessions
TO gruman_security_admin;

CREATE FUNCTION gruman_security.create_auth_session(
  p_user_id UUID,
  p_token_hash TEXT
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
  IF p_user_id IS NULL
     OR p_token_hash IS NULL
     OR p_token_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = p_user_id
      AND u.status = 'active'
      AND u.deleted_at IS NULL
      AND u.email_verified_at IS NOT NULL
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.user_sessions (
    id,
    user_id,
    active_workspace_id,
    session_token_hash,
    expires_at,
    absolute_expires_at,
    last_seen_at,
    created_at
  )
  VALUES (
    v_id,
    p_user_id,
    NULL,
    p_token_hash,
    v_now + INTERVAL '168 hours',
    LEAST(v_now + INTERVAL '720 hours', v_now + INTERVAL '30 days'),
    v_now,
    v_now
  );

  RETURN v_id;
END;
$$;

CREATE FUNCTION gruman_security.resolve_auth_session(
  p_token_hash TEXT
)
RETURNS TABLE (
  session_id UUID,
  user_id UUID,
  expires_at TIMESTAMPTZ,
  absolute_expires_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
STRICT
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT
    s.id,
    s.user_id,
    s.expires_at,
    s.absolute_expires_at
  FROM public.user_sessions s
  JOIN public.users u
    ON u.id = s.user_id
  WHERE p_token_hash ~ '^[0-9a-f]{64}$'
    AND s.session_token_hash = p_token_hash
    AND s.revoked_at IS NULL
    AND s.expires_at > statement_timestamp()
    AND s.absolute_expires_at > statement_timestamp()
    AND u.status = 'active'
    AND u.deleted_at IS NULL
    AND u.email_verified_at IS NOT NULL;
$$;

CREATE FUNCTION gruman_security.renew_auth_session(
  p_token_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ;
  v_session_id UUID;
  v_count INTEGER;
BEGIN
  IF p_token_hash IS NULL
     OR p_token_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN FALSE;
  END IF;

  SELECT s.id
  INTO v_session_id
  FROM public.user_sessions s
  WHERE s.session_token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  v_now := clock_timestamp();

  UPDATE public.user_sessions s
  SET
    expires_at = LEAST(
      v_now + INTERVAL '168 hours',
      s.absolute_expires_at
    ),
    last_seen_at = v_now
  WHERE s.id = v_session_id
    AND s.revoked_at IS NULL
    AND s.expires_at > v_now
    AND s.absolute_expires_at > v_now
    AND EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.id = s.user_id
        AND u.status = 'active'
        AND u.deleted_at IS NULL
        AND u.email_verified_at IS NOT NULL
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN v_count = 1;
END;
$$;

CREATE FUNCTION gruman_security.revoke_auth_session(
  p_token_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  IF p_token_hash IS NULL
     OR p_token_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN FALSE;
  END IF;

  UPDATE public.user_sessions
  SET revoked_at = clock_timestamp()
  WHERE session_token_hash = p_token_hash
    AND revoked_at IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN v_count = 1;
END;
$$;

ALTER FUNCTION
gruman_security.create_auth_session(UUID, TEXT)
OWNER TO gruman_security_admin;

ALTER FUNCTION
gruman_security.resolve_auth_session(TEXT)
OWNER TO gruman_security_admin;

ALTER FUNCTION
gruman_security.renew_auth_session(TEXT)
OWNER TO gruman_security_admin;

ALTER FUNCTION
gruman_security.revoke_auth_session(TEXT)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
  gruman_security.create_auth_session(UUID, TEXT),
  gruman_security.resolve_auth_session(TEXT),
  gruman_security.renew_auth_session(TEXT),
  gruman_security.revoke_auth_session(TEXT)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

COMMIT;
