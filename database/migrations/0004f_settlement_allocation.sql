-- GRUMAN AI
-- Stage 9 / Phase 3 / Step 3.7
-- Settlement evidence and allocation foundation
-- Runtime and financial activation remain blocked.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, pg_temp;

LOCK TABLE
    public.payment_orders,
    public.payment_events,
    public.payment_settlement_evidence,
    public.credit_ledger_entries
IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.payment_orders
    )
    OR EXISTS (
        SELECT 1
        FROM public.payment_events
    )
    OR EXISTS (
        SELECT 1
        FROM public.payment_settlement_evidence
    )
    OR EXISTS (
        SELECT 1
        FROM public.credit_ledger_entries
        WHERE entry_type = 'topup'
    )
    THEN
        RAISE EXCEPTION
            'Existing financial records require migration review'
            USING ERRCODE = '55000';
    END IF;
END;
$$;

-- 1. Durable settlement evidence provenance.

ALTER TABLE public.payment_settlement_evidence
    ADD COLUMN payment_event_id UUID NOT NULL,

    ADD COLUMN evidence_source TEXT NOT NULL,

    ADD COLUMN provider_account_id TEXT NOT NULL,

    ADD COLUMN provider_order_id TEXT NOT NULL;

ALTER TABLE public.payment_settlement_evidence
    ADD CONSTRAINT settlement_source_valid
        CHECK (
            evidence_source = 'synthetic-test'
        ),

    ADD CONSTRAINT settlement_provider_identity_valid
        CHECK (
            provider_account_id ~ '^acc_[A-Za-z0-9]{1,100}$'
            AND provider_order_id ~ '^order_[A-Za-z0-9]{1,100}$'
            AND provider_payment_id ~ '^pay_[A-Za-z0-9]{1,100}$'
            AND provider_settlement_id ~ '^setl_[A-Za-z0-9]{1,100}$'
        ),

    ADD CONSTRAINT settlement_positive_net_required
        CHECK (
            net_amount_minor > 0
            AND gross_amount_minor <= 9007199254740991
        ),

    ADD CONSTRAINT settlement_inr_required
        CHECK (
            currency = 'INR'
        ),

    ADD CONSTRAINT settlement_capture_event_fk
        FOREIGN KEY (
            workspace_id,
            payment_order_id,
            payment_event_id
        )
        REFERENCES public.payment_events (
            workspace_id,
            payment_order_id,
            id
        )
        ON DELETE RESTRICT,

    ADD CONSTRAINT settlement_capture_event_unique
        UNIQUE (payment_event_id),

    ADD CONSTRAINT settlement_ledger_reference_unique
        UNIQUE (
            workspace_id,
            payment_order_id,
            payment_event_id,
            id
        );

-- 2. Durable settlement linkage for credit top-ups.

ALTER TABLE public.credit_ledger_entries
    ADD COLUMN payment_settlement_id UUID;

ALTER TABLE public.credit_ledger_entries
    ADD CONSTRAINT credit_settlement_reference_fk
        FOREIGN KEY (
            workspace_id,
            payment_order_id,
            payment_event_id,
            payment_settlement_id
        )
        REFERENCES public.payment_settlement_evidence (
            workspace_id,
            payment_order_id,
            payment_event_id,
            id
        )
        ON DELETE RESTRICT,

    ADD CONSTRAINT credit_topup_settlement_required
        CHECK (
            (
                entry_type = 'topup'
                AND payment_settlement_id IS NOT NULL
                AND payment_order_id IS NOT NULL
                AND payment_event_id IS NOT NULL
            )
            OR
            (
                entry_type <> 'topup'
                AND payment_settlement_id IS NULL
            )
        );

CREATE UNIQUE INDEX credit_one_topup_per_settlement_idx
    ON public.credit_ledger_entries (
        payment_settlement_id
    )
    WHERE entry_type = 'topup';

-- 3. Explicit settlement insertion activation gate.

ALTER TABLE public.payment_settlement_evidence
    ADD CONSTRAINT settlement_evidence_activation_blocked
    CHECK (FALSE);

-- 4. Preserve fail-closed row-level security.

ALTER TABLE public.payment_settlement_evidence
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.payment_settlement_evidence
    FORCE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.payment_settlement_evidence
FROM
    PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor,
    gruman_auth_user;

-- 5. Restricted future settlement engine owner.
-- No financial mutation privileges granted yet.

CREATE ROLE gruman_settlement_engine_owner
    NOLOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    NOREPLICATION
    NOBYPASSRLS;

GRANT USAGE
ON SCHEMA public, gruman_security
TO gruman_settlement_engine_owner;

-- 6. Verify existing financial activation gates.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid =
            'public.payment_orders'::regclass
        AND conname =
            'checkout_order_activation_blocked'
        AND convalidated
    )
    THEN
        RAISE EXCEPTION
            'Checkout activation gate missing';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid =
            'public.payment_orders'::regclass
        AND conname =
            'payment_settlement_activation_blocked'
        AND convalidated
    )
    THEN
        RAISE EXCEPTION
            'Settlement activation gate missing';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid =
            'public.payment_events'::regclass
        AND conname =
            'payment_event_activation_blocked'
        AND convalidated
    )
    THEN
        RAISE EXCEPTION
            'Payment event activation gate missing';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid =
            'public.credit_ledger_entries'::regclass
        AND conname =
            'credit_topup_activation_blocked'
        AND convalidated
    )
    THEN
        RAISE EXCEPTION
            'Credit allocation activation gate missing';
    END IF;
END;
$$;

-- ============================================================
-- STEP 3.7: SYNTHETIC ATOMIC SETTLEMENT ALLOCATION
-- ============================================================

-- Synthetic evidence must never be treated as real
-- bank reconciliation or provider funding authorization.

ALTER TABLE public.payment_settlement_evidence
    ADD CONSTRAINT settlement_synthetic_reference_valid
    CHECK (
        reconciliation_reference
            ~ '^synthetic_[A-Za-z0-9_-]{1,100}$'
    );

-- The engine role remains NOLOGIN.
-- It receives narrowly scoped privileges.
-- Forced RLS is preserved.

GRANT SELECT ON
    public.payment_orders,
    public.payment_events,
    public.payment_merchant_accounts,
    public.payment_refunds,
    public.payment_settlement_evidence,
    public.credit_ledger_entries,
    public.credit_pack_versions,
    public.workspaces
TO gruman_settlement_engine_owner;

GRANT UPDATE (settled_at)
ON public.payment_orders
TO gruman_settlement_engine_owner;

GRANT UPDATE (
    credit_balance,
    updated_at
)
ON public.workspaces
TO gruman_settlement_engine_owner;

GRANT UPDATE (id)
ON public.payment_merchant_accounts
TO gruman_settlement_engine_owner;

GRANT INSERT (
    workspace_id,
    payment_order_id,
    merchant_account_id,
    provider_payment_id,
    provider_settlement_id,
    reconciliation_reference,
    gross_amount_minor,
    fee_amount_minor,
    tax_amount_minor,
    net_amount_minor,
    currency,
    evidence_hash,
    settled_at,
    verified_at,
    created_at,
    payment_event_id,
    evidence_source,
    provider_account_id,
    provider_order_id
)
ON public.payment_settlement_evidence
TO gruman_settlement_engine_owner;

GRANT INSERT (
    workspace_id,
    user_id,
    payment_order_id,
    payment_event_id,
    payment_settlement_id,
    entry_type,
    credit_delta,
    reserved_delta,
    balance_after,
    reserved_after,
    idempotency_key,
    metadata
)
ON public.credit_ledger_entries
TO gruman_settlement_engine_owner;

-- No permissions are granted on provider fund accounts.
-- No permissions are granted to runtime application roles.

-- ============================================================
-- SYNTHETIC ALLOCATION FUNCTION
-- ============================================================

CREATE FUNCTION gruman_security.allocate_synthetic_settlement(
    p_workspace_id UUID,
    p_payment_order_id UUID,
    p_payment_event_id UUID,
    p_merchant_account_id UUID,
    p_provider_settlement_id TEXT,
    p_reconciliation_reference TEXT,
    p_gross_amount_minor BIGINT,
    p_fee_amount_minor BIGINT,
    p_tax_amount_minor BIGINT,
    p_net_amount_minor BIGINT,
    p_settled_at TIMESTAMPTZ,
    p_evidence_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
    v_order public.payment_orders%ROWTYPE;
    v_event public.payment_events%ROWTYPE;
    v_merchant public.payment_merchant_accounts%ROWTYPE;
    v_workspace public.workspaces%ROWTYPE;
    v_pack public.credit_pack_versions%ROWTYPE;
    v_existing public.payment_settlement_evidence%ROWTYPE;
    v_ledger public.credit_ledger_entries%ROWTYPE;

    v_settlement_id UUID;
    v_ledger_id UUID;

    v_balance_after BIGINT;
    v_required_net NUMERIC;
    v_verified_at TIMESTAMPTZ;

    v_max_bigint CONSTANT NUMERIC :=
        9223372036854775807;
BEGIN
    -- Synthetic allocation requires fresh statement snapshots.

    IF pg_catalog.current_setting(
        'transaction_isolation'
    ) <> 'read committed'
    THEN
        RAISE EXCEPTION
            'Unsupported settlement transaction isolation'
            USING ERRCODE = '25000';
    END IF;

    -- --------------------------------------------------------
    -- 1. Strict input validation
    -- --------------------------------------------------------

    IF p_workspace_id IS NULL
       OR p_payment_order_id IS NULL
       OR p_payment_event_id IS NULL
       OR p_merchant_account_id IS NULL
       OR p_provider_settlement_id IS NULL
       OR p_reconciliation_reference IS NULL
       OR p_gross_amount_minor IS NULL
       OR p_fee_amount_minor IS NULL
       OR p_tax_amount_minor IS NULL
       OR p_net_amount_minor IS NULL
       OR p_settled_at IS NULL
       OR p_evidence_hash IS NULL
    THEN
        RAISE EXCEPTION 'Invalid settlement input'
            USING ERRCODE = '22023';
    END IF;

    IF p_provider_settlement_id
           !~ '^setl_[A-Za-z0-9]{1,100}$'
       OR p_reconciliation_reference
           !~ '^synthetic_[A-Za-z0-9_-]{1,100}$'
       OR p_evidence_hash
           !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid settlement identity'
            USING ERRCODE = '22023';
    END IF;

    IF p_gross_amount_minor <= 0
       OR p_gross_amount_minor > 9007199254740991
       OR p_fee_amount_minor < 0
       OR p_tax_amount_minor < 0
       OR p_net_amount_minor <= 0
       OR p_fee_amount_minor::NUMERIC
          + p_tax_amount_minor::NUMERIC
          + p_net_amount_minor::NUMERIC
          <> p_gross_amount_minor::NUMERIC
    THEN
        RAISE EXCEPTION 'Invalid settlement accounting'
            USING ERRCODE = '22023';
    END IF;

    IF NOT pg_catalog.isfinite(p_settled_at)
       OR p_settled_at > pg_catalog.clock_timestamp()
    THEN
        RAISE EXCEPTION 'Invalid settlement timestamp'
            USING ERRCODE = '22023';
    END IF;

    -- --------------------------------------------------------
    -- 2. Workspace lock
    -- --------------------------------------------------------

    SELECT w.*
    INTO v_workspace
    FROM public.workspaces AS w
    WHERE w.id = p_workspace_id
      AND w.deleted_at IS NULL
    FOR UPDATE OF w;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Workspace unavailable'
            USING ERRCODE = '42501';
    END IF;

    -- --------------------------------------------------------
    -- 3. Merchant lock
    -- --------------------------------------------------------

    SELECT m.*
    INTO v_merchant
    FROM public.payment_merchant_accounts AS m
    WHERE m.id = p_merchant_account_id
      AND m.provider = 'razorpay'
      AND m.environment = 'test'
      AND m.status = 'disabled'
      AND m.provider_account_id IS NOT NULL
    FOR SHARE OF m;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Merchant unavailable'
            USING ERRCODE = '42501';
    END IF;

    -- --------------------------------------------------------
    -- 4. Payment order lock
    -- --------------------------------------------------------

    SELECT o.*
    INTO v_order
    FROM public.payment_orders AS o
    WHERE o.id = p_payment_order_id
      AND o.workspace_id = p_workspace_id
      AND o.merchant_account_id = p_merchant_account_id
      AND o.provider = 'razorpay'
      AND o.currency = 'INR'
    FOR UPDATE OF o;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment order unavailable'
            USING ERRCODE = '42501';
    END IF;

    -- --------------------------------------------------------
    -- 5. Captured payment evidence
    -- --------------------------------------------------------

    SELECT e.*
    INTO v_event
    FROM public.payment_events AS e
    WHERE e.id = p_payment_event_id
      AND e.workspace_id = p_workspace_id
      AND e.payment_order_id = p_payment_order_id
      AND e.merchant_account_id = p_merchant_account_id
      AND e.provider = 'razorpay'
      AND e.event_type = 'payment.captured'
      AND e.signature_verified = TRUE
      AND e.provider_payment_status = 'captured'
      AND e.provider_payment_captured = TRUE
      AND e.status IN ('received', 'processed')
      FOR SHARE OF e;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Captured payment evidence unavailable'
            USING ERRCODE = '42501';
    END IF;

    IF v_event.provider_account_id
           IS DISTINCT FROM v_merchant.provider_account_id
       OR v_event.provider_order_id
           IS DISTINCT FROM v_order.provider_order_id
       OR v_event.amount_minor
           IS DISTINCT FROM v_order.amount_minor
       OR v_event.currency
           IS DISTINCT FROM v_order.currency
       OR p_gross_amount_minor
           IS DISTINCT FROM v_order.amount_minor
       OR v_event.provider_payment_id IS NULL
       OR (
           v_order.provider_payment_id IS NOT NULL
           AND v_order.provider_payment_id
               IS DISTINCT FROM v_event.provider_payment_id
       )
    THEN
        RAISE EXCEPTION 'Payment identity mismatch'
            USING ERRCODE = '22023';
    END IF;

    -- Conservative synthetic capture-event time boundary.
    -- Event creation time is not the actual capture timestamp.
    IF EXTRACT(EPOCH FROM p_settled_at)
           < v_event.provider_event_created_at::NUMERIC
    THEN
        RAISE EXCEPTION 'Settlement precedes capture event'
            USING ERRCODE = '22023';
    END IF;

    -- --------------------------------------------------------
    -- 6. Durable replay detection
    -- --------------------------------------------------------

    SELECT s.*
    INTO v_existing
    FROM public.payment_settlement_evidence AS s
    WHERE s.payment_order_id = p_payment_order_id;

    IF FOUND THEN

        IF v_existing.workspace_id
               IS DISTINCT FROM p_workspace_id
           OR v_existing.merchant_account_id
               IS DISTINCT FROM p_merchant_account_id
           OR v_existing.payment_event_id
               IS DISTINCT FROM p_payment_event_id
           OR v_existing.provider_settlement_id
               IS DISTINCT FROM p_provider_settlement_id
           OR v_existing.reconciliation_reference
               IS DISTINCT FROM p_reconciliation_reference
           OR v_existing.gross_amount_minor
               IS DISTINCT FROM p_gross_amount_minor
           OR v_existing.fee_amount_minor
               IS DISTINCT FROM p_fee_amount_minor
           OR v_existing.tax_amount_minor
               IS DISTINCT FROM p_tax_amount_minor
           OR v_existing.net_amount_minor
               IS DISTINCT FROM p_net_amount_minor
           OR v_existing.settled_at
               IS DISTINCT FROM p_settled_at
           OR v_existing.evidence_hash
               IS DISTINCT FROM p_evidence_hash
           OR v_existing.evidence_source
               IS DISTINCT FROM 'synthetic-test'
        THEN
            RAISE EXCEPTION 'Conflicting settlement replay'
                USING ERRCODE = '22023';
        END IF;

        SELECT l.*
        INTO v_ledger
        FROM public.credit_ledger_entries AS l
        WHERE l.workspace_id = p_workspace_id
          AND l.payment_order_id = p_payment_order_id
          AND l.payment_settlement_id = v_existing.id
          AND l.payment_event_id = p_payment_event_id
          AND l.entry_type = 'topup';

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Allocation requires reconciliation'
                USING ERRCODE = '55000';
        END IF;

        IF v_ledger.credit_delta
               IS DISTINCT FROM v_order.credits_to_grant
           OR v_order.settled_at
               IS DISTINCT FROM v_existing.settled_at
           OR v_order.provider_payment_id
               IS DISTINCT FROM v_existing.provider_payment_id
        THEN
            RAISE EXCEPTION 'Allocation integrity mismatch'
                USING ERRCODE = '55000';
        END IF;

        RETURN pg_catalog.jsonb_build_object(
            'source', 'synthetic-test',
            'settlementId', v_existing.id,
            'ledgerId', v_ledger.id,
            'paymentOrderId', p_payment_order_id,
            'creditsAllocated',
                v_ledger.credit_delta::TEXT,
            'originalBalanceAfter',
                v_ledger.balance_after::TEXT,
            'replayed', TRUE,
            'realSettlementVerified', FALSE,
            'creditAllocationAuthorized', FALSE,
            'providerFundingAuthorized', FALSE,
            'providerSpendingAuthorized', FALSE
        );

    END IF;

    -- --------------------------------------------------------
    -- 7. Order eligibility
    -- --------------------------------------------------------

    IF v_order.status IS DISTINCT FROM 'paid'
       OR v_order.paid_at IS NULL
       OR v_order.provider_payment_id IS NULL
       OR v_order.settled_at IS NOT NULL
    THEN
        RAISE EXCEPTION 'Order requires reconciliation'
            USING ERRCODE = '55000';
    END IF;

    IF v_order.paid_at IS NOT NULL
       AND v_order.paid_at > p_settled_at
    THEN
        RAISE EXCEPTION 'Settlement precedes paid timestamp'
            USING ERRCODE = '22023';
    END IF;

    -- Conservatively hold if any refund record exists.

    IF EXISTS (
        SELECT 1
        FROM public.payment_refunds AS r
        WHERE r.workspace_id = p_workspace_id
          AND r.payment_order_id = p_payment_order_id
    ) THEN
        RAISE EXCEPTION 'Refund reconciliation required'
            USING ERRCODE = '55000';
    END IF;

    -- --------------------------------------------------------
    -- 8. Immutable pricing snapshot
    -- --------------------------------------------------------

    SELECT p.*
    INTO v_pack
    FROM public.credit_pack_versions AS p
    WHERE p.id = v_order.credit_pack_version_id
      AND p.credit_pack_id = v_order.credit_pack_id
      AND p.credits = v_order.credits_to_grant
      AND p.price_minor = v_order.amount_minor
      AND p.currency = v_order.currency;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid purchase pricing snapshot'
            USING ERRCODE = '55000';
    END IF;

    -- SYNTHETIC TEST POLICY ONLY.
    -- Use the immutable purchase pricing snapshot.
    -- No fixed INR-per-credit business assumption.
    -- This does not authorize production provider funding.

    v_required_net :=
        v_pack.price_minor::NUMERIC
        - v_pack.estimated_deductions_minor::NUMERIC;

    IF v_required_net IS NULL
       OR v_required_net <= 0
       OR v_required_net > v_pack.price_minor::NUMERIC
    THEN
        RAISE EXCEPTION 'Invalid synthetic pricing threshold'
            USING ERRCODE = '55000';
    END IF;

    IF p_net_amount_minor::NUMERIC < v_required_net
    THEN
        RAISE EXCEPTION 'Insufficient synthetic funding'
            USING ERRCODE = '55000';
    END IF;

    -- --------------------------------------------------------
    -- 9. Credit balance overflow protection
    -- --------------------------------------------------------

    IF v_workspace.credit_balance < 0
       OR v_workspace.reserved_credits < 0
       OR v_workspace.reserved_credits
           > v_workspace.credit_balance
       OR v_order.credits_to_grant <= 0
       OR v_workspace.credit_balance::NUMERIC
          + v_order.credits_to_grant::NUMERIC
          > v_max_bigint
    THEN
        RAISE EXCEPTION 'Invalid credit balance'
            USING ERRCODE = '22003';
    END IF;

    v_balance_after :=
        v_workspace.credit_balance
        + v_order.credits_to_grant;

    v_verified_at := pg_catalog.clock_timestamp();

    -- --------------------------------------------------------
    -- 10. Insert immutable settlement evidence
    -- --------------------------------------------------------

    INSERT INTO public.payment_settlement_evidence (
        workspace_id,
        payment_order_id,
        merchant_account_id,
        provider_payment_id,
        provider_settlement_id,
        reconciliation_reference,
        gross_amount_minor,
        fee_amount_minor,
        tax_amount_minor,
        net_amount_minor,
        currency,
        evidence_hash,
        settled_at,
        verified_at,
        created_at,
        payment_event_id,
        evidence_source,
        provider_account_id,
        provider_order_id
    )
    VALUES (
        p_workspace_id,
        p_payment_order_id,
        p_merchant_account_id,
        v_event.provider_payment_id,
        p_provider_settlement_id,
        p_reconciliation_reference,
        p_gross_amount_minor,
        p_fee_amount_minor,
        p_tax_amount_minor,
        p_net_amount_minor,
        'INR',
        p_evidence_hash,
        p_settled_at,
        v_verified_at,
        v_verified_at,
        p_payment_event_id,
        'synthetic-test',
        v_event.provider_account_id,
        v_event.provider_order_id
    )
    RETURNING id INTO v_settlement_id;

    -- --------------------------------------------------------
    -- 11. Update payment order
    -- --------------------------------------------------------

    UPDATE public.payment_orders
    SET
        settled_at = p_settled_at
    WHERE id = p_payment_order_id
      AND workspace_id = p_workspace_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment update failed'
            USING ERRCODE = '55000';
    END IF;

    -- --------------------------------------------------------
    -- 12. Update workspace balance
    -- --------------------------------------------------------

    UPDATE public.workspaces
    SET
        credit_balance = v_balance_after,
        updated_at = pg_catalog.clock_timestamp()
    WHERE id = p_workspace_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Credit balance update failed'
            USING ERRCODE = '55000';
    END IF;

    -- --------------------------------------------------------
    -- 13. Insert immutable credit ledger entry
    -- --------------------------------------------------------

    INSERT INTO public.credit_ledger_entries (
        workspace_id,
        user_id,
        payment_order_id,
        payment_event_id,
        payment_settlement_id,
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
        v_order.user_id,
        p_payment_order_id,
        p_payment_event_id,
        v_settlement_id,
        'topup',
        v_order.credits_to_grant,
        0,
        v_balance_after,
        v_workspace.reserved_credits,
        'settlement-topup:' || p_payment_order_id::TEXT,
        pg_catalog.jsonb_build_object(
            'source', 'synthetic-test',
            'evidence_hash', p_evidence_hash,
            'provider_spending_authorized', FALSE
        )
    )
    RETURNING id INTO v_ledger_id;

    -- No provider fund account mutations.
    -- No internal COMMIT.
    -- Caller transaction controls atomic commit or rollback.

    RETURN pg_catalog.jsonb_build_object(
        'source', 'synthetic-test',
        'settlementId', v_settlement_id,
        'ledgerId', v_ledger_id,
        'paymentOrderId', p_payment_order_id,
        'creditsAllocated',
            v_order.credits_to_grant::TEXT,
        'originalBalanceAfter',
            v_balance_after::TEXT,
        'replayed', FALSE,
        'realSettlementVerified', FALSE,
        'creditAllocationAuthorized', FALSE,
        'providerFundingAuthorized', FALSE,
        'providerSpendingAuthorized', FALSE
    );

END;
$function$;

ALTER FUNCTION
    gruman_security.allocate_synthetic_settlement(
        UUID, UUID, UUID, UUID,
        TEXT, TEXT,
        BIGINT, BIGINT, BIGINT, BIGINT,
        TIMESTAMPTZ, TEXT
    )
OWNER TO gruman_settlement_engine_owner;

REVOKE ALL ON FUNCTION
    gruman_security.allocate_synthetic_settlement(
        UUID, UUID, UUID, UUID,
        TEXT, TEXT,
        BIGINT, BIGINT, BIGINT, BIGINT,
        TIMESTAMPTZ, TEXT
    )
FROM
    PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor,
    gruman_auth_user;

-- ============================================================
-- STEP 3.7: RESTRICTED SETTLEMENT ENGINE RLS
-- ============================================================

-- 1. Workspace access.

CREATE POLICY settlement_engine_workspace_select
ON public.workspaces
FOR SELECT
TO gruman_settlement_engine_owner
USING (deleted_at IS NULL);

CREATE POLICY settlement_engine_workspace_update
ON public.workspaces
FOR UPDATE
TO gruman_settlement_engine_owner
USING (deleted_at IS NULL)
WITH CHECK (deleted_at IS NULL);

-- 2. Test merchant access.

CREATE POLICY settlement_engine_merchant_select
ON public.payment_merchant_accounts
FOR SELECT
TO gruman_settlement_engine_owner
USING (
    provider = 'razorpay'
    AND environment = 'test'
    AND status = 'disabled'
);

-- UPDATE policy is required for row locking.
-- Column-level permission remains restricted to id.

CREATE POLICY settlement_engine_merchant_lock
ON public.payment_merchant_accounts
FOR UPDATE
TO gruman_settlement_engine_owner
USING (
    provider = 'razorpay'
    AND environment = 'test'
    AND status = 'disabled'
)
WITH CHECK (
    provider = 'razorpay'
    AND environment = 'test'
    AND status = 'disabled'
);

-- 3. Payment order access.

CREATE POLICY settlement_engine_order_select
ON public.payment_orders
FOR SELECT
TO gruman_settlement_engine_owner
USING (
    provider = 'razorpay'
    AND currency = 'INR'
);

CREATE POLICY settlement_engine_order_update
ON public.payment_orders
FOR UPDATE
TO gruman_settlement_engine_owner
USING (
    provider = 'razorpay'
    AND currency = 'INR'
    AND status IN ('pending', 'paid')
)
WITH CHECK (
    provider = 'razorpay'
    AND currency = 'INR'
    AND status = 'paid'
    AND provider_payment_id IS NOT NULL
    AND paid_at IS NOT NULL
    AND settled_at IS NOT NULL
);

-- 4. Captured payment evidence access.

CREATE POLICY settlement_engine_event_select
ON public.payment_events
FOR SELECT
TO gruman_settlement_engine_owner
USING (
    provider = 'razorpay'
    AND event_type = 'payment.captured'
    AND signature_verified = TRUE
    AND provider_payment_status = 'captured'
    AND provider_payment_captured = TRUE
    AND status IN ('received', 'processed')
);

-- 5. Refund detection.
-- Read-only access, including pending and failed refunds.

CREATE POLICY settlement_engine_refund_select
ON public.payment_refunds
FOR SELECT
TO gruman_settlement_engine_owner
USING (TRUE);

-- 6. Immutable pricing snapshot access.

CREATE POLICY settlement_engine_pack_select
ON public.credit_pack_versions
FOR SELECT
TO gruman_settlement_engine_owner
USING (currency = 'INR');

-- 7. Synthetic settlement evidence.

CREATE POLICY settlement_engine_evidence_select
ON public.payment_settlement_evidence
FOR SELECT
TO gruman_settlement_engine_owner
USING (
    evidence_source = 'synthetic-test'
);

CREATE POLICY settlement_engine_evidence_insert
ON public.payment_settlement_evidence
FOR INSERT
TO gruman_settlement_engine_owner
WITH CHECK (
    evidence_source = 'synthetic-test'
    AND currency = 'INR'
    AND net_amount_minor > 0
    AND reconciliation_reference
        ~ '^synthetic_[A-Za-z0-9_-]{1,100}$'
);

-- 8. Synthetic credit ledger access.

CREATE POLICY settlement_engine_ledger_select
ON public.credit_ledger_entries
FOR SELECT
TO gruman_settlement_engine_owner
USING (
    entry_type = 'topup'
    AND payment_settlement_id IS NOT NULL
    AND metadata ->> 'source' = 'synthetic-test'
);

CREATE POLICY settlement_engine_ledger_insert
ON public.credit_ledger_entries
FOR INSERT
TO gruman_settlement_engine_owner
WITH CHECK (
    entry_type = 'topup'
    AND credit_delta > 0
    AND reserved_delta = 0
    AND reservation_id IS NULL
    AND payment_order_id IS NOT NULL
    AND payment_event_id IS NOT NULL
    AND payment_settlement_id IS NOT NULL
    AND metadata ->> 'source' = 'synthetic-test'
    AND metadata -> 'provider_spending_authorized'
        = 'false'::JSONB
);

-- ============================================================
-- STEP 3.7: ADDITIONAL SETTLEMENT SECURITY HARDENING
-- ============================================================

-- 1. Captured event row locking.

GRANT UPDATE (id)
ON public.payment_events
TO gruman_settlement_engine_owner;

CREATE POLICY settlement_engine_event_lock
ON public.payment_events
FOR UPDATE
TO gruman_settlement_engine_owner
USING (
    provider = 'razorpay'
    AND event_type = 'payment.captured'
    AND signature_verified = TRUE
    AND provider_payment_status = 'captured'
    AND provider_payment_captured = TRUE
    AND status IN ('received', 'processed')
)
WITH CHECK (FALSE);

-- 2. Refund processing remains disabled until Step 3.8.
-- Existing records must be reviewed before adding this gate.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.payment_refunds
    ) THEN
        RAISE EXCEPTION
            'Existing refunds require reconciliation review'
            USING ERRCODE = '55000';
    END IF;
END;
$$;

ALTER TABLE public.payment_refunds
    ADD CONSTRAINT payment_refund_activation_blocked
    CHECK (FALSE);

-- 3. Prevent synthetic refund gate bypass through
-- runtime table permissions.

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
ON public.payment_refunds
FROM
    PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor,
    gruman_auth_user;

-- 4. Evidence must carry a valid SHA-256 fingerprint.

ALTER TABLE public.payment_settlement_evidence
    ADD CONSTRAINT settlement_evidence_hash_format_valid
    CHECK (
        char_length(evidence_hash) = 64
        AND evidence_hash !~ '[^a-f0-9]'
    );

-- 5. Explicitly deny public and runtime function execution.

REVOKE EXECUTE
ON FUNCTION gruman_security.allocate_synthetic_settlement(
    UUID, UUID, UUID, UUID,
    TEXT, TEXT,
    BIGINT, BIGINT, BIGINT, BIGINT,
    TIMESTAMPTZ, TEXT
)
FROM
    PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor,
    gruman_auth_user;

-- 6. Verify engine role restrictions.

DO $$
DECLARE
    v_role TEXT;
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles
        WHERE rolname = 'gruman_settlement_engine_owner'
          AND NOT rolcanlogin
          AND NOT rolsuper
          AND NOT rolbypassrls
          AND NOT rolcreaterole
          AND NOT rolcreatedb
          AND NOT rolreplication
          AND NOT rolinherit
    )
    THEN
        RAISE EXCEPTION
            'Unsafe settlement engine role';
    END IF;

    FOREACH v_role IN ARRAY ARRAY[
        'gruman_app_user',
        'gruman_worker_user',
        'gruman_webhook_ingestor',
        'gruman_auth_user'
    ]
    LOOP

        IF pg_catalog.pg_has_role(
            v_role,
            'gruman_settlement_engine_owner',
            'MEMBER'
        )
        THEN
            RAISE EXCEPTION
                'Unsafe settlement role membership: %',
                v_role;
        END IF;

        IF pg_catalog.has_function_privilege(
            v_role,
            'gruman_security.allocate_synthetic_settlement(uuid,uuid,uuid,uuid,text,text,bigint,bigint,bigint,bigint,timestamptz,text)',
            'EXECUTE'
        )
        THEN
            RAISE EXCEPTION
                'Unsafe settlement execution permission: %',
                v_role;
        END IF;

    END LOOP;

    RAISE NOTICE
        'Settlement engine role restrictions: PASS';

END;
$$;

COMMIT;