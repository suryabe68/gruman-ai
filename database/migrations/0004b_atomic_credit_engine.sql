-- GRUMAN AI
-- Phase 3 / Step 3.2
-- Atomic credit engine foundation
-- Runtime execution remains disabled.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE ROLE gruman_credit_engine_owner
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    BYPASSRLS;

GRANT USAGE ON SCHEMA public
TO gruman_credit_engine_owner;

GRANT USAGE ON SCHEMA gruman_security
TO gruman_credit_engine_owner;

CREATE TABLE public.credit_engine_operations (
    id uuid PRIMARY KEY
        DEFAULT pg_catalog.gen_random_uuid(),

    workspace_id uuid NOT NULL,

    actor_user_id uuid NOT NULL,

    reservation_id uuid NOT NULL,

    operation_type text NOT NULL,

    idempotency_key text NOT NULL,

    request_payload jsonb NOT NULL,

    result_payload jsonb NOT NULL,

    created_at timestamptz NOT NULL
        DEFAULT pg_catalog.clock_timestamp(),

    CONSTRAINT credit_engine_operation_type_valid
        CHECK (
            operation_type IN (
                'reserve',
                'resolve'
            )
        ),

    CONSTRAINT credit_engine_operation_key_valid
        CHECK (
            idempotency_key ~
                '^[A-Za-z0-9_-]{16,128}$'
        ),

    CONSTRAINT credit_engine_request_valid
        CHECK (
            pg_catalog.jsonb_typeof(
                request_payload
            ) = 'object'
        ),

    CONSTRAINT credit_engine_result_valid
        CHECK (
            pg_catalog.jsonb_typeof(
                result_payload
            ) = 'object'
        ),

    CONSTRAINT credit_engine_operation_unique
        UNIQUE (
            workspace_id,
            idempotency_key
        ),

    CONSTRAINT credit_engine_reservation_fk
        FOREIGN KEY (
            workspace_id,
            reservation_id
        )
        REFERENCES public.credit_reservations (
            workspace_id,
            id
        )
        ON DELETE RESTRICT,

    CONSTRAINT credit_engine_actor_fk
        FOREIGN KEY (actor_user_id)
        REFERENCES public.users (id)
        ON DELETE RESTRICT
);

CREATE UNIQUE INDEX credit_engine_one_operation_idx
ON public.credit_engine_operations (
    reservation_id,
    operation_type
);

ALTER TABLE public.credit_engine_operations
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.credit_engine_operations
    FORCE ROW LEVEL SECURITY;

CREATE TRIGGER reject_record_mutation
BEFORE UPDATE OR DELETE
ON public.credit_engine_operations
FOR EACH ROW
EXECUTE FUNCTION public.fn_reject_record_mutation();

CREATE TRIGGER reject_table_truncate
BEFORE TRUNCATE
ON public.credit_engine_operations
FOR EACH STATEMENT
EXECUTE FUNCTION public.fn_reject_record_mutation();

REVOKE ALL PRIVILEGES
ON TABLE public.credit_engine_operations
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;

COMMENT ON TABLE public.credit_engine_operations
IS 'Immutable successful credit operation results
for durable idempotency and transaction recovery.
No direct runtime access permitted.';

-- ============================================================
-- ATOMIC CREDIT RESERVATION
-- Internal implementation only.
-- No runtime execution grants.
-- ============================================================

CREATE FUNCTION gruman_security.reserve_generation_credits(
    p_session_token text,
    p_workspace_id uuid,
    p_reference_id uuid,
    p_credits bigint,
    p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, pg_temp
AS $function$
DECLARE
    v_user_id uuid;
    v_session_id uuid;
    v_role text;

    v_balance bigint;
    v_reserved bigint;

    v_reservation_id uuid;
    v_expires_at timestamptz;

    v_request jsonb;
    v_result jsonb;

    v_existing public.credit_engine_operations%ROWTYPE;

BEGIN
    -- Validate all input parameters.

    IF p_session_token IS NULL
       OR p_session_token !~ '^[0-9a-f]{64}$'
       OR p_workspace_id IS NULL
       OR p_reference_id IS NULL
       OR p_credits IS NULL
       OR p_credits <= 0
       OR p_idempotency_key IS NULL
       OR p_idempotency_key !~ '^[A-Za-z0-9_-]{16,128}$'
    THEN
        RAISE EXCEPTION 'Invalid credit reservation request'
            USING ERRCODE = '22023';
    END IF;

    -- Serialize credit operations within the workspace.

    SELECT
        w.credit_balance,
        w.reserved_credits
    INTO
        v_balance,
        v_reserved
    FROM public.workspaces AS w
    WHERE w.id = p_workspace_id
      AND w.deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    -- Authenticate and lock authorization records.
    -- Prevent concurrent revocation or role changes
    -- from bypassing transaction authorization.

    SELECT
        u.id,
        s.id,
        m.role
    INTO
        v_user_id,
        v_session_id,
        v_role
    FROM public.user_sessions AS s

    JOIN public.users AS u
        ON u.id = s.user_id

    JOIN public.workspace_members AS m
        ON m.user_id = u.id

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

      AND m.workspace_id = p_workspace_id
      AND m.role IN ('owner', 'editor')

    FOR SHARE OF s, u, m;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;
        -- Revalidate session expiry after acquiring locks.

    IF NOT EXISTS (
        SELECT 1
        FROM public.user_sessions AS s
        WHERE s.id = v_session_id
          AND s.user_id = v_user_id
          AND s.revoked_at IS NULL
          AND s.expires_at >
              pg_catalog.clock_timestamp()
          AND s.absolute_expires_at >
              pg_catalog.clock_timestamp()
    )
    THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    -- Build a canonical request payload.
    -- Never store raw session tokens.

    v_request := pg_catalog.jsonb_build_object(
        'operation', 'reserve',
        'workspace_id', p_workspace_id,
        'actor_user_id', v_user_id,
        'reference_type', 'generation',
        'reference_id', p_reference_id,
        'credits', p_credits
    );

    -- Durable idempotency lookup.

    SELECT *
    INTO v_existing
    FROM public.credit_engine_operations AS op
    WHERE op.workspace_id = p_workspace_id
      AND op.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.operation_type <> 'reserve'
           OR v_existing.actor_user_id <> v_user_id
           OR v_existing.request_payload
                IS DISTINCT FROM v_request
        THEN
            RAISE EXCEPTION 'Idempotency conflict'
                USING ERRCODE = '22023';
        END IF;

        RETURN v_existing.result_payload;

    END IF;

    -- Prevent duplicate reservation references.

    IF EXISTS (
        SELECT 1
        FROM public.credit_reservations AS r
        WHERE r.workspace_id = p_workspace_id
          AND r.reference_type = 'generation'
          AND r.reference_id = p_reference_id
    )
    THEN
        RAISE EXCEPTION 'Generation already reserved'
            USING ERRCODE = '23505';
    END IF;

    -- Prevent overspending.

    IF p_credits > (v_balance - v_reserved) THEN
        RAISE EXCEPTION 'Insufficient credits'
            USING ERRCODE = 'P0001';
    END IF;

    v_reservation_id :=
        pg_catalog.gen_random_uuid();

    v_expires_at :=
        pg_catalog.clock_timestamp()
        + interval '30 minutes';

    -- Create reservation.

    INSERT INTO public.credit_reservations (
        id,
        workspace_id,
        user_id,
        reference_type,
        reference_id,
        reserved_credits,
        captured_credits,
        released_credits,
        status,
        idempotency_key,
        expires_at
    )
    VALUES (
        v_reservation_id,
        p_workspace_id,
        v_user_id,
        'generation',
        p_reference_id,
        p_credits,
        0,
        0,
        'reserved',
        p_idempotency_key,
        v_expires_at
    );

    -- Update reserved balance.
    -- Total credit balance is not deducted yet.

    UPDATE public.workspaces
    SET reserved_credits =
        reserved_credits + p_credits
    WHERE id = p_workspace_id

    RETURNING
        credit_balance,
        reserved_credits
    INTO
        v_balance,
        v_reserved;

    -- Record immutable ledger entry.

    INSERT INTO public.credit_ledger_entries (
        workspace_id,
        user_id,
        reservation_id,
        entry_type,
        credit_delta,
        reserved_delta,
        balance_after,
        reserved_after,
        idempotency_key,
        metadata
    )
    VALUES (
        p_workspace_id,
        v_user_id,
        v_reservation_id,
        'reserve',
        0,
        p_credits,
        v_balance,
        v_reserved,
        'reserve:' || v_reservation_id::text,
        pg_catalog.jsonb_build_object(
            'reference_type', 'generation',
            'reference_id', p_reference_id
        )
    );

    -- Store exact committed operation result.
    -- Serialize bigint values as strings
    -- to preserve JavaScript numeric precision.

    v_result := pg_catalog.jsonb_build_object(
        'reservation_id', v_reservation_id,
        'workspace_id', p_workspace_id,
        'reference_id', p_reference_id,
        'status', 'reserved',
        'reserved_credits', p_credits::text,
        'credit_balance', v_balance::text,
        'workspace_reserved_credits', v_reserved::text,
        'available_credits',
            (v_balance - v_reserved)::text,
        'expires_at', v_expires_at
    );

    INSERT INTO public.credit_engine_operations (
        workspace_id,
        actor_user_id,
        reservation_id,
        operation_type,
        idempotency_key,
        request_payload,
        result_payload
    )
    VALUES (
        p_workspace_id,
        v_user_id,
        v_reservation_id,
        'reserve',
        p_idempotency_key,
        v_request,
        v_result
    );

    RETURN v_result;

END;
$function$;


ALTER FUNCTION gruman_security.reserve_generation_credits(
    text,
    uuid,
    uuid,
    bigint,
    text
)
OWNER TO gruman_credit_engine_owner;


REVOKE ALL PRIVILEGES
ON FUNCTION gruman_security.reserve_generation_credits(
    text,
    uuid,
    uuid,
    bigint,
    text
)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;


COMMENT ON FUNCTION
gruman_security.reserve_generation_credits(
    text,
    uuid,
    uuid,
    bigint,
    text
)
IS 'Internal atomic credit reservation function.
Runtime execution disabled pending security,
pricing and concurrency verification.';


-- ============================================================
-- ATOMIC CREDIT RESOLUTION
-- Capture, release and partial capture.
-- Internal execution only.
-- ============================================================

CREATE FUNCTION gruman_security.resolve_generation_credits(
    p_workspace_id uuid,
    p_reservation_id uuid,
    p_capture_credits bigint,
    p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, pg_temp
AS $function$
DECLARE
    v_reservation public.credit_reservations%ROWTYPE;
    v_existing public.credit_engine_operations%ROWTYPE;

    v_balance bigint;
    v_reserved bigint;

    v_release_credits bigint;
    v_status text;
    v_resolved_at timestamptz;

    v_request jsonb;
    v_result jsonb;

BEGIN

    -- Strict input validation.

    IF p_workspace_id IS NULL
       OR p_reservation_id IS NULL
       OR p_capture_credits IS NULL
       OR p_capture_credits < 0
       OR p_idempotency_key IS NULL
       OR p_idempotency_key !~ '^[A-Za-z0-9_-]{16,128}$'
    THEN
        RAISE EXCEPTION 'Invalid credit resolution request'
            USING ERRCODE = '22023';
    END IF;

    -- Always acquire workspace lock first.

    SELECT
        w.credit_balance,
        w.reserved_credits
    INTO
        v_balance,
        v_reserved
    FROM public.workspaces AS w
    WHERE w.id = p_workspace_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Workspace unavailable'
            USING ERRCODE = '42501';
    END IF;

    -- Lock reservation within the same workspace.

    SELECT *
    INTO v_reservation
    FROM public.credit_reservations AS r
    WHERE r.workspace_id = p_workspace_id
      AND r.id = p_reservation_id
      AND r.reference_type = 'generation'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Reservation unavailable'
            USING ERRCODE = '42501';
    END IF;

    -- Canonical request payload.

    v_request := pg_catalog.jsonb_build_object(
        'operation', 'resolve',
        'workspace_id', p_workspace_id,
        'reservation_id', p_reservation_id,
        'capture_credits', p_capture_credits
    );

    -- Durable idempotency recovery.

    SELECT *
    INTO v_existing
    FROM public.credit_engine_operations AS op
    WHERE op.workspace_id = p_workspace_id
      AND op.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing.operation_type <> 'resolve'
           OR v_existing.reservation_id <> p_reservation_id
           OR v_existing.request_payload
                IS DISTINCT FROM v_request
        THEN
            RAISE EXCEPTION 'Idempotency conflict'
                USING ERRCODE = '22023';
        END IF;

        RETURN v_existing.result_payload;

    END IF;

    -- Prevent repeated terminal resolution.

    IF v_reservation.status <> 'reserved' THEN
        RAISE EXCEPTION 'Reservation already resolved'
            USING ERRCODE = '55000';
    END IF;

    -- Never capture more than originally reserved.

    IF p_capture_credits >
        v_reservation.reserved_credits
    THEN
        RAISE EXCEPTION 'Capture exceeds reservation'
            USING ERRCODE = '22023';
    END IF;

    -- Validate accounting invariants.

    IF v_reserved <
        v_reservation.reserved_credits
       OR v_balance < v_reserved
    THEN
        RAISE EXCEPTION 'Credit accounting invariant violated'
            USING ERRCODE = '23514';
    END IF;

    v_release_credits :=
        v_reservation.reserved_credits
        - p_capture_credits;

    v_resolved_at :=
        pg_catalog.clock_timestamp();

    -- Determine terminal reservation state.

    IF p_capture_credits = 0 THEN

        v_status := 'released';

    ELSIF v_release_credits = 0 THEN

        v_status := 'captured';

    ELSE

        v_status := 'partially_captured';

    END IF;

    -- Capture consumed credits.

    IF p_capture_credits > 0 THEN

        UPDATE public.workspaces
        SET
            credit_balance =
                credit_balance - p_capture_credits,

            reserved_credits =
                reserved_credits - p_capture_credits

        WHERE id = p_workspace_id

        RETURNING
            credit_balance,
            reserved_credits
        INTO
            v_balance,
            v_reserved;

        INSERT INTO public.credit_ledger_entries (
            workspace_id,
            user_id,
            reservation_id,
            entry_type,
            credit_delta,
            reserved_delta,
            balance_after,
            reserved_after,
            idempotency_key,
            metadata
        )
        VALUES (
            p_workspace_id,
            v_reservation.user_id,
            p_reservation_id,
            'capture',
            -p_capture_credits,
            -p_capture_credits,
            v_balance,
            v_reserved,
            'capture:' || p_reservation_id::text,
            pg_catalog.jsonb_build_object(
                'reference_type',
                v_reservation.reference_type,
                'reference_id',
                v_reservation.reference_id
            )
        );

    END IF;

    -- Release unused credits.

    IF v_release_credits > 0 THEN

        UPDATE public.workspaces
        SET reserved_credits =
            reserved_credits - v_release_credits

        WHERE id = p_workspace_id

        RETURNING
            credit_balance,
            reserved_credits
        INTO
            v_balance,
            v_reserved;

        INSERT INTO public.credit_ledger_entries (
            workspace_id,
            user_id,
            reservation_id,
            entry_type,
            credit_delta,
            reserved_delta,
            balance_after,
            reserved_after,
            idempotency_key,
            metadata
        )
        VALUES (
            p_workspace_id,
            v_reservation.user_id,
            p_reservation_id,
            'release',
            0,
            -v_release_credits,
            v_balance,
            v_reserved,
            'release:' || p_reservation_id::text,
            pg_catalog.jsonb_build_object(
                'reference_type',
                v_reservation.reference_type,
                'reference_id',
                v_reservation.reference_id
            )
        );

    END IF;

    -- Finalize reservation exactly once.

    UPDATE public.credit_reservations
    SET
        captured_credits = p_capture_credits,
        released_credits = v_release_credits,
        status = v_status,
        resolved_at = v_resolved_at

    WHERE workspace_id = p_workspace_id
      AND id = p_reservation_id
      AND status = 'reserved';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Reservation resolution conflict'
            USING ERRCODE = '55000';
    END IF;

    -- Exact result snapshot.
    -- Bigint values are serialized as strings.

    v_result := pg_catalog.jsonb_build_object(
        'workspace_id', p_workspace_id,
        'reservation_id', p_reservation_id,
        'reference_id', v_reservation.reference_id,
        'status', v_status,

        'original_reserved_credits',
            v_reservation.reserved_credits::text,

        'captured_credits',
            p_capture_credits::text,

        'released_credits',
            v_release_credits::text,

        'credit_balance',
            v_balance::text,

        'workspace_reserved_credits',
            v_reserved::text,

        'available_credits',
            (v_balance - v_reserved)::text,

        'resolved_at',
            v_resolved_at
    );

    -- Persist operation result in the same transaction.

    INSERT INTO public.credit_engine_operations (
        workspace_id,
        actor_user_id,
        reservation_id,
        operation_type,
        idempotency_key,
        request_payload,
        result_payload
    )
    VALUES (
        p_workspace_id,
        v_reservation.user_id,
        p_reservation_id,
        'resolve',
        p_idempotency_key,
        v_request,
        v_result
    );

    RETURN v_result;

END;
$function$;


ALTER FUNCTION gruman_security.resolve_generation_credits(
    uuid,
    uuid,
    bigint,
    text
)
OWNER TO gruman_credit_engine_owner;


REVOKE ALL PRIVILEGES
ON FUNCTION gruman_security.resolve_generation_credits(
    uuid,
    uuid,
    bigint,
    text
)
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor,
     gruman_auth_user;


COMMENT ON FUNCTION
gruman_security.resolve_generation_credits(
    uuid,
    uuid,
    bigint,
    text
)
IS 'Internal atomic credit resolution.
Supports capture, release and partial capture.
Runtime execution disabled pending trusted
worker authorization and security verification.';


-- ============================================================
-- INTERNAL ENGINE TABLE PRIVILEGES
-- No runtime role receives direct table access.
-- ============================================================

GRANT SELECT, INSERT
ON TABLE public.credit_engine_operations
TO gruman_credit_engine_owner;

GRANT SELECT, INSERT
ON TABLE public.credit_reservations
TO gruman_credit_engine_owner;

GRANT UPDATE (
    captured_credits,
    released_credits,
    status,
    resolved_at
)
ON TABLE public.credit_reservations
TO gruman_credit_engine_owner;

GRANT SELECT, INSERT
ON TABLE public.credit_ledger_entries
TO gruman_credit_engine_owner;

GRANT SELECT
ON TABLE public.workspaces
TO gruman_credit_engine_owner;

GRANT UPDATE (
    credit_balance,
    reserved_credits
)
ON TABLE public.workspaces
TO gruman_credit_engine_owner;

-- Authorization row locking requires UPDATE
-- privilege on at least one column.

GRANT SELECT
ON TABLE
    public.users,
    public.user_sessions,
    public.workspace_members
TO gruman_credit_engine_owner;

GRANT UPDATE (id)
ON TABLE public.users
TO gruman_credit_engine_owner;

GRANT UPDATE (id)
ON TABLE public.user_sessions
TO gruman_credit_engine_owner;

GRANT UPDATE (id)
ON TABLE public.workspace_members
TO gruman_credit_engine_owner;


COMMIT;