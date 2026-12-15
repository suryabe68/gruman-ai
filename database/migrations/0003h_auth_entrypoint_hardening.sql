BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE gruman_security.otp_operation_tickets (
    id UUID PRIMARY KEY,
    action TEXT NOT NULL
        CHECK (action IN ('send', 'verify')),
    email TEXT NOT NULL
        CHECK (octet_length(email) BETWEEN 3 AND 254),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,

    CHECK (
        expires_at > created_at
        AND expires_at <= created_at + INTERVAL '60 seconds'
    ),

    CHECK (
        consumed_at IS NULL
        OR (
            consumed_at >= created_at
            AND consumed_at < expires_at
        )
    )
);

ALTER TABLE gruman_security.otp_operation_tickets
OWNER TO gruman_security_admin;

CREATE INDEX otp_operation_ticket_expiry_idx
ON gruman_security.otp_operation_tickets (expires_at);

REVOKE ALL ON TABLE gruman_security.otp_operation_tickets
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;


CREATE FUNCTION gruman_security.reserve_otp_operation(
    p_action TEXT,
    p_email TEXT,
    p_email_hash TEXT,
    p_ip_hash TEXT
)
RETURNS UUID
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_ticket UUID;
    v_now TIMESTAMPTZ;
BEGIN
    IF p_email IS NULL
        OR octet_length(p_email) > 254
        OR p_email <> lower(btrim(p_email))
        OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        OR p_email ~ '[[:cntrl:]]'
    THEN
        RETURN NULL;
    END IF;

    IF gruman_security.reserve_otp_rate_limit(
        p_action,
        p_email_hash,
        p_ip_hash
    ) IS DISTINCT FROM TRUE THEN
        RETURN NULL;
    END IF;

    v_ticket := gen_random_uuid();
    v_now := clock_timestamp();

    INSERT INTO gruman_security.otp_operation_tickets (
        id,
        action,
        email,
        created_at,
        expires_at
    )
    VALUES (
        v_ticket,
        p_action,
        p_email,
        v_now,
        v_now + INTERVAL '60 seconds'
    );

    RETURN v_ticket;
END;
$function$;


CREATE FUNCTION gruman_security.consume_otp_operation(
    p_ticket UUID,
    p_action TEXT,
    p_email TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_now TIMESTAMPTZ;
    v_count INTEGER;
BEGIN
    PERFORM 1
    FROM gruman_security.otp_operation_tickets
    WHERE id = p_ticket
      AND action = p_action
      AND email = p_email
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    v_now := clock_timestamp();

    UPDATE gruman_security.otp_operation_tickets
    SET consumed_at = v_now
    WHERE id = p_ticket
      AND action = p_action
      AND email = p_email
      AND consumed_at IS NULL
      AND expires_at > v_now;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count = 1;
END;
$function$;


CREATE FUNCTION gruman_security.issue_guarded_registration_otp(
    p_ticket UUID,
    p_challenge_id UUID,
    p_email TEXT,
    p_code_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    IF gruman_security.consume_otp_operation(
        p_ticket,
        'send',
        p_email
    ) IS DISTINCT FROM TRUE THEN
        RETURN FALSE;
    END IF;

    RETURN gruman_security.issue_registration_otp(
        p_challenge_id,
        p_email,
        p_code_hash
    );
END;
$function$;


CREATE FUNCTION gruman_security.register_guarded_user(
    p_ticket UUID,
    p_challenge_id UUID,
    p_email TEXT,
    p_full_name TEXT,
    p_password_hash TEXT,
    p_candidate_hash TEXT
)
RETURNS TABLE (
    registration_status TEXT,
    user_id UUID,
    workspace_id UUID
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN
    IF gruman_security.consume_otp_operation(
        p_ticket,
        'verify',
        p_email
    ) IS DISTINCT FROM TRUE THEN
        RETURN QUERY
        SELECT 'rejected'::TEXT, NULL::UUID, NULL::UUID;
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        r.registration_status,
        r.user_id,
        r.workspace_id
    FROM gruman_security.register_verified_user(
        p_challenge_id,
        p_email,
        p_full_name,
        p_password_hash,
        p_candidate_hash
    ) AS r;
END;
$function$;


CREATE FUNCTION gruman_security.compare_otp_hashes(
    p_expected TEXT,
    p_candidate TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_expected BYTEA;
    v_candidate BYTEA;
    v_difference INTEGER := 0;
    i INTEGER;
BEGIN
    IF p_expected !~ '^[a-f0-9]{64}$'
        OR p_candidate !~ '^[a-f0-9]{64}$'
    THEN
        RETURN FALSE;
    END IF;

    v_expected := decode(p_expected, 'hex');
    v_candidate := decode(p_candidate, 'hex');

    FOR i IN 0..31 LOOP
        v_difference := v_difference |
            (
                get_byte(v_expected, i)
                #
                get_byte(v_candidate, i)
            );
    END LOOP;

    RETURN v_difference = 0;
END;
$function$;


ALTER FUNCTION gruman_security.reserve_otp_operation(
    TEXT, TEXT, TEXT, TEXT
) OWNER TO gruman_security_admin;

ALTER FUNCTION gruman_security.consume_otp_operation(
    UUID, TEXT, TEXT
) OWNER TO gruman_security_admin;

ALTER FUNCTION gruman_security.issue_guarded_registration_otp(
    UUID, UUID, TEXT, TEXT
) OWNER TO gruman_security_admin;

ALTER FUNCTION gruman_security.register_guarded_user(
    UUID, UUID, TEXT, TEXT, TEXT, TEXT
) OWNER TO gruman_security_admin;

ALTER FUNCTION gruman_security.compare_otp_hashes(
    TEXT, TEXT
) OWNER TO gruman_security_admin;


REVOKE ALL ON FUNCTION
    gruman_security.reserve_otp_operation(TEXT,TEXT,TEXT,TEXT),
    gruman_security.consume_otp_operation(UUID,TEXT,TEXT),
    gruman_security.issue_guarded_registration_otp(UUID,UUID,TEXT,TEXT),
    gruman_security.register_guarded_user(UUID,UUID,TEXT,TEXT,TEXT,TEXT),
    gruman_security.compare_otp_hashes(TEXT,TEXT)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;


DO $hardening$
DECLARE
    v_definition TEXT;
    v_updated TEXT;
BEGIN
    v_definition := pg_get_functiondef(
        'gruman_security.verify_registration_otp(uuid,text,text)'::regprocedure
    );

    v_updated := replace(
        v_definition,
        'v_challenge.code_hash <> p_candidate_hash',
        'gruman_security.compare_otp_hashes(v_challenge.code_hash, p_candidate_hash) IS DISTINCT FROM TRUE'
    );

    IF v_updated = v_definition THEN
        RAISE EXCEPTION 'OTP comparison structure mismatch';
    END IF;

    EXECUTE v_updated;
END;
$hardening$;


REVOKE ALL ON FUNCTION
    gruman_security.create_pending_user(TEXT,TEXT,TEXT),
    gruman_security.verify_registration_otp(UUID,TEXT,TEXT),
    gruman_security.issue_registration_otp(UUID,TEXT,TEXT),
    gruman_security.register_verified_user(UUID,TEXT,TEXT,TEXT,TEXT),
    gruman_security.reserve_otp_rate_limit(TEXT,TEXT,TEXT)
FROM gruman_auth_user;


COMMIT;
