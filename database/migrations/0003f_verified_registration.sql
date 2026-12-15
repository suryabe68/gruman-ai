BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT UPDATE (email_verified_at)
ON public.users
TO gruman_security_admin;

CREATE FUNCTION gruman_security.register_verified_user(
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
DECLARE
    v_user_id UUID;
    v_workspace_id UUID;
    v_updated INTEGER;
BEGIN

    IF p_challenge_id IS NULL
        OR p_email IS NULL
        OR pg_catalog.octet_length(p_email) > 254
        OR p_email <> pg_catalog.lower(
            pg_catalog.btrim(p_email)
        )
        OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        OR p_email ~ '[[:cntrl:]]'
        OR p_full_name IS NULL
        OR pg_catalog.char_length(
            pg_catalog.btrim(p_full_name)
        ) NOT BETWEEN 1 AND 200
        OR pg_catalog.octet_length(p_full_name) > 800
        OR p_full_name ~ '[[:cntrl:]]'
        OR p_password_hash IS NULL
        OR pg_catalog.octet_length(p_password_hash) > 512
        OR p_password_hash !~ '^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$'
        OR p_candidate_hash IS NULL
        OR p_candidate_hash !~ '^[a-f0-9]{64}$'
    THEN
        RETURN QUERY
        SELECT
            'rejected'::TEXT,
            NULL::UUID,
            NULL::UUID;

        RETURN;
    END IF;

    IF gruman_security.verify_registration_otp(
        p_challenge_id,
        p_email,
        p_candidate_hash
    ) IS DISTINCT FROM TRUE
    THEN

        RETURN QUERY
        SELECT
            'rejected'::TEXT,
            NULL::UUID,
            NULL::UUID;

        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.users AS u
        WHERE u.email = p_email
    ) THEN

        RETURN QUERY
        SELECT
            'rejected'::TEXT,
            NULL::UUID,
            NULL::UUID;

        RETURN;
    END IF;

    BEGIN

        SELECT
            r.user_id,
            r.workspace_id
        INTO STRICT
            v_user_id,
            v_workspace_id
        FROM gruman_security.create_pending_user(
            p_email,
            p_full_name,
            p_password_hash
        ) AS r;

        UPDATE public.users AS u
        SET email_verified_at =
            pg_catalog.clock_timestamp()
        WHERE u.id = v_user_id
          AND u.email = p_email
          AND u.email_verified_at IS NULL
          AND u.status = 'active'
          AND u.deleted_at IS NULL;

        GET DIAGNOSTICS v_updated = ROW_COUNT;

        IF v_updated <> 1 THEN
            RAISE EXCEPTION
                'Registration integrity failure';
        END IF;

    EXCEPTION
        WHEN unique_violation THEN

            RETURN QUERY
            SELECT
                'rejected'::TEXT,
                NULL::UUID,
                NULL::UUID;

            RETURN;

    END;

    RETURN QUERY
    SELECT
        'created'::TEXT,
        v_user_id,
        v_workspace_id;

END;
$function$;


ALTER FUNCTION
    gruman_security.register_verified_user(
        UUID, TEXT, TEXT, TEXT, TEXT
    )
OWNER TO gruman_security_admin;


REVOKE ALL ON FUNCTION
    gruman_security.register_verified_user(
        UUID, TEXT, TEXT, TEXT, TEXT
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
            'gruman_security.register_verified_user(uuid,text,text,text,text)',
            'EXECUTE'
        )
        OR pg_catalog.has_function_privilege(
            runtime_role,
            'gruman_security.create_pending_user(text,text,text)',
            'EXECUTE'
        )
        OR pg_catalog.has_function_privilege(
            runtime_role,
            'gruman_security.verify_registration_otp(uuid,text,text)',
            'EXECUTE'
        )
        OR pg_catalog.has_column_privilege(
            runtime_role,
            'public.users',
            'email_verified_at',
            'UPDATE'
        )
        THEN
            RAISE EXCEPTION
                'Unexpected registration privilege';
        END IF;

    END LOOP;

END;
$verification$;

COMMIT;
