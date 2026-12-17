BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

LOCK TABLE public.payment_orders
IN ACCESS EXCLUSIVE MODE;

-- Require a separate migration strategy if
-- historical payment orders already exist.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.payment_orders
    ) THEN
        RAISE EXCEPTION
            'Checkout foundation requires an empty payment order table';
    END IF;
END;
$$;

-- Every new purchase must reference an immutable
-- credit pack pricing version.

ALTER TABLE public.payment_orders
    ALTER COLUMN credit_pack_version_id
    SET NOT NULL;

-- Prevent payment creation until checkout
-- authorization and reconciliation are verified.

ALTER TABLE public.payment_orders
    ADD CONSTRAINT checkout_order_activation_blocked
    CHECK (FALSE);

-- Protect permanent order identity.

CREATE FUNCTION public.fn_protect_checkout_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
        RAISE EXCEPTION
            'Payment order identity is immutable'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_checkout_identity
BEFORE UPDATE ON public.payment_orders
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_checkout_identity();

-- Prevent financial order history deletion.

CREATE FUNCTION public.fn_reject_checkout_removal()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION
        'Payment order removal is prohibited'
        USING ERRCODE = '42501';

    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_reject_checkout_delete
BEFORE DELETE ON public.payment_orders
FOR EACH ROW
EXECUTE FUNCTION public.fn_reject_checkout_removal();

CREATE TRIGGER trg_reject_checkout_truncate
BEFORE TRUNCATE ON public.payment_orders
FOR EACH STATEMENT
EXECUTE FUNCTION public.fn_reject_checkout_removal();

REVOKE ALL
ON FUNCTION public.fn_protect_checkout_identity()
FROM PUBLIC;

REVOKE ALL
ON FUNCTION public.fn_reject_checkout_removal()
FROM PUBLIC;

-- Dedicated checkout function owner.
-- No login or runtime role membership.

CREATE ROLE gruman_checkout_engine_owner
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    BYPASSRLS;

GRANT USAGE ON SCHEMA public
TO gruman_checkout_engine_owner;

GRANT USAGE ON SCHEMA gruman_security
TO gruman_checkout_engine_owner;

-- Read access required for authorization
-- and trusted financial snapshots.

-- Least-privilege authorization access.

GRANT SELECT (
    id,
    status,
    deleted_at,
    email_verified_at
)
ON public.users
TO gruman_checkout_engine_owner;

GRANT SELECT (
    id,
    user_id,
    session_token_hash,
    revoked_at,
    expires_at,
    absolute_expires_at
)
ON public.user_sessions
TO gruman_checkout_engine_owner;

GRANT SELECT (
    id,
    owner_id,
    deleted_at
)
ON public.workspaces
TO gruman_checkout_engine_owner;

GRANT SELECT (
    user_id,
    workspace_id,
    role
)
ON public.workspace_members
TO gruman_checkout_engine_owner;

-- Published pricing access.

GRANT SELECT (
    id,
    is_active,
    current_pricing_version_id
)
ON public.credit_packs
TO gruman_checkout_engine_owner;

-- Required by the current pricing row snapshot.

GRANT SELECT ON public.credit_pack_versions
TO gruman_checkout_engine_owner;

-- Restricted merchant authorization access.

GRANT SELECT (
    id,
    account_code,
    provider,
    environment,
    business_type,
    status
)
ON public.payment_merchant_accounts
TO gruman_checkout_engine_owner;

-- Required by the current immutable order
-- snapshot and INSERT RETURNING operations.

GRANT SELECT ON public.payment_orders
TO gruman_checkout_engine_owner;

-- PostgreSQL row locking requires UPDATE
-- permission on at least one column.

GRANT UPDATE (id) ON
    public.users,
    public.user_sessions,
    public.workspaces,
    public.workspace_members,
    public.credit_packs,
    public.payment_merchant_accounts
TO gruman_checkout_engine_owner;

-- Only the columns required to create
-- an internal pending order.

GRANT INSERT (
    id,
    workspace_id,
    user_id,
    credit_pack_id,
    credit_pack_version_id,
    merchant_account_id,
    provider,
    amount_minor,
    credits_to_grant,
    currency,
    status,
    idempotency_key
)
ON public.payment_orders
TO gruman_checkout_engine_owner;


CREATE FUNCTION gruman_security.create_checkout_order(
    p_session_token text,
    p_workspace_id uuid,
    p_credit_pack_id uuid,
    p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_user_id uuid;
    v_session_id uuid;

    v_workspace_owner_id uuid;
    v_version_id uuid;
    v_merchant_id uuid;

    v_pack public.credit_pack_versions%ROWTYPE;
    v_order public.payment_orders%ROWTYPE;

    v_replayed boolean := false;

BEGIN

    -- 1. Strict input validation.

    IF p_session_token IS NULL
       OR p_session_token !~ '^[0-9a-f]{64}$'
       OR p_workspace_id IS NULL
       OR p_credit_pack_id IS NULL
       OR p_idempotency_key IS NULL
       OR p_idempotency_key
          !~ '^[A-Za-z0-9_-]{16,128}$'
    THEN
        RAISE EXCEPTION 'Invalid checkout request'
            USING ERRCODE = '22023';
    END IF;


    -- 2. Preliminary authorization.
    -- Reject unauthorized requests before
    -- acquiring the workspace write lock.

    IF NOT EXISTS (
        SELECT 1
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
          AND s.expires_at > clock_timestamp()
          AND s.absolute_expires_at > clock_timestamp()

          AND u.status = 'active'
          AND u.deleted_at IS NULL
          AND u.email_verified_at IS NOT NULL

          AND w.id = p_workspace_id
          AND w.deleted_at IS NULL
          AND w.owner_id = u.id

          AND m.role = 'owner'
    )
    THEN
        RAISE EXCEPTION 'Checkout access denied'
            USING ERRCODE = '42501';
    END IF;


    -- 3. Serialize checkout requests
    -- within the workspace.

    SELECT w.owner_id
    INTO v_workspace_owner_id
    FROM public.workspaces AS w
    WHERE w.id = p_workspace_id
      AND w.deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Checkout access denied'
            USING ERRCODE = '42501';
    END IF;


    -- 4. Revalidate and lock authorization records.
    -- Protect against concurrent role changes,
    -- session revocation and user suspension.

    SELECT u.id, s.id
    INTO v_user_id, v_session_id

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
      AND s.expires_at > clock_timestamp()
      AND s.absolute_expires_at > clock_timestamp()

      AND u.status = 'active'
      AND u.deleted_at IS NULL
      AND u.email_verified_at IS NOT NULL

      AND u.id = v_workspace_owner_id

      AND m.workspace_id = p_workspace_id
      AND m.role = 'owner'

    FOR SHARE OF s, u, m;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Checkout access denied'
            USING ERRCODE = '42501';
    END IF;


    -- 5. Recheck session expiry after locking.

    IF NOT EXISTS (
        SELECT 1
        FROM public.user_sessions AS s
        WHERE s.id = v_session_id
          AND s.user_id = v_user_id
          AND s.revoked_at IS NULL
          AND s.expires_at > clock_timestamp()
          AND s.absolute_expires_at > clock_timestamp()
    )
    THEN
        RAISE EXCEPTION 'Checkout access denied'
            USING ERRCODE = '42501';
    END IF;


    -- 6. Durable idempotency lookup.
    -- Existing orders retain original pricing.

    SELECT o.*
    INTO v_order
    FROM public.payment_orders AS o
    WHERE o.workspace_id = p_workspace_id
      AND o.idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_order.user_id IS DISTINCT FROM v_user_id
           OR v_order.credit_pack_id
              IS DISTINCT FROM p_credit_pack_id
        THEN
            RAISE EXCEPTION
                'Checkout idempotency conflict'
                USING ERRCODE = '22023';
        END IF;

        -- This foundation supports pending orders only.

        IF v_order.status <> 'pending'
           OR v_order.provider <> 'razorpay'
           OR v_order.currency <> 'INR'
           OR v_order.provider_order_id IS NOT NULL
           OR v_order.provider_payment_id IS NOT NULL
           OR v_order.paid_at IS NOT NULL
           OR v_order.settled_at IS NOT NULL
        THEN
            RAISE EXCEPTION
                'Checkout requires reconciliation'
                USING ERRCODE = '55000';
        END IF;

        v_replayed := true;

    ELSE

        -- 7. Resolve the published pricing version.
        -- Never accept price or credits from a client.

        SELECT p.current_pricing_version_id
        INTO v_version_id
        FROM public.credit_packs AS p
        WHERE p.id = p_credit_pack_id
          AND p.is_active = true
          AND p.current_pricing_version_id IS NOT NULL
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Credit pack unavailable'
                USING ERRCODE = '55000';
        END IF;


        SELECT v.*
        INTO v_pack
        FROM public.credit_pack_versions AS v
        WHERE v.id = v_version_id
          AND v.credit_pack_id = p_credit_pack_id
          AND v.currency = 'INR';

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Credit pack version unavailable'
                USING ERRCODE = '55000';
        END IF;


        -- Exact integer range for future SDK conversion.

        IF v_pack.price_minor > 9007199254740991
        THEN
            RAISE EXCEPTION
                'Unsupported checkout amount'
                USING ERRCODE = '22023';
        END IF;


        -- 8. Bind the approved disabled test merchant.
        -- No external merchant credentials are used.

        SELECT m.id
        INTO v_merchant_id

        FROM public.payment_merchant_accounts AS m

        WHERE m.account_code = 'razorpay-individual-test'
          AND m.provider = 'razorpay'
          AND m.environment = 'test'
          AND m.business_type = 'individual'
          AND m.status = 'disabled'

        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Checkout merchant unavailable'
                USING ERRCODE = '55000';
        END IF;


        -- Recheck expiry immediately before insertion.

        IF NOT EXISTS (
            SELECT 1
            FROM public.user_sessions AS s
            WHERE s.id = v_session_id
              AND s.user_id = v_user_id
              AND s.revoked_at IS NULL
              AND s.expires_at > clock_timestamp()
              AND s.absolute_expires_at > clock_timestamp()
        )
        THEN
            RAISE EXCEPTION 'Checkout access denied'
                USING ERRCODE = '42501';
        END IF;


        -- 9. Create the immutable purchase snapshot.
        -- The main database activation constraint
        -- intentionally prevents this insertion.

        INSERT INTO public.payment_orders (
            id,
            workspace_id,
            user_id,
            credit_pack_id,
            credit_pack_version_id,
            merchant_account_id,
            provider,
            amount_minor,
            credits_to_grant,
            currency,
            status,
            idempotency_key
        )
        VALUES (
            gen_random_uuid(),
            p_workspace_id,
            v_user_id,
            p_credit_pack_id,
            v_version_id,
            v_merchant_id,
            'razorpay',
            v_pack.price_minor,
            v_pack.credits,
            'INR',
            'pending',
            p_idempotency_key
        )
        RETURNING *
        INTO v_order;

    END IF;


    -- 10. Return sanitized financial data.
    -- No raw session token or credentials.

    RETURN jsonb_build_object(
        'order', jsonb_build_object(
            'orderId', v_order.id,
            'workspaceId', v_order.workspace_id,
            'userId', v_order.user_id,

            'creditPackId', v_order.credit_pack_id,
            'creditPackVersionId',
                v_order.credit_pack_version_id,

            'merchantAccountId',
                v_order.merchant_account_id,

            'provider', v_order.provider,

            'amountMinor', v_order.amount_minor::text,
            'creditsToGrant',
                v_order.credits_to_grant::text,

            'currency', v_order.currency,
            'idempotencyKey', v_order.idempotency_key,
            'status', v_order.status
        ),

        'replayed', v_replayed,

        'paymentVerified', false,
        'settlementVerified', false,
        'creditAllocationAuthorized', false,
        'hostedCheckoutEnabled', false
    );

END;
$function$;


-- Assign dedicated function ownership.

ALTER FUNCTION gruman_security.create_checkout_order(
    text, uuid, uuid, text
)
OWNER TO gruman_checkout_engine_owner;


-- No application runtime may execute this
-- function until separate activation approval.

REVOKE ALL
ON FUNCTION gruman_security.create_checkout_order(
    text, uuid, uuid, text
)
FROM
    PUBLIC,
    gruman_app_user,
    gruman_auth_user,
    gruman_worker_user,
    gruman_webhook_ingestor;


COMMIT;