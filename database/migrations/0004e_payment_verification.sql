BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, pg_temp;

LOCK TABLE
    public.payment_merchant_accounts,
    public.payment_orders,
    public.payment_events
IN ACCESS EXCLUSIVE MODE;

-- 1. Migration safety precondition.

DO $$
BEGIN

    IF EXISTS (
        SELECT 1 FROM public.payment_orders
    ) OR EXISTS (
        SELECT 1 FROM public.payment_events
    ) THEN
        RAISE EXCEPTION
            'Existing payment history requires separate review'
            USING ERRCODE = '55000';
    END IF;

END;
$$;

-- 2. Protect external provider identity.

CREATE FUNCTION public.fn_protect_payment_provider_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    IF OLD.provider_order_id IS NOT NULL
       AND NEW.provider_order_id
           IS DISTINCT FROM OLD.provider_order_id
    THEN
        RAISE EXCEPTION
            'Provider order identity is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.provider_payment_id IS NOT NULL
       AND NEW.provider_payment_id
           IS DISTINCT FROM OLD.provider_payment_id
    THEN
        RAISE EXCEPTION
            'Provider payment identity is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.paid_at IS NOT NULL
       AND NEW.paid_at
           IS DISTINCT FROM OLD.paid_at
    THEN
        RAISE EXCEPTION
            'Verified payment timestamp is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.settled_at IS NOT NULL
       AND NEW.settled_at
           IS DISTINCT FROM OLD.settled_at
    THEN
        RAISE EXCEPTION
            'Settlement timestamp is immutable'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;

END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_protect_payment_provider_identity()
FROM PUBLIC;

CREATE TRIGGER trg_protect_payment_provider_identity
BEFORE UPDATE
ON public.payment_orders
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_protect_payment_provider_identity();

-- 3. Protect provider merchant identity.

CREATE FUNCTION public.fn_protect_merchant_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.provider IS DISTINCT FROM OLD.provider
       OR NEW.environment IS DISTINCT FROM OLD.environment
       OR NEW.account_code IS DISTINCT FROM OLD.account_code
       OR NEW.business_type IS DISTINCT FROM OLD.business_type
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.predecessor_account_id
           IS DISTINCT FROM OLD.predecessor_account_id
    THEN
        RAISE EXCEPTION
            'Merchant identity is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.provider_account_id IS NOT NULL
       AND NEW.provider_account_id
           IS DISTINCT FROM OLD.provider_account_id
    THEN
        RAISE EXCEPTION
            'External merchant identity is immutable'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;

END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_protect_merchant_identity()
FROM PUBLIC;

CREATE TRIGGER trg_protect_merchant_identity
BEFORE UPDATE
ON public.payment_merchant_accounts
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_protect_merchant_identity();

-- 4. Require provider order identity before payment identity.

ALTER TABLE public.payment_orders
ADD CONSTRAINT payment_provider_identity_valid
CHECK (
    provider_payment_id IS NULL
    OR provider_order_id IS NOT NULL
);

ALTER TABLE public.payment_orders
ADD CONSTRAINT payment_verified_identity_valid
CHECK (
    paid_at IS NULL
    OR (
        provider_order_id IS NOT NULL
        AND provider_payment_id IS NOT NULL
    )
);

-- 5. Store normalized signed event evidence.

ALTER TABLE public.payment_events
ADD COLUMN provider_order_id TEXT,
ADD COLUMN provider_payment_id TEXT,
ADD COLUMN provider_account_id TEXT,
ADD COLUMN amount_minor BIGINT,
ADD COLUMN currency TEXT,
ADD COLUMN provider_event_created_at BIGINT,
ADD COLUMN provider_payment_created_at BIGINT,
ADD COLUMN provider_payment_status TEXT,
ADD COLUMN provider_payment_captured BOOLEAN;

ALTER TABLE public.payment_events
ADD CONSTRAINT payment_event_normalized_evidence_valid
CHECK (

    provider_order_id IS NOT NULL
    AND provider_order_id ~ '^order_[A-Za-z0-9]{1,128}$'

    AND provider_payment_id IS NOT NULL
    AND provider_payment_id ~ '^pay_[A-Za-z0-9]{1,128}$'

    AND provider_account_id IS NOT NULL
    AND provider_account_id ~ '^acc_[A-Za-z0-9]{1,128}$'

    AND amount_minor IS NOT NULL
    AND amount_minor BETWEEN 1 AND 9007199254740991

    AND currency IS NOT NULL
    AND currency = 'INR'

    AND provider_event_created_at IS NOT NULL
    AND provider_event_created_at
        BETWEEN 1 AND 9007199254740991

    AND provider_payment_created_at IS NOT NULL
    AND provider_payment_created_at > 0

    AND provider_payment_created_at
        <= provider_event_created_at

    AND provider_payment_status IS NOT NULL

    AND provider_payment_captured IS NOT NULL

    AND provider = 'razorpay'

    AND signature_verified = TRUE

    AND provider_event_id ~ '^[A-Za-z0-9_-]{1,128}$'

    AND (
        (
            event_type = 'payment.authorized'
            AND provider_payment_status = 'authorized'
            AND provider_payment_captured = FALSE
        )
        OR
        (
            event_type = 'payment.captured'
            AND provider_payment_status = 'captured'
            AND provider_payment_captured = TRUE
        )
        OR
        (
            event_type = 'payment.failed'
            AND provider_payment_status = 'failed'
            AND provider_payment_captured = FALSE
        )
    )
);

-- 6. Detect identical signed payload replay,
-- including changed unsigned event ID headers.

CREATE UNIQUE INDEX payment_event_merchant_payload_unique
ON public.payment_events (
    merchant_account_id,
    payload_hash
);

-- 7. Protect recorded event evidence.

CREATE FUNCTION public.fn_protect_payment_event_evidence()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    IF (
        to_jsonb(NEW)
            - 'status'
            - 'processed_at'
            - 'workspace_id'
            - 'payment_order_id'
    ) IS DISTINCT FROM (
        to_jsonb(OLD)
            - 'status'
            - 'processed_at'
            - 'workspace_id'
            - 'payment_order_id'
    ) THEN
        RAISE EXCEPTION
            'Payment event evidence is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.workspace_id IS NOT NULL
       AND NEW.workspace_id
           IS DISTINCT FROM OLD.workspace_id
    THEN
        RAISE EXCEPTION
            'Payment event workspace is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.payment_order_id IS NOT NULL
       AND NEW.payment_order_id
           IS DISTINCT FROM OLD.payment_order_id
    THEN
        RAISE EXCEPTION
            'Payment event order is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.status IN ('processed', 'rejected')
       AND NEW IS DISTINCT FROM OLD
    THEN
        RAISE EXCEPTION
            'Terminal payment event is immutable'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;

END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_protect_payment_event_evidence()
FROM PUBLIC;

CREATE TRIGGER trg_protect_payment_event_evidence
BEFORE UPDATE
ON public.payment_events
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_protect_payment_event_evidence();

CREATE TRIGGER trg_reject_payment_event_removal
BEFORE DELETE
ON public.payment_events
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_reject_record_mutation();

CREATE TRIGGER trg_reject_payment_event_truncate
BEFORE TRUNCATE
ON public.payment_events
FOR EACH STATEMENT
EXECUTE FUNCTION
    public.fn_reject_record_mutation();

-- 8. Keep payment event ingestion disabled.

ALTER TABLE public.payment_events
ADD CONSTRAINT payment_event_activation_blocked
CHECK (FALSE);

-- 9. Preserve runtime restrictions.

REVOKE ALL ON TABLE public.payment_events
FROM PUBLIC,
    gruman_app_user,
    gruman_auth_user,
    gruman_worker_user,
    gruman_webhook_ingestor;

-- 10. Restricted payment verification engine owner.

CREATE ROLE gruman_payment_engine_owner
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    BYPASSRLS;

GRANT USAGE ON SCHEMA public, gruman_security
TO gruman_payment_engine_owner;
-- Restricted column privilege required for row locking.
-- Merchant identity remains protected by its trigger.

GRANT UPDATE (id)
ON public.payment_merchant_accounts
TO gruman_payment_engine_owner;

GRANT SELECT (
    id,
    provider,
    provider_account_id,
    environment,
    status
)
ON public.payment_merchant_accounts
TO gruman_payment_engine_owner;

GRANT SELECT (
    id,
    workspace_id,
    merchant_account_id,
    provider,
    provider_order_id,
    provider_payment_id,
    amount_minor,
    currency,
    status,
    paid_at,
    settled_at
)
ON public.payment_orders
TO gruman_payment_engine_owner;

GRANT SELECT
ON public.payment_events
TO gruman_payment_engine_owner;

GRANT INSERT (
    workspace_id,
    payment_order_id,
    merchant_account_id,
    provider,
    provider_event_id,
    event_type,
    signature_verified,
    payload_hash,
    status,
    processed_at,
    provider_order_id,
    provider_payment_id,
    provider_account_id,
    amount_minor,
    currency,
    provider_event_created_at,
    provider_payment_created_at,
    provider_payment_status,
    provider_payment_captured
)
ON public.payment_events
TO gruman_payment_engine_owner;

-- No payment order UPDATE permission.
-- No workspace or credit ledger permissions.
-- No provider fund permissions.

-- 11. Atomic signed evidence recording.

CREATE FUNCTION gruman_security.record_payment_event(
    p_merchant_id UUID,
    p_account_id TEXT,
    p_event_id TEXT,
    p_event_type TEXT,
    p_payload_hash TEXT,
    p_provider_order_id TEXT,
    p_provider_payment_id TEXT,
    p_amount_minor BIGINT,
    p_currency TEXT,
    p_event_created_at BIGINT,
    p_payment_created_at BIGINT,
    p_payment_status TEXT,
    p_captured BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE

    v_event public.payment_events%ROWTYPE;

    v_order_id UUID;
    v_workspace_id UUID;
    v_order_amount BIGINT;
    v_order_currency TEXT;
    v_order_payment_id TEXT;
    v_order_status TEXT;

    v_existing_count BIGINT;

    v_status TEXT := 'received';

    v_replayed BOOLEAN := FALSE;

BEGIN

    -- Reject malformed normalized evidence.

    IF p_merchant_id IS NULL

       OR p_account_id IS NULL
       OR p_account_id !~ '^acc_[A-Za-z0-9]{1,128}$'

       OR p_event_id IS NULL
       OR p_event_id !~ '^[A-Za-z0-9_-]{1,128}$'

       OR p_payload_hash IS NULL
       OR p_payload_hash !~ '^[a-f0-9]{64}$'

       OR p_provider_order_id IS NULL
       OR p_provider_order_id !~ '^order_[A-Za-z0-9]{1,128}$'

       OR p_provider_payment_id IS NULL
       OR p_provider_payment_id !~ '^pay_[A-Za-z0-9]{1,128}$'

       OR p_amount_minor IS NULL
       OR p_amount_minor NOT BETWEEN 1 AND 9007199254740991

       OR p_currency IS DISTINCT FROM 'INR'

       OR p_event_created_at IS NULL
       OR p_event_created_at
         NOT BETWEEN 1 AND 9007199254740991

       OR p_payment_created_at IS NULL
       OR p_payment_created_at
         NOT BETWEEN 1 AND 9007199254740991

       OR p_payment_created_at > p_event_created_at

       OR p_event_type IS NULL
       OR p_payment_status IS NULL
       OR p_captured IS NULL

    THEN

        RAISE EXCEPTION 'Invalid payment event evidence'
            USING ERRCODE = '22023';

    END IF;

    IF NOT (

        (
            p_event_type = 'payment.authorized'
            AND p_payment_status = 'authorized'
            AND p_captured = FALSE
        )

        OR

        (
            p_event_type = 'payment.captured'
            AND p_payment_status = 'captured'
            AND p_captured = TRUE
        )

        OR

        (
            p_event_type = 'payment.failed'
            AND p_payment_status = 'failed'
            AND p_captured = FALSE
        )

    ) THEN

        RAISE EXCEPTION 'Invalid payment event state'
            USING ERRCODE = '22023';

    END IF;

    -- Serialize event ingestion per merchant.
    -- Transaction-scoped lock releases automatically.

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'gruman-payment-event:' || p_merchant_id::TEXT,
            0
        )
    );

-- Trusted merchant binding.
-- Hold a shared row lock until transaction completion.

PERFORM m.id

FROM public.payment_merchant_accounts AS m

WHERE m.id = p_merchant_id
  AND m.provider = 'razorpay'
  AND m.environment = 'test'
  AND m.status = 'disabled'
  AND m.provider_account_id = p_account_id

FOR SHARE OF m;

IF NOT FOUND THEN

    RAISE EXCEPTION 'Payment merchant unavailable'
        USING ERRCODE = '42501';

END IF;

    -- Check both independent replay identifiers.

    SELECT count(*)
    INTO v_existing_count

    FROM public.payment_events AS e

    WHERE e.merchant_account_id = p_merchant_id

      AND (
          e.provider_event_id = p_event_id
          OR e.payload_hash = p_payload_hash
      );

    IF v_existing_count > 1 THEN

        RAISE EXCEPTION 'Payment event identity conflict'
            USING ERRCODE = '22023';

    END IF;

    IF v_existing_count = 1 THEN

        SELECT e.*
        INTO STRICT v_event

        FROM public.payment_events AS e

        WHERE e.merchant_account_id = p_merchant_id

          AND (
              e.provider_event_id = p_event_id
              OR e.payload_hash = p_payload_hash
          );

        IF v_event.provider_event_id
       IS DISTINCT FROM p_event_id

           OR v_event.payload_hash
               IS DISTINCT FROM p_payload_hash

           OR v_event.provider_account_id
               IS DISTINCT FROM p_account_id

           OR v_event.provider_order_id
               IS DISTINCT FROM p_provider_order_id

           OR v_event.provider_payment_id
               IS DISTINCT FROM p_provider_payment_id

           OR v_event.event_type
               IS DISTINCT FROM p_event_type

           OR v_event.amount_minor
               IS DISTINCT FROM p_amount_minor

           OR v_event.currency
               IS DISTINCT FROM p_currency

           OR v_event.provider_event_created_at
               IS DISTINCT FROM p_event_created_at

           OR v_event.provider_payment_created_at
               IS DISTINCT FROM p_payment_created_at

           OR v_event.provider_payment_status
               IS DISTINCT FROM p_payment_status

           OR v_event.provider_payment_captured
               IS DISTINCT FROM p_captured

        THEN

            RAISE EXCEPTION 'Payment event evidence conflict'
                USING ERRCODE = '22023';

        END IF;

        v_replayed := TRUE;

    ELSE

        -- Find an already-bound internal order.
        -- Never bind an order using webhook input alone.

        SELECT
            o.id,
            o.workspace_id,
            o.amount_minor,
            o.currency,
            o.provider_payment_id,
            o.status

        INTO
            v_order_id,
            v_workspace_id,
            v_order_amount,
            v_order_currency,
            v_order_payment_id,
            v_order_status

        FROM public.payment_orders AS o

        WHERE o.merchant_account_id = p_merchant_id
          AND o.provider = 'razorpay'
          AND o.provider_order_id = p_provider_order_id;

        IF FOUND THEN

            IF v_order_amount
                   IS DISTINCT FROM p_amount_minor

               OR v_order_currency
                   IS DISTINCT FROM p_currency

               OR (
                   v_order_payment_id IS NOT NULL
                   AND v_order_payment_id
                       IS DISTINCT FROM p_provider_payment_id
               )

               OR v_order_status IS NULL

               OR v_order_status
                   NOT IN ('pending', 'paid')

               OR (
                   v_order_status = 'paid'
                   AND v_order_payment_id IS NULL
               )

            THEN

                v_status := 'rejected';

            END IF;

        ELSE

            -- Unknown order remains unlinked.
            -- Requires later reconciliation.

            v_order_id := NULL;
            v_workspace_id := NULL;

        END IF;

        INSERT INTO public.payment_events (
            workspace_id,
            payment_order_id,
            merchant_account_id,
            provider,
            provider_event_id,
            event_type,
            signature_verified,
            payload_hash,
            status,
            processed_at,
            provider_order_id,
            provider_payment_id,
            provider_account_id,
            amount_minor,
            currency,
            provider_event_created_at,
            provider_payment_created_at,
            provider_payment_status,
            provider_payment_captured
        )
        VALUES (
            v_workspace_id,
            v_order_id,
            p_merchant_id,
            'razorpay',
            p_event_id,
            p_event_type,
            TRUE,
            p_payload_hash,
            v_status,
            CASE
                WHEN v_status = 'rejected'
                THEN clock_timestamp()
                ELSE NULL
            END,
            p_provider_order_id,
            p_provider_payment_id,
            p_account_id,
            p_amount_minor,
            p_currency,
            p_event_created_at,
            p_payment_created_at,
            p_payment_status,
            p_captured
        )
        RETURNING *
        INTO v_event;

    END IF;

    RETURN jsonb_build_object(

        'eventId', v_event.id,

        'status', v_event.status,

        'replayed', v_replayed,

        'orderMatched',
            v_event.payment_order_id IS NOT NULL,

        'signatureVerified', TRUE,

        'paymentVerified', FALSE,

        'settlementVerified', FALSE,

        'creditAllocationAuthorized', FALSE,

        'providerSpendingAuthorized', FALSE

    );

END;
$$;

ALTER FUNCTION gruman_security.record_payment_event(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
    BIGINT, TEXT, BIGINT, BIGINT, TEXT, BOOLEAN
)
OWNER TO gruman_payment_engine_owner;

REVOKE ALL ON FUNCTION
gruman_security.record_payment_event(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
    BIGINT, TEXT, BIGINT, BIGINT, TEXT, BOOLEAN
)
FROM PUBLIC,
    gruman_app_user,
    gruman_auth_user,
    gruman_worker_user,
    gruman_webhook_ingestor;

COMMIT;