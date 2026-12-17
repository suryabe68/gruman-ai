\set ON_ERROR_STOP on

-- Never execute against the main database.

DO $$
BEGIN
    IF current_database() <> 'gruman_settlement_behavior_test' THEN
        RAISE EXCEPTION 'Isolated test database required';
    END IF;
END;
$$;

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL TIME ZONE 'UTC';

-- ============================================================
-- 1. ISOLATED TEST ACTIVATION
-- ============================================================

ALTER TABLE public.payment_orders
    DROP CONSTRAINT checkout_order_activation_blocked;

ALTER TABLE public.payment_orders
    DROP CONSTRAINT payment_settlement_activation_blocked;

ALTER TABLE public.payment_events
    DROP CONSTRAINT payment_event_activation_blocked;

ALTER TABLE public.payment_settlement_evidence
    DROP CONSTRAINT settlement_evidence_activation_blocked;

ALTER TABLE public.credit_ledger_entries
    DROP CONSTRAINT credit_topup_activation_blocked;

-- Refund activation remains blocked.

-- ============================================================
-- 2. SYNTHETIC FIXTURES
-- ============================================================

INSERT INTO public.users (
    id,
    email,
    full_name,
    email_verified_at
)
VALUES (
    '91000000-0000-4000-8000-000000000001',
    'settlement-behavior@example.invalid',
    'Synthetic Settlement User',
    now()
);

INSERT INTO public.workspaces (
    id,
    owner_id,
    name,
    slug,
    credit_balance,
    reserved_credits
)
VALUES (
    '91000000-0000-4000-8000-000000000002',
    '91000000-0000-4000-8000-000000000001',
    'Synthetic Settlement Workspace',
    'synthetic-settlement-behavior',
    100,
    0
);

INSERT INTO public.workspace_members (
    workspace_id,
    user_id,
    role
)
VALUES (
    '91000000-0000-4000-8000-000000000002',
    '91000000-0000-4000-8000-000000000001',
    'owner'
);

INSERT INTO public.payment_merchant_accounts (
    id,
    provider,
    account_code,
    provider_account_id,
    environment,
    business_type,
    status
)
VALUES (
    '91000000-0000-4000-8000-000000000003',
    'razorpay',
    'synthetic-settlement-behavior',
    'acc_SyntheticBehavior',
    'test',
    'individual',
    'disabled'
);

INSERT INTO public.credit_packs (
    id,
    code,
    name,
    credits,
    price_minor,
    currency,
    is_active
)
VALUES (
    '91000000-0000-4000-8000-000000000004',
    'synthetic-settlement-behavior',
    'Synthetic Settlement Pack',
    300,
    99900,
    'INR',
    FALSE
);

INSERT INTO public.credit_pack_versions (
    id,
    credit_pack_id,
    version,
    credits,
    price_minor,
    currency,
    estimated_deductions_minor
)
VALUES (
    '91000000-0000-4000-8000-000000000005',
    '91000000-0000-4000-8000-000000000004',
    1,
    300,
    99900,
    'INR',
    2358
);

INSERT INTO public.payment_orders (
    id,
    workspace_id,
    user_id,
    credit_pack_id,
    credit_pack_version_id,
    merchant_account_id,
    provider,
    provider_order_id,
    provider_payment_id,
    amount_minor,
    credits_to_grant,
    currency,
    status,
    idempotency_key,
    paid_at
)
VALUES (
    '91000000-0000-4000-8000-000000000006',
    '91000000-0000-4000-8000-000000000002',
    '91000000-0000-4000-8000-000000000001',
    '91000000-0000-4000-8000-000000000004',
    '91000000-0000-4000-8000-000000000005',
    '91000000-0000-4000-8000-000000000003',
    'razorpay',
    'order_SyntheticBehavior',
    'pay_SyntheticBehavior',
    99900,
    300,
    'INR',
    'paid',
    'synthetic-settlement-order-001',
    '2026-01-01 10:00:00+00'
);

INSERT INTO public.payment_events (
    id,
    workspace_id,
    payment_order_id,
    merchant_account_id,
    provider,
    provider_event_id,
    event_type,
    signature_verified,
    payload_hash,
    status,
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
    '91000000-0000-4000-8000-000000000007',
    '91000000-0000-4000-8000-000000000002',
    '91000000-0000-4000-8000-000000000006',
    '91000000-0000-4000-8000-000000000003',
    'razorpay',
    'evt_SyntheticBehavior',
    'payment.captured',
    TRUE,
    repeat('a', 64),
    'received',
    'order_SyntheticBehavior',
    'pay_SyntheticBehavior',
    'acc_SyntheticBehavior',
    99900,
    'INR',
    extract(epoch FROM
        '2026-01-01 10:01:00+00'::timestamptz)::bigint,
    extract(epoch FROM
        '2026-01-01 10:00:00+00'::timestamptz)::bigint,
    'captured',
    TRUE
);

-- ============================================================
-- 3. TEST HELPER
-- ============================================================

CREATE FUNCTION pg_temp.test_allocate(
    p_hash TEXT DEFAULT repeat('b', 64),
    p_gross BIGINT DEFAULT 99900,
    p_fee BIGINT DEFAULT 1998,
    p_tax BIGINT DEFAULT 360,
    p_net BIGINT DEFAULT 97542,
    p_workspace UUID DEFAULT
        '91000000-0000-4000-8000-000000000002',
    p_merchant UUID DEFAULT
        '91000000-0000-4000-8000-000000000003'
)
RETURNS JSONB
LANGUAGE SQL
AS $$
    SELECT gruman_security.allocate_synthetic_settlement(
        p_workspace,
        '91000000-0000-4000-8000-000000000006',
        '91000000-0000-4000-8000-000000000007',
        p_merchant,
        'setl_SyntheticBehavior',
        'synthetic_behavior_001',
        p_gross,
        p_fee,
        p_tax,
        p_net,
        '2026-01-02 10:00:00+00'::timestamptz,
        p_hash
    );
$$;

-- ============================================================
-- 4. BEHAVIORAL TESTS
-- ============================================================

DO $$
DECLARE
    v_result JSONB;
    v_replay JSONB;
    v_balance BIGINT;
    v_count BIGINT;
    v_funds_before JSONB;
    v_funds_after JSONB;

    v_workspace CONSTANT UUID :=
        '91000000-0000-4000-8000-000000000002';

    v_order CONSTANT UUID :=
        '91000000-0000-4000-8000-000000000006';

BEGIN

    SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id)
    INTO v_funds_before
    FROM public.provider_fund_accounts f;

    -- TEST 01: Incorrect settlement amount.

    BEGIN
        PERFORM pg_temp.test_allocate(
            p_gross => 100000,
            p_net => 97642
        );

        RAISE EXCEPTION 'TEST 01 FAILED';
    EXCEPTION
        WHEN SQLSTATE '22023' THEN
            RAISE NOTICE 'BEHAVIOR 01 PASS: Amount mismatch';
    END;

    -- TEST 02: Insufficient net settlement.

    BEGIN
        PERFORM pg_temp.test_allocate(
            p_fee => 80000,
            p_tax => 0,
            p_net => 19900
        );

        RAISE EXCEPTION 'TEST 02 FAILED';
    EXCEPTION
        WHEN SQLSTATE '55000' THEN
            RAISE NOTICE 'BEHAVIOR 02 PASS: Insufficient net';
    END;

    -- TEST 03: Cross-workspace rejection.

    BEGIN
        PERFORM pg_temp.test_allocate(
            p_workspace =>
                '91000000-0000-4000-8000-000000000099'
        );

        RAISE EXCEPTION 'TEST 03 FAILED';
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            RAISE NOTICE 'BEHAVIOR 03 PASS: Workspace mismatch';
    END;

    -- TEST 04: Merchant mismatch.

    BEGIN
        PERFORM pg_temp.test_allocate(
            p_merchant =>
                '91000000-0000-4000-8000-000000000099'
        );

        RAISE EXCEPTION 'TEST 04 FAILED';
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            RAISE NOTICE 'BEHAVIOR 04 PASS: Merchant mismatch';
    END;

    -- TEST 05: Credit balance overflow.

    BEGIN

        UPDATE public.workspaces
        SET credit_balance = 9223372036854775807
        WHERE id = v_workspace;

        PERFORM pg_temp.test_allocate();

        RAISE EXCEPTION 'TEST 05 FAILED';

    EXCEPTION
        WHEN SQLSTATE '22003' THEN
            RAISE NOTICE 'BEHAVIOR 05 PASS: Overflow blocked';
    END;

    -- TEST 06: Refund activation blocked.

    BEGIN

        INSERT INTO public.payment_refunds (
            workspace_id,
            payment_order_id,
            amount_minor,
            idempotency_key
        )
        VALUES (
            v_workspace,
            v_order,
            1000,
            'synthetic-refund-block-test'
        );

        RAISE EXCEPTION 'TEST 06 FAILED';

    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'BEHAVIOR 06 PASS: Refund gate';
    END;

    -- TEST 07: Forced rollback after successful allocation.

    BEGIN

        v_result := pg_temp.test_allocate();

        IF v_result->>'creditsAllocated'
            IS DISTINCT FROM '300'
        THEN
            RAISE EXCEPTION 'TEST 07 Allocation failed';
        END IF;

        RAISE EXCEPTION 'Synthetic rollback'
            USING ERRCODE = 'P7001';

    EXCEPTION
        WHEN SQLSTATE 'P7001' THEN
            NULL;
    END;

    SELECT credit_balance
    INTO v_balance
    FROM public.workspaces
    WHERE id = v_workspace;

    IF v_balance IS DISTINCT FROM 100
       OR EXISTS (
           SELECT 1
           FROM public.payment_settlement_evidence
           WHERE payment_order_id = v_order
       )
       OR EXISTS (
           SELECT 1
           FROM public.credit_ledger_entries
           WHERE payment_order_id = v_order
             AND entry_type = 'topup'
       )
       OR EXISTS (
           SELECT 1
           FROM public.payment_orders
           WHERE id = v_order
             AND settled_at IS NOT NULL
       )
    THEN
        RAISE EXCEPTION 'TEST 07 FAILED: Partial mutation';
    END IF;

    RAISE NOTICE 'BEHAVIOR 07 PASS: Atomic rollback';

    -- TEST 08: Valid synthetic allocation.

    v_result := pg_temp.test_allocate();

    IF v_result->>'creditsAllocated'
           IS DISTINCT FROM '300'
       OR v_result->>'originalBalanceAfter'
           IS DISTINCT FROM '400'
       OR v_result->>'replayed'
           IS DISTINCT FROM 'false'
       OR v_result->>'realSettlementVerified'
           IS DISTINCT FROM 'false'
       OR v_result->>'providerSpendingAuthorized'
           IS DISTINCT FROM 'false'
    THEN
        RAISE EXCEPTION 'TEST 08 FAILED: %', v_result;
    END IF;

    RAISE NOTICE 'BEHAVIOR 08 PASS: Valid allocation';

    -- TEST 09: Identical replay.

    v_replay := pg_temp.test_allocate();

    IF v_replay->>'replayed'
           IS DISTINCT FROM 'true'
       OR v_replay->>'settlementId'
           IS DISTINCT FROM v_result->>'settlementId'
       OR v_replay->>'ledgerId'
           IS DISTINCT FROM v_result->>'ledgerId'
    THEN
        RAISE EXCEPTION 'TEST 09 FAILED';
    END IF;

    RAISE NOTICE 'BEHAVIOR 09 PASS: Identical replay';

    -- TEST 10: Conflicting replay.

    BEGIN

        PERFORM pg_temp.test_allocate(
            p_hash => repeat('c', 64)
        );

        RAISE EXCEPTION 'TEST 10 FAILED';

    EXCEPTION
        WHEN SQLSTATE '22023' THEN
            RAISE NOTICE 'BEHAVIOR 10 PASS: Conflicting replay';
    END;

    -- TEST 11: Exactly one settlement record.

    SELECT count(*)
    INTO v_count
    FROM public.payment_settlement_evidence
    WHERE payment_order_id = v_order;

    IF v_count <> 1 THEN
        RAISE EXCEPTION 'TEST 11 FAILED';
    END IF;

    RAISE NOTICE 'BEHAVIOR 11 PASS: Single settlement';

    -- TEST 12: Exactly one credit ledger top-up.

    SELECT count(*)
    INTO v_count
    FROM public.credit_ledger_entries
    WHERE payment_order_id = v_order
      AND entry_type = 'topup'
      AND credit_delta = 300
      AND balance_after = 400
      AND reserved_delta = 0;

    IF v_count <> 1 THEN
        RAISE EXCEPTION 'TEST 12 FAILED';
    END IF;

    RAISE NOTICE 'BEHAVIOR 12 PASS: Single ledger top-up';

    -- TEST 13: Exact workspace balance.

    SELECT credit_balance
    INTO v_balance
    FROM public.workspaces
    WHERE id = v_workspace;

    IF v_balance IS DISTINCT FROM 400 THEN
        RAISE EXCEPTION 'TEST 13 FAILED';
    END IF;

    RAISE NOTICE 'BEHAVIOR 13 PASS: Exact credit balance';

    -- TEST 14: Provider funds unchanged.

    SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id)
    INTO v_funds_after
    FROM public.provider_fund_accounts f;

    IF v_funds_before IS DISTINCT FROM v_funds_after THEN
        RAISE EXCEPTION 'TEST 14 FAILED';
    END IF;

    RAISE NOTICE 'BEHAVIOR 14 PASS: Provider funds unchanged';

    -- TEST 15: Payment order reconciliation.

    IF NOT EXISTS (
        SELECT 1
        FROM public.payment_orders
        WHERE id = v_order
          AND status = 'paid'
          AND provider_payment_id = 'pay_SyntheticBehavior'
          AND settled_at =
              '2026-01-02 10:00:00+00'::timestamptz
    )
    THEN
        RAISE EXCEPTION 'TEST 15 FAILED';
    END IF;

    RAISE NOTICE 'BEHAVIOR 15 PASS: Order reconciliation';

END;
$$;

-- The fixtures and all gate changes are rolled back.

ROLLBACK;

\echo SETTLEMENT BEHAVIORAL TESTS: 15/15 PASS