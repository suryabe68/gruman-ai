BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE gruman_security.login_rate_limits (
  scope TEXT NOT NULL
    CHECK (scope IN ('email', 'ip', 'global')),

  subject_hash TEXT NOT NULL
    CHECK (subject_hash ~ '^[0-9a-f]{64}$'),

  window_start TIMESTAMPTZ NOT NULL,

  window_end TIMESTAMPTZ NOT NULL
    CHECK (window_end > window_start),

  request_count INTEGER NOT NULL
    CHECK (request_count BETWEEN 1 AND 300),

  PRIMARY KEY (
    scope,
    subject_hash,
    window_start
  )
);

ALTER TABLE gruman_security.login_rate_limits
OWNER TO gruman_security_admin;

CREATE INDEX login_rate_limits_expiry_idx
ON gruman_security.login_rate_limits(window_end);

REVOKE ALL ON TABLE
gruman_security.login_rate_limits
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

CREATE FUNCTION gruman_security.reserve_login_attempt(
  p_email_hash TEXT,
  p_ip_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_scope TEXT;
  v_hash TEXT;
  v_seconds INTEGER;
  v_limit INTEGER;
  v_start TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  IF p_email_hash IS NULL
     OR p_ip_hash IS NULL
     OR p_email_hash !~ '^[0-9a-f]{64}$'
     OR p_ip_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN FALSE;
  END IF;

  FOREACH v_scope IN ARRAY
    ARRAY['global', 'ip', 'email']
  LOOP

    CASE v_scope
      WHEN 'global' THEN
        v_hash := repeat('0', 64);
        v_seconds := 60;
        v_limit := 300;

      WHEN 'ip' THEN
        v_hash := p_ip_hash;
        v_seconds := 900;
        v_limit := 30;

      WHEN 'email' THEN
        v_hash := p_email_hash;
        v_seconds := 900;
        v_limit := 10;
    END CASE;

    v_start := to_timestamp(
      floor(
        extract(epoch FROM v_now) / v_seconds
      ) * v_seconds
    );

    v_count := NULL;

    INSERT INTO gruman_security.login_rate_limits AS r (
      scope,
      subject_hash,
      window_start,
      window_end,
      request_count
    )
    VALUES (
      v_scope,
      v_hash,
      v_start,
      v_start + make_interval(secs => v_seconds),
      1
    )
    ON CONFLICT (
      scope,
      subject_hash,
      window_start
    )
    DO UPDATE SET
      request_count = r.request_count + 1
    WHERE r.request_count < v_limit
    RETURNING request_count INTO v_count;

    IF v_count IS NULL THEN
      RETURN FALSE;
    END IF;

  END LOOP;

  RETURN TRUE;
END;
$$;

ALTER FUNCTION
gruman_security.reserve_login_attempt(TEXT, TEXT)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
gruman_security.reserve_login_attempt(TEXT, TEXT)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

COMMIT;
