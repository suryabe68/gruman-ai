BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

GRANT INSERT (
    id,
    email,
    full_name
)
ON public.users
TO gruman_security_admin;

GRANT INSERT (
    user_id,
    password_hash
)
ON public.user_credentials
TO gruman_security_admin;

GRANT INSERT (
    id,
    owner_id,
    name,
    slug
)
ON public.workspaces
TO gruman_security_admin;

GRANT INSERT (
    workspace_id,
    user_id,
    role
)
ON public.workspace_members
TO gruman_security_admin;

CREATE FUNCTION gruman_security.create_pending_user(
    p_email TEXT,
    p_full_name TEXT,
    p_password_hash TEXT
)
RETURNS TABLE (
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
BEGIN
    IF p_email IS NULL
        OR pg_catalog.octet_length(p_email) > 254
        OR pg_catalog.char_length(p_email) < 3
        OR p_email <> pg_catalog.lower(
            pg_catalog.btrim(p_email)
        )
        OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    THEN
        RAISE EXCEPTION 'Invalid registration input'
            USING ERRCODE = '22023';
    END IF;

    IF p_full_name IS NULL
        OR pg_catalog.char_length(
            pg_catalog.btrim(p_full_name)
        ) NOT BETWEEN 1 AND 200
        OR pg_catalog.octet_length(p_full_name) > 800
        OR p_full_name ~ '[[:cntrl:]]'
    THEN
        RAISE EXCEPTION 'Invalid registration input'
            USING ERRCODE = '22023';
    END IF;

    IF p_password_hash IS NULL
        OR pg_catalog.octet_length(p_password_hash) > 512
        OR p_password_hash !~ '^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$'
    THEN
        RAISE EXCEPTION 'Invalid registration input'
            USING ERRCODE = '22023';
    END IF;

    v_user_id := pg_catalog.gen_random_uuid();
    v_workspace_id := pg_catalog.gen_random_uuid();

    INSERT INTO public.users (
        id,
        email,
        full_name
    )
    VALUES (
        v_user_id,
        p_email,
        pg_catalog.btrim(p_full_name)
    );

    INSERT INTO public.user_credentials (
        user_id,
        password_hash
    )
    VALUES (
        v_user_id,
        p_password_hash
    );

    INSERT INTO public.workspaces (
        id,
        owner_id,
        name,
        slug
    )
    VALUES (
        v_workspace_id,
        v_user_id,
        'Personal Workspace',
        'workspace-' || v_workspace_id::TEXT
    );

    INSERT INTO public.workspace_members (
        workspace_id,
        user_id,
        role
    )
    VALUES (
        v_workspace_id,
        v_user_id,
        'owner'
    );

    RETURN QUERY
    SELECT v_user_id, v_workspace_id;
END;
$function$;

ALTER FUNCTION
    gruman_security.create_pending_user(TEXT, TEXT, TEXT)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
    gruman_security.create_pending_user(TEXT, TEXT, TEXT)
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
            'gruman_security.create_pending_user(text,text,text)',
            'EXECUTE'
        ) THEN
            RAISE EXCEPTION
                'Unexpected registration privilege';
        END IF;
    END LOOP;
END;
$verification$;

COMMIT;
