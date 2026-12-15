BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE FUNCTION gruman_security.cleanup_auth_data(
  p_batch_size INTEGER DEFAULT 500
)
RETURNS TABLE (
  tickets_deleted INTEGER,
  rate_limits_deleted INTEGER,
  otp_challenges_deleted INTEGER
)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
  IF p_batch_size IS NULL
     OR p_batch_size NOT BETWEEN 1 AND 1000
  THEN
    RAISE EXCEPTION 'Invalid cleanup batch size'
      USING ERRCODE = '22023';
  END IF;

  WITH expired AS (
    SELECT id
    FROM gruman_security.otp_operation_tickets
    WHERE expires_at < v_now - INTERVAL '1 hour'
    ORDER BY expires_at
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM gruman_security.otp_operation_tickets t
  USING expired e
  WHERE t.id = e.id;

  GET DIAGNOSTICS tickets_deleted = ROW_COUNT;

  WITH expired AS (
    SELECT action, scope, subject_hash, window_start
    FROM gruman_security.otp_rate_limits
    WHERE window_end < v_now - INTERVAL '24 hours'
    ORDER BY window_end
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM gruman_security.otp_rate_limits r
  USING expired e
  WHERE r.action = e.action
    AND r.scope = e.scope
    AND r.subject_hash = e.subject_hash
    AND r.window_start = e.window_start;

  GET DIAGNOSTICS rate_limits_deleted = ROW_COUNT;

  WITH expired AS (
    SELECT id
    FROM public.otp_challenges
    WHERE expires_at < v_now - INTERVAL '24 hours'
    ORDER BY expires_at
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM public.otp_challenges c
  USING expired e
  WHERE c.id = e.id;

  GET DIAGNOSTICS otp_challenges_deleted = ROW_COUNT;

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION
gruman_security.cleanup_auth_data(INTEGER)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

COMMIT;
