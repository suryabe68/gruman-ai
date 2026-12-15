BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT SELECT (
    id,
    email,
    purpose,
    code_hash,
    attempt_count,
    max_attempts,
    expires_at,
    consumed_at,
    created_at,
    invalidated_at,
    invalidation_reason
)
ON public.otp_challenges
TO gruman_security_admin;

GRANT INSERT (
    id,
    email,
    purpose,
    code_hash,
    attempt_count,
    max_attempts,
    expires_at,
    created_at
)
ON public.otp_challenges
TO gruman_security_admin;

GRANT UPDATE (
    attempt_count,
    consumed_at,
    invalidated_at,
    invalidation_reason
)
ON public.otp_challenges
TO gruman_security_admin;


CREATE FUNCTION gruman_security.issue_registration_otp(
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
DECLARE
    v_now TIMESTAMPTZ;
    v_last_created TIMESTAMPTZ;
BEGIN
    IF p_challenge_id IS NULL
        OR p_email IS NULL
        OR pg_catalog.octet_length(p_email) > 254
        OR p_email <> pg_catalog.lower(
            pg_catalog.btrim(p_email)
        )
        OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        OR p_email ~ '[[:cntrl:]]'
        OR p_code_hash IS NULL
        OR p_code_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid OTP request'
            USING ERRCODE = '22023';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'gruman:registration-otp:' || p_email,
            0
        )
    );

    v_now := pg_catalog.clock_timestamp();

    SELECT c.created_at
    INTO v_last_created
    FROM public.otp_challenges AS c
    WHERE c.email = p_email
      AND c.purpose = 'registration'
    ORDER BY c.created_at DESC
    LIMIT 1;

    IF v_last_created IS NOT NULL
       AND v_last_created >
           v_now - INTERVAL '60 seconds'
    THEN
        RETURN FALSE;
    END IF;

    UPDATE public.otp_challenges
    SET invalidated_at = v_now,
        invalidation_reason = 'superseded'
    WHERE email = p_email
      AND purpose = 'registration'
      AND consumed_at IS NULL
      AND invalidated_at IS NULL;

    INSERT INTO public.otp_challenges (
        id,
        email,
        purpose,
        code_hash,
        attempt_count,
        max_attempts,
        expires_at,
        created_at
    )
    VALUES (
        p_challenge_id,
        p_email,
        'registration',
        p_code_hash,
        0,
        5,
        v_now + INTERVAL '10 minutes',
        v_now
    );

    RETURN TRUE;
END;
$function$;


CREATE FUNCTION gruman_security.verify_registration_otp(
    p_challenge_id UUID,
    p_email TEXT,
    p_candidate_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_challenge RECORD;
    v_now TIMESTAMPTZ;
    v_next_attempt INTEGER;
BEGIN
    IF p_challenge_id IS NULL
        OR p_email IS NULL
        OR pg_catalog.octet_length(p_email) > 254
        OR p_email <> pg_catalog.lower(
            pg_catalog.btrim(p_email)
        )
        OR p_candidate_hash IS NULL
        OR p_candidate_hash !~ '^[a-f0-9]{64}$'
    THEN
        RETURN FALSE;
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            'gruman:registration-otp:' || p_email,
            0
        )
    );

    SELECT
        c.id,
        c.code_hash,
        c.attempt_count,
        c.max_attempts,
        c.expires_at,
        c.consumed_at,
        c.invalidated_at
    INTO v_challenge
    FROM public.otp_challenges AS c
    WHERE c.id = p_challenge_id
      AND c.email = p_email
      AND c.purpose = 'registration'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    v_now := pg_catalog.clock_timestamp();

    IF v_challenge.consumed_at IS NOT NULL
        OR v_challenge.invalidated_at IS NOT NULL
        OR v_challenge.expires_at <= v_now
        OR v_challenge.attempt_count >=
           v_challenge.max_attempts
    THEN
        RETURN FALSE;
    END IF;

    IF v_challenge.code_hash <> p_candidate_hash THEN

        v_next_attempt :=
            v_challenge.attempt_count + 1;

        UPDATE public.otp_challenges
        SET attempt_count = v_next_attempt,
            invalidated_at = CASE
                WHEN v_next_attempt >=
                     v_challenge.max_attempts
                THEN v_now
                ELSE NULL
            END,
            invalidation_reason = CASE
                WHEN v_next_attempt >=
                     v_challenge.max_attempts
                THEN 'attempts_exhausted'
                ELSE NULL
            END
        WHERE id = v_challenge.id;

        RETURN FALSE;
    END IF;

    UPDATE public.otp_challenges
    SET consumed_at = v_now
    WHERE id = v_challenge.id;

    RETURN TRUE;
END;
$function$;


ALTER FUNCTION
    gruman_security.issue_registration_otp(
        UUID, TEXT, TEXT
    )
OWNER TO gruman_security_admin;

ALTER FUNCTION
    gruman_security.verify_registration_otp(
        UUID, TEXT, TEXT
    )
OWNER TO gruman_security_admin;


REVOKE ALL ON FUNCTION
    gruman_security.issue_registration_otp(
        UUID, TEXT, TEXT
    )
FROM PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor;

REVOKE ALL ON FUNCTION
    gruman_security.verify_registration_otp(
        UUID, TEXT, TEXT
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
            'gruman_security.issue_registration_otp(uuid,text,text)',
            'EXECUTE'
        )
        OR pg_catalog.has_function_privilege(
            runtime_role,
            'gruman_security.verify_registration_otp(uuid,text,text)',
            'EXECUTE'
        )
        THEN
            RAISE EXCEPTION
                'Unexpected OTP function privilege';
        END IF;
    END LOOP;
END;
$verification$;

COMMIT;
