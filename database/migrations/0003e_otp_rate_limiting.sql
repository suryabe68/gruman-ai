BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE gruman_security.otp_rate_limits (
    action TEXT NOT NULL,
    scope TEXT NOT NULL,
    subject_hash TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    window_end TIMESTAMPTZ NOT NULL,
    request_count INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (
        action,
        scope,
        subject_hash,
        window_start
    ),

    CONSTRAINT otp_rate_action_valid
        CHECK (action IN ('send', 'verify')),

    CONSTRAINT otp_rate_scope_valid
        CHECK (scope IN ('email', 'ip', 'global')),

    CONSTRAINT otp_rate_subject_valid
        CHECK (subject_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT otp_rate_count_valid
        CHECK (request_count BETWEEN 0 AND 500),

    CONSTRAINT otp_rate_window_valid
        CHECK (window_end > window_start)
);

ALTER TABLE gruman_security.otp_rate_limits
OWNER TO gruman_security_admin;

CREATE INDEX otp_rate_window_expiry_idx
ON gruman_security.otp_rate_limits (window_end);

REVOKE ALL ON TABLE gruman_security.otp_rate_limits
FROM PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor;


CREATE FUNCTION gruman_security.reserve_otp_rate_limit(
    p_action TEXT,
    p_email_hash TEXT,
    p_ip_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_now TIMESTAMPTZ;
    v_scope TEXT;
    v_subject TEXT;
    v_window_seconds INTEGER;
    v_limit INTEGER;
    v_window_start TIMESTAMPTZ;
    v_window_end TIMESTAMPTZ;
    v_count INTEGER;
BEGIN

    IF p_action IS NULL
        OR p_action NOT IN ('send', 'verify')
        OR p_email_hash IS NULL
        OR p_email_hash !~ '^[a-f0-9]{64}$'
        OR p_ip_hash IS NULL
        OR p_ip_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid rate limit input'
            USING ERRCODE = '22023';
    END IF;

    v_now := pg_catalog.clock_timestamp();

    FOREACH v_scope IN ARRAY ARRAY[
        'global',
        'ip',
        'email'
    ]
    LOOP

        CASE v_scope

            WHEN 'global' THEN
                v_subject := pg_catalog.repeat('0', 64);
                v_window_seconds := 60;

                v_limit := CASE p_action
                    WHEN 'send' THEN 100
                    ELSE 500
                END;

            WHEN 'ip' THEN
                v_subject := p_ip_hash;
                v_window_seconds := 3600;

                v_limit := CASE p_action
                    WHEN 'send' THEN 20
                    ELSE 60
                END;

            WHEN 'email' THEN
                v_subject := p_email_hash;
                v_window_seconds := 3600;

                v_limit := CASE p_action
                    WHEN 'send' THEN 5
                    ELSE 15
                END;

        END CASE;

        v_window_start := pg_catalog.to_timestamp(
            (
                pg_catalog.floor(
                    EXTRACT(EPOCH FROM v_now)
                    / v_window_seconds
                ) * v_window_seconds
            )::DOUBLE PRECISION
        );

        v_window_end :=
            v_window_start
            + pg_catalog.make_interval(
                secs => v_window_seconds
            );

        v_count := NULL;

        INSERT INTO gruman_security.otp_rate_limits AS r (
            action,
            scope,
            subject_hash,
            window_start,
            window_end,
            request_count
        )
        VALUES (
            p_action,
            v_scope,
            v_subject,
            v_window_start,
            v_window_end,
            1
        )
        ON CONFLICT (
            action,
            scope,
            subject_hash,
            window_start
        )
        DO UPDATE
        SET request_count = r.request_count + 1
        WHERE r.request_count < v_limit
        RETURNING request_count INTO v_count;

        IF v_count IS NULL THEN
            RETURN FALSE;
        END IF;

    END LOOP;

    RETURN TRUE;

END;
$function$;


ALTER FUNCTION
    gruman_security.reserve_otp_rate_limit(
        TEXT, TEXT, TEXT
    )
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
    gruman_security.reserve_otp_rate_limit(
        TEXT, TEXT, TEXT
    )
FROM PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor;


DO $verification$
DECLARE
    runtime_role TEXT;
BEGIN

    FOREACH runtime_role IN ARRAY ARRAY[
        'gruman_app_user',
        'gruman_worker_user',
        'gruman_webhook_ingestor'
    ]
    LOOP

        IF pg_catalog.has_function_privilege(
            runtime_role,
            'gruman_security.reserve_otp_rate_limit(text,text,text)',
            'EXECUTE'
        )
        OR pg_catalog.has_table_privilege(
            runtime_role,
            'gruman_security.otp_rate_limits',
            'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'
        )
        THEN
            RAISE EXCEPTION
                'Unexpected rate limit privilege';
        END IF;

    END LOOP;

END;
$verification$;

COMMIT;
