BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION gruman_security.resolve_session_token(
  p_token TEXT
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
    s.session_id,
    s.user_id,
    s.expires_at,
    s.absolute_expires_at
  FROM gruman_security.resolve_auth_session(
    CASE
      WHEN p_token ~ '^[0-9a-f]{64}$'
      THEN encode(
        sha256(convert_to(p_token, 'UTF8')),
        'hex'
      )
      ELSE NULL
    END
  ) s;
$$;

CREATE FUNCTION gruman_security.renew_session_token(
  p_token TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_token IS NULL
     OR p_token !~ '^[0-9a-f]{64}$'
  THEN
    RETURN FALSE;
  END IF;

  RETURN gruman_security.renew_auth_session(
    encode(
      sha256(convert_to(p_token, 'UTF8')),
      'hex'
    )
  );
END;
$$;

CREATE FUNCTION gruman_security.revoke_session_token(
  p_token TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_token IS NULL
     OR p_token !~ '^[0-9a-f]{64}$'
  THEN
    RETURN FALSE;
  END IF;

  RETURN gruman_security.revoke_auth_session(
    encode(
      sha256(convert_to(p_token, 'UTF8')),
      'hex'
    )
  );
END;
$$;

ALTER FUNCTION
gruman_security.resolve_session_token(TEXT)
OWNER TO gruman_security_admin;

ALTER FUNCTION
gruman_security.renew_session_token(TEXT)
OWNER TO gruman_security_admin;

ALTER FUNCTION
gruman_security.revoke_session_token(TEXT)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
  gruman_security.resolve_session_token(TEXT),
  gruman_security.renew_session_token(TEXT),
  gruman_security.revoke_session_token(TEXT)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;


CREATE FUNCTION gruman_security.find_guarded_login_identity(
  p_ticket UUID,
  p_email TEXT
)
RETURNS TABLE (
  user_id UUID,
  password_hash TEXT,
  account_status TEXT,
  email_verified BOOLEAN
)
LANGUAGE sql
STABLE
STRICT
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT
    i.user_id,
    i.password_hash,
    i.account_status,
    i.email_verified
  FROM gruman_security.login_operation_tickets t
  CROSS JOIN LATERAL
    gruman_security.find_login_identity(t.email) i
  WHERE t.id = p_ticket
    AND t.email = p_email
    AND t.consumed_at IS NULL
    AND t.expires_at > statement_timestamp();
$$;

ALTER FUNCTION
gruman_security.find_guarded_login_identity(UUID, TEXT)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
gruman_security.find_guarded_login_identity(UUID, TEXT)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

REVOKE ALL ON FUNCTION
gruman_security.find_login_identity(TEXT)
FROM gruman_auth_user;

GRANT EXECUTE ON FUNCTION
  gruman_security.reserve_guarded_login(
    TEXT, TEXT, TEXT
  ),
  gruman_security.find_guarded_login_identity(UUID, TEXT),
  gruman_security.complete_guarded_login(
    UUID, TEXT, UUID, TEXT, TEXT
  ),
  gruman_security.resolve_session_token(TEXT),
  gruman_security.renew_session_token(TEXT),
  gruman_security.revoke_session_token(TEXT)
TO gruman_auth_user;

COMMIT;
