BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION gruman_security.cancel_registration_otp(
  p_challenge_id UUID,
  p_email TEXT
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
  IF p_challenge_id IS NULL
     OR p_email IS NULL
     OR octet_length(p_email) NOT BETWEEN 3 AND 254
     OR p_email <> lower(btrim(p_email))
     OR p_email ~ '[[:cntrl:]]'
  THEN
    RETURN FALSE;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      'gruman:registration-otp:' || p_email,
      0
    )
  );

  UPDATE public.otp_challenges
  SET
    invalidated_at = clock_timestamp(),
    invalidation_reason = 'cancelled'
  WHERE id = p_challenge_id
    AND email = p_email
    AND purpose = 'registration'
    AND consumed_at IS NULL
    AND invalidated_at IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN v_count = 1;
END;
$$;

ALTER FUNCTION gruman_security.cancel_registration_otp(
  UUID, TEXT
)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
gruman_security.cancel_registration_otp(UUID, TEXT)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

GRANT EXECUTE ON FUNCTION
gruman_security.cancel_registration_otp(UUID, TEXT)
TO gruman_auth_user;

COMMIT;
