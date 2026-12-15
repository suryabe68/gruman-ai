BEGIN;

SET LOCAL search_path = pg_catalog, pg_temp;

CREATE SCHEMA gruman_security
AUTHORIZATION gruman_security_admin;

REVOKE ALL ON SCHEMA gruman_security
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor;

GRANT SELECT (
    id,
    user_id,
    session_token_hash,
    expires_at,
    absolute_expires_at,
    revoked_at
)
ON public.user_sessions
TO gruman_security_admin;

GRANT SELECT (
    id,
    status,
    deleted_at,
    email_verified_at
)
ON public.users
TO gruman_security_admin;

GRANT SELECT (
    workspace_id,
    user_id,
    role
)
ON public.workspace_members
TO gruman_security_admin;

GRANT SELECT (
    id,
    deleted_at
)
ON public.workspaces
TO gruman_security_admin;

CREATE FUNCTION gruman_security.resolve_workspace_identity(
    p_session_token text,
    p_workspace_id uuid
)
RETURNS TABLE (
    authenticated_user_id uuid,
    authenticated_session_id uuid,
    authenticated_workspace_id uuid,
    authenticated_workspace_role text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
BEGIN

    IF p_session_token IS NULL
       OR p_session_token !~ '^[0-9a-f]{64}$'
       OR p_workspace_id IS NULL
    THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        u.id,
        s.id,
        w.id,
        m.role
    FROM public.user_sessions AS s
    JOIN public.users AS u
        ON u.id = s.user_id
    JOIN public.workspace_members AS m
        ON m.user_id = u.id
    JOIN public.workspaces AS w
        ON w.id = m.workspace_id
    WHERE s.session_token_hash =
        pg_catalog.encode(
            pg_catalog.sha256(
                pg_catalog.convert_to(
                    p_session_token,
                    'UTF8'
                )
            ),
            'hex'
        )
      AND s.revoked_at IS NULL
      AND s.expires_at > pg_catalog.clock_timestamp()
      AND s.absolute_expires_at >
          pg_catalog.clock_timestamp()
      AND u.status = 'active'
      AND u.deleted_at IS NULL
      AND u.email_verified_at IS NOT NULL
      AND w.id = p_workspace_id
      AND w.deleted_at IS NULL
      AND m.role IN ('owner', 'editor', 'viewer');

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

END;
$function$;

ALTER FUNCTION
gruman_security.resolve_workspace_identity(text, uuid)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
gruman_security.resolve_workspace_identity(text, uuid)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor;

COMMIT;
