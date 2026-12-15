BEGIN;

SET LOCAL search_path = pg_catalog, pg_temp;

CREATE FUNCTION gruman_security.can_read_workspace(
    p_workspace_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_token text;
    v_workspace text;
BEGIN

    v_token := pg_catalog.current_setting(
        'gruman.session_token', true
    );

    v_workspace := pg_catalog.current_setting(
        'gruman.workspace_id', true
    );

    IF p_workspace_id IS NULL
       OR v_token IS NULL
       OR v_token !~ '^[0-9a-f]{64}$'
       OR v_workspace IS DISTINCT FROM p_workspace_id::text
    THEN
        RETURN false;
    END IF;

    PERFORM
        gruman_security.resolve_workspace_identity(
            v_token,
            p_workspace_id
        );

    RETURN FOUND;

EXCEPTION
    WHEN insufficient_privilege THEN
        RETURN false;
END;
$function$;

ALTER FUNCTION
gruman_security.can_read_workspace(uuid)
OWNER TO gruman_security_admin;

REVOKE ALL ON FUNCTION
gruman_security.can_read_workspace(uuid)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor;

CREATE POLICY workspace_authenticated_read
ON public.workspaces
FOR SELECT
TO gruman_app_user
USING (
    deleted_at IS NULL
    AND gruman_security.can_read_workspace(id)
);

CREATE POLICY workspace_members_authenticated_read
ON public.workspace_members
FOR SELECT
TO gruman_app_user
USING (
    gruman_security.can_read_workspace(workspace_id)
);

COMMIT;
