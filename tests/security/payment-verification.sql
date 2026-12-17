\set ON_ERROR_STOP on

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Financial baseline.

CREATE TEMP TABLE financial_before AS
SELECT
    (SELECT jsonb_agg(to_jsonb(w) ORDER BY w.id)
     FROM public.workspaces w) AS workspaces,

    (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id)
     FROM public.credit_ledger_entries l) AS ledger,

    (SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id)
     FROM public.provider_fund_accounts f) AS funds;

-- Synthetic merchant, isolated transaction only.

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
    '90000000-0000-4000-8000-000000000001',
    'razorpay',
    'synthetic-d4-merchant',
    'acc_SyntheticD4',
    'test',
    'individual',
    'disabled'
);

-- Verify the activation gate before removing it
-- temporarily inside this isolated transaction.

DO $$
DECLARE
    v_constraint TEXT;
BEGIN

    BEGIN

        PERFORM gruman_security.record_payment_event(
            '90000000-0000-4000-8000-000000000001',
            'acc_SyntheticD4',
            'evt_d4_blocked',
            'payment.captured',
            repeat('a', 64),
            'order_SyntheticD4',
            'pay_SyntheticD4',
            99900,
            'INR',
            1800000001,
            1800000000,
            'captured',
            TRUE
        );

        RAISE EXCEPTION 'Activation gate bypassed';

    EXCEPTION WHEN check_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <>
            'payment_event_activation_blocked'
        THEN
            RAISE;
        END IF;

    END;

    RAISE NOTICE 'PASS 01: Event activation gate enforced';

END;
$$;

ALTER TABLE public.payment_events
DROP CONSTRAINT payment_event_activation_blocked;

-- Synthetic event helper.

CREATE FUNCTION pg_temp.test_event(
    p_event_id TEXT,
    p_hash TEXT,
    p_amount BIGINT DEFAULT 99900,
    p_account TEXT DEFAULT 'acc_SyntheticD4'
)
RETURNS JSONB
LANGUAGE sql
AS $$
    SELECT gruman_security.record_payment_event(
        '90000000-0000-4000-8000-000000000001',
        p_account,
        p_event_id,
        'payment.captured',
        p_hash,
        'order_SyntheticD4',
        'pay_SyntheticD4',
        p_amount,
        'INR',
        1800000001,
        1800000000,
        'captured',
        TRUE
    );
$$;

DO $$
DECLARE
    v_first JSONB;
    v_replay JSONB;
    v_alias JSONB;
BEGIN

    -- 02: Unknown order must remain unlinked.

    v_first := pg_temp.test_event(
        'evt_d4_original',
        repeat('b', 64)
    );

    IF v_first->>'status' IS DISTINCT FROM 'received'
       OR v_first->>'replayed' IS DISTINCT FROM 'false'
       OR v_first->>'orderMatched' IS DISTINCT FROM 'false'
       OR v_first->>'paymentVerified' IS DISTINCT FROM 'false'
       OR v_first->>'settlementVerified' IS DISTINCT FROM 'false'
       OR v_first->>'creditAllocationAuthorized'
            IS DISTINCT FROM 'false'
       OR v_first->>'providerSpendingAuthorized'
            IS DISTINCT FROM 'false'
    THEN
        RAISE EXCEPTION 'Invalid initial event result';
    END IF;

    RAISE NOTICE 'PASS 02: Unknown order safely recorded';

    -- 03: Exact replay.

    v_replay := pg_temp.test_event(
        'evt_d4_original',
        repeat('b', 64)
    );

    IF v_replay->>'eventId'
            IS DISTINCT FROM v_first->>'eventId'
       OR v_replay->>'replayed'
            IS DISTINCT FROM 'true'
    THEN
        RAISE EXCEPTION 'Exact replay failed';
    END IF;

    RAISE NOTICE 'PASS 03: Exact replay idempotent';

-- 04: Changed event ID with identical payload
-- must fail closed.

BEGIN

    PERFORM pg_temp.test_event(
        'evt_d4_alias',
        repeat('b', 64)
    );

    RAISE EXCEPTION
        'Conflicting event alias accepted';

EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;

END;

RAISE NOTICE
    'PASS 04: Conflicting event alias rejected';

    -- 05: Same event ID, different hash.

    BEGIN

        PERFORM pg_temp.test_event(
            'evt_d4_original',
            repeat('c', 64)
        );

        RAISE EXCEPTION 'Conflicting event accepted';

    EXCEPTION WHEN SQLSTATE '22023' THEN
        NULL;
    END;

    RAISE NOTICE 'PASS 05: Conflicting event ID rejected';

    -- 06: Same hash, conflicting normalized evidence.

    BEGIN

        PERFORM pg_temp.test_event(
            'evt_d4_original',
            repeat('b', 64),
            100
        );

        RAISE EXCEPTION 'Conflicting evidence accepted';

    EXCEPTION WHEN SQLSTATE '22023' THEN
        NULL;
    END;

    RAISE NOTICE 'PASS 06: Conflicting evidence rejected';

    -- 07: Wrong merchant.

    BEGIN

        PERFORM pg_temp.test_event(
            'evt_d4_wrong_merchant',
            repeat('d', 64),
            99900,
            'acc_WrongMerchant'
        );

        RAISE EXCEPTION 'Wrong merchant accepted';

    EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
    END;

    RAISE NOTICE 'PASS 07: Wrong merchant rejected';

    -- 08: Invalid amount.

    BEGIN

        PERFORM pg_temp.test_event(
            'evt_d4_invalid_amount',
            repeat('e', 64),
            0
        );

        RAISE EXCEPTION 'Invalid amount accepted';

    EXCEPTION WHEN SQLSTATE '22023' THEN
        NULL;
    END;

    RAISE NOTICE 'PASS 08: Invalid amount rejected';

    -- 09: Evidence mutation.

    BEGIN

        UPDATE public.payment_events
        SET amount_minor = 100
        WHERE id = (v_first->>'eventId')::UUID;

        RAISE EXCEPTION 'Evidence mutation accepted';

    EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
    END;

    RAISE NOTICE 'PASS 09: Evidence immutable';

    -- 10: Deletion protection.

    BEGIN

        DELETE FROM public.payment_events
        WHERE id = (v_first->>'eventId')::UUID;

        RAISE EXCEPTION 'Event deletion accepted';

    EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
    END;

    RAISE NOTICE 'PASS 10: Event deletion blocked';

    -- 11: Merchant identity mutation.

    BEGIN

        UPDATE public.payment_merchant_accounts
        SET provider_account_id = 'acc_ChangedMerchant'
        WHERE id =
            '90000000-0000-4000-8000-000000000001';

        RAISE EXCEPTION 'Merchant mutation accepted';

    EXCEPTION WHEN SQLSTATE '42501' THEN
        NULL;
    END;

    RAISE NOTICE 'PASS 11: Merchant identity immutable';

    -- 12: Verify exact record count.

    IF (
        SELECT count(*)
        FROM public.payment_events
    ) <> 1 THEN
        RAISE EXCEPTION 'Unexpected event count';
    END IF;

    RAISE NOTICE 'PASS 12: Exactly one event persisted';

    -- 13: No payment order creation.

    IF EXISTS (
        SELECT 1 FROM public.payment_orders
    ) THEN
        RAISE EXCEPTION 'Unexpected payment order';
    END IF;

    RAISE NOTICE 'PASS 13: No payment order created';

END;
$$;

-- Financial state comparison.

DO $$
DECLARE
    v_before RECORD;
    v_after RECORD;
BEGIN

    SELECT *
    INTO STRICT v_before
    FROM financial_before;

    SELECT
        (SELECT jsonb_agg(to_jsonb(w) ORDER BY w.id)
         FROM public.workspaces w) AS workspaces,

        (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id)
         FROM public.credit_ledger_entries l) AS ledger,

        (SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id)
         FROM public.provider_fund_accounts f) AS funds

    INTO v_after;

    IF v_before.workspaces
        IS DISTINCT FROM v_after.workspaces
    THEN
        RAISE EXCEPTION 'Workspace state changed';
    END IF;

    RAISE NOTICE 'PASS 14: Workspace state unchanged';

    IF v_before.ledger
        IS DISTINCT FROM v_after.ledger
    THEN
        RAISE EXCEPTION 'Credit ledger changed';
    END IF;

    RAISE NOTICE 'PASS 15: Credit ledger unchanged';

    IF v_before.funds
        IS DISTINCT FROM v_after.funds
    THEN
        RAISE EXCEPTION 'Provider funds changed';
    END IF;

    RAISE NOTICE 'PASS 16: Provider funds unchanged';

END;
$$;

ROLLBACK;

-- Confirm rollback restored the activation gate.

DO $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid =
            'public.payment_events'::regclass
          AND conname =
            'payment_event_activation_blocked'
          AND convalidated
    ) THEN
        RAISE EXCEPTION 'Activation gate not restored';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.payment_events
    ) THEN
        RAISE EXCEPTION 'Synthetic events remain';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.payment_merchant_accounts
        WHERE account_code = 'synthetic-d4-merchant'
    ) THEN
        RAISE EXCEPTION 'Synthetic merchant remains';
    END IF;

    RAISE NOTICE 'PASS 17: Rollback and gate restoration';

END;
$$;