
-- GRUMAN AI
-- Phase 3 / Batch 1
-- Financial Behavioral Security Tests
--
-- Synthetic fixtures only.
-- All changes rolled back.
-- No external API calls.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- =====================================================
-- Synthetic financial fixtures
-- =====================================================

DO $$
DECLARE
    v_user UUID := gen_random_uuid();
    v_workspace UUID := gen_random_uuid();
    v_workspace_two UUID := gen_random_uuid();
    v_pack UUID := gen_random_uuid();
    v_merchant UUID := gen_random_uuid();
    v_merchant_two UUID := gen_random_uuid();
    v_order UUID := gen_random_uuid();
    v_event UUID := gen_random_uuid();
    v_evidence UUID := gen_random_uuid();
    v_fund UUID := gen_random_uuid();

    v_suffix TEXT := replace(gen_random_uuid()::text, '-', '');
    v_constraint TEXT;

BEGIN

    INSERT INTO public.users (
    id,
    email,
    full_name,
    status,
    email_verified_at
)
VALUES (
    v_user,
    'finance-test-' || v_suffix || '@example.invalid',
    'Synthetic Finance Test',
    'active',
    now()
);

    INSERT INTO public.workspaces (
        id,
        owner_id,
        name,
        slug
    )
    VALUES
    (
        v_workspace,
        v_user,
        'Financial Test Workspace',
        'finance-test-' || v_suffix
    ),
    (
        v_workspace_two,
        v_user,
        'Second Financial Test Workspace',
        'finance-test-two-' || v_suffix
    );

    INSERT INTO public.workspace_members (
        workspace_id,
        user_id,
        role
    )
    VALUES
        (v_workspace, v_user, 'owner'),
        (v_workspace_two, v_user, 'owner');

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
        v_pack,
        'finance-test-' || v_suffix,
        'Synthetic Credit Pack',
        100,
        100000,
        'INR',
        false
    );

    INSERT INTO public.payment_merchant_accounts (
        id,
        provider,
        account_code,
        environment,
        business_type,
        status
    )
    VALUES
    (
        v_merchant,
        'razorpay',
        'finance-test-a-' || v_suffix,
        'test',
        'individual',
        'disabled'
    ),
    (
        v_merchant_two,
        'razorpay',
        'finance-test-b-' || v_suffix,
        'test',
        'individual',
        'disabled'
    );

    INSERT INTO public.payment_orders (
        id,
        workspace_id,
        user_id,
        credit_pack_id,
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
        v_order,
        v_workspace,
        v_user,
        v_pack,
        v_merchant,
        'razorpay',
        'order_test_' || v_suffix,
        'pay_test_' || v_suffix,
        100000,
        100,
        'INR',
        'paid',
        'order-test-' || v_suffix,
        now()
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
        processed_at
    )
    VALUES (
        v_event,
        v_workspace,
        v_order,
        v_merchant,
        'razorpay',
        'event_test_' || v_suffix,
        'payment.captured',
        true,
        repeat('a', 64),
        'processed',
        now()
    );

    RAISE NOTICE 'TEST 01: Synthetic financial fixtures created - PASS';

    -- =================================================
    -- TEST 02: Cross-merchant event rejected
    -- =================================================

    BEGIN

        INSERT INTO public.payment_events (
            workspace_id,
            payment_order_id,
            merchant_account_id,
            provider,
            provider_event_id,
            event_type,
            signature_verified,
            payload_hash
        )
        VALUES (
            v_workspace,
            v_order,
            v_merchant_two,
            'razorpay',
            'cross_merchant_' || v_suffix,
            'payment.captured',
            false,
            repeat('b', 64)
        );

        RAISE EXCEPTION 'TEST 02 FAILED';

    EXCEPTION WHEN foreign_key_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <>
            'payment_event_order_merchant_fk' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 02: Cross-merchant event rejected - PASS';

    END;

    -- =================================================
    -- TEST 03: Duplicate webhook identifier rejected
    -- =================================================

    BEGIN

        INSERT INTO public.payment_events (
            workspace_id,
            payment_order_id,
            merchant_account_id,
            provider,
            provider_event_id,
            event_type,
            signature_verified,
            payload_hash
        )
        VALUES (
            v_workspace,
            v_order,
            v_merchant,
            'razorpay',
            'event_test_' || v_suffix,
            'payment.captured',
            false,
            repeat('c', 64)
        );

        RAISE EXCEPTION 'TEST 03 FAILED';

    EXCEPTION WHEN unique_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <>
            'payment_merchant_event_unique' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 03: Duplicate webhook rejected - PASS';

    END;

    -- =================================================
    -- TEST 04: Duplicate payment identifier rejected
    -- =================================================

    BEGIN

        INSERT INTO public.payment_orders (
            workspace_id,
            user_id,
            credit_pack_id,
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
            v_workspace,
            v_user,
            v_pack,
            v_merchant,
            'razorpay',
            'order_duplicate_' || v_suffix,
            'pay_test_' || v_suffix,
            100000,
            100,
            'INR',
            'paid',
            'duplicate-payment-' || v_suffix,
            now()
        );

        RAISE EXCEPTION 'TEST 04 FAILED';

    EXCEPTION WHEN unique_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <>
            'payment_merchant_payment_unique' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 04: Duplicate payment rejected - PASS';

    END;

    -- =================================================
    -- TEST 05: Cross-workspace settlement rejected
    -- =================================================

    BEGIN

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
            verified_at
        )
        VALUES (
            v_workspace_two,
            v_order,
            v_merchant,
            'pay_test_' || v_suffix,
            'setl_test_' || v_suffix,
            'recon_cross_' || v_suffix,
            100000,
            2000,
            360,
            97640,
            'INR',
            repeat('d', 64),
            now(),
            now()
        );

        RAISE EXCEPTION 'TEST 05 FAILED';

    EXCEPTION WHEN foreign_key_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <>
            'settlement_order_merchant_fk' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 05: Cross-workspace settlement rejected - PASS';

    END;

    -- =================================================
    -- TEST 06: Invalid settlement arithmetic rejected
    -- =================================================

    BEGIN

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
            verified_at
        )
        VALUES (
            v_workspace,
            v_order,
            v_merchant,
            'pay_test_' || v_suffix,
            'setl_test_' || v_suffix,
            'recon_invalid_' || v_suffix,
            100000,
            2000,
            360,
            99999,
            'INR',
            repeat('e', 64),
            now(),
            now()
        );

        RAISE EXCEPTION 'TEST 06 FAILED';

    EXCEPTION WHEN check_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <> 'settlement_net_valid' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 06: Invalid settlement arithmetic rejected - PASS';

    END;

    -- =================================================
    -- TEST 07: Credit top-up remains blocked
    -- =================================================

    BEGIN

        INSERT INTO public.credit_ledger_entries (
            workspace_id,
            user_id,
            payment_order_id,
            payment_event_id,
            entry_type,
            credit_delta,
            reserved_delta,
            balance_after,
            reserved_after,
            idempotency_key
        )
        VALUES (
            v_workspace,
            v_user,
            v_order,
            v_event,
            'topup',
            100,
            0,
            100,
            0,
            'topup-test-' || v_suffix
        );

        RAISE EXCEPTION 'TEST 07 FAILED';

    EXCEPTION WHEN check_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <>
            'credit_topup_activation_blocked' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 07: Credit top-up rejected - PASS';

    END;

    -- =================================================
    -- TEST 08: Settlement activation remains blocked
    -- =================================================

    BEGIN

        UPDATE public.payment_orders
        SET settled_at = now()
        WHERE id = v_order;

        RAISE EXCEPTION 'TEST 08 FAILED';

    EXCEPTION WHEN check_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <>
            'payment_settlement_activation_blocked' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 08: Settlement activation rejected - PASS';

    END;

    -- =================================================
    -- TEST 09: Valid synthetic evidence accepted
    -- =================================================

    INSERT INTO public.payment_settlement_evidence (
        id,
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
        verified_at
    )
    VALUES (
        v_evidence,
        v_workspace,
        v_order,
        v_merchant,
        'pay_test_' || v_suffix,
        'setl_test_' || v_suffix,
        'recon_valid_' || v_suffix,
        100000,
        2000,
        360,
        97640,
        'INR',
        repeat('f', 64),
        now(),
        now()
    );

    RAISE NOTICE 'TEST 09: Synthetic settlement evidence accepted - PASS';

    -- =================================================
    -- TEST 10: Settlement UPDATE rejected
    -- =================================================

    BEGIN

        UPDATE public.payment_settlement_evidence
        SET evidence_hash = repeat('0', 64)
        WHERE id = v_evidence;

        RAISE EXCEPTION
            USING ERRCODE = 'ZX001',
                  MESSAGE = 'TEST 10 FAILED';

    EXCEPTION WHEN OTHERS THEN

        IF SQLSTATE = 'ZX001' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 10: Settlement UPDATE rejected - PASS';

    END;

    -- =================================================
    -- TEST 11: Settlement DELETE rejected
    -- =================================================

    BEGIN

        DELETE FROM public.payment_settlement_evidence
        WHERE id = v_evidence;

        RAISE EXCEPTION
            USING ERRCODE = 'ZX001',
                  MESSAGE = 'TEST 11 FAILED';

    EXCEPTION WHEN OTHERS THEN

        IF SQLSTATE = 'ZX001' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 11: Settlement DELETE rejected - PASS';

    END;

    -- =================================================
    -- TEST 12: Provider spending activation rejected
    -- =================================================

    INSERT INTO public.provider_fund_accounts (
        id,
        provider_code,
        currency,
        available_funds_minor,
        reserved_funds_minor,
        spending_enabled
    )
    VALUES (
        v_fund,
        'finance-test-' || v_suffix,
        'INR',
        100000,
        0,
        false
    );

    BEGIN

        UPDATE public.provider_fund_accounts
        SET spending_enabled = true
        WHERE id = v_fund;

        RAISE EXCEPTION 'TEST 12 FAILED';

    EXCEPTION WHEN check_violation THEN

        GET STACKED DIAGNOSTICS
            v_constraint = CONSTRAINT_NAME;

        IF v_constraint <> 'provider_spending_blocked' THEN
            RAISE;
        END IF;

        RAISE NOTICE 'TEST 12: Provider spending activation rejected - PASS';

    END;

    -- =================================================
    -- TEST 13: Workspace balance remains unchanged
    -- =================================================

    IF NOT EXISTS (
        SELECT 1
        FROM public.workspaces
        WHERE id = v_workspace
        AND credit_balance = 0
        AND reserved_credits = 0
    ) THEN
        RAISE EXCEPTION 'TEST 13 FAILED';
    END IF;

    RAISE NOTICE 'TEST 13: Workspace credit balance unchanged - PASS';

END;
$$;

-- =====================================================
-- TEST 14: Unauthorized runtime write rejected
-- =====================================================

SET LOCAL ROLE gruman_app_user;

DO $$
BEGIN

    BEGIN

        INSERT INTO public.payment_merchant_accounts (
            provider,
            account_code,
            environment,
            business_type,
            status
        )
        VALUES (
            'razorpay',
            'unauthorized-finance-test',
            'test',
            'individual',
            'disabled'
        );

        RAISE EXCEPTION 'TEST 14 FAILED';

    EXCEPTION WHEN insufficient_privilege THEN

        RAISE NOTICE 'TEST 14: Unauthorized runtime write rejected - PASS';

    END;

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 'FINANCIAL BEHAVIORAL SECURITY: 14/14 PASS'
\echo 'ALL SYNTHETIC FIXTURES ROLLED BACK'
