BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT SELECT (
    id,
    email,
    status,
    deleted_at,
    email_verified_at
)
ON public.users
TO gruman_security_admin;

GRANT SELECT (
    user_id,
    password_hash
)
ON public.user_credentials
TO gruman_security_admin;

CREATE FUNCTION gruman_security.find_login_identity(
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
AS $function$
    SELECT
        u.id,
        c.password_hash,
        u.status,
        u.email_verified_at IS NOT NULL
    FROM public.users AS u
    LEFT JOIN public.user_credentials AS c
        ON c.user_id = u.id
    WHERE
        pg_catalog.char_length(p_email)
            BETWEEN 3 AND 254
        AND p_email = pg_catalog.lower(
            pg_catalog.btrim(p_email)
        )
        AND u.email = p_email
        AND u.deleted_at IS NULL
        AND u.status = 'active';
$function$;

ALTER FUNCTION
    gruman_security.find_login_identity(TEXT)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
    gruman_security.find_login_identity(TEXT)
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
            'gruman_security.find_login_identity(text)',
            'EXECUTE'
        ) THEN
            RAISE EXCEPTION
                'Unexpected authentication privilege';
        END IF;

        IF pg_catalog.has_any_column_privilege(
            runtime_role,
            'public.user_credentials',
            'SELECT'
        ) THEN
            RAISE EXCEPTION
                'Unexpected credential access';
        END IF;
    END LOOP;
END;
$verification$;

COMMIT;
