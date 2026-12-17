\set ON_ERROR_STOP on

BEGIN READ ONLY;

SET LOCAL search_path = pg_catalog, pg_temp;

DO $$
DECLARE
    v_gate TEXT;
    v_role TEXT;
    v_count BIGINT;
BEGIN

    -- TEST 01: Settlement evidence provenance columns.

    SELECT count(*)
    INTO v_count
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'payment_settlement_evidence'
      AND column_name IN (
          'payment_event_id',
          'evidence_source',
          'provider_account_id',
          'provider_order_id'
      )
      AND is_nullable = 'NO';

    IF v_count <> 4 THEN
        RAISE EXCEPTION
            'TEST 01 FAILED: Settlement provenance columns';
    END IF;

    RAISE NOTICE 'TEST 01 PASS';

    -- TEST 02: Ledger settlement linkage.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid =
            'public.credit_ledger_entries'::regclass
          AND conname =
            'credit_settlement_reference_fk'
          AND contype = 'f'
          AND convalidated
    ) THEN
        RAISE EXCEPTION 'TEST 02 FAILED';
    END IF;

    RAISE NOTICE 'TEST 02 PASS';

    -- TEST 03: Settlement RLS.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_class
        WHERE oid =
            'public.payment_settlement_evidence'::regclass
          AND relrowsecurity
          AND relforcerowsecurity
    ) THEN
        RAISE EXCEPTION 'TEST 03 FAILED';
    END IF;

    RAISE NOTICE 'TEST 03 PASS';

    -- TEST 04: Restricted settlement engine role.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_roles
        WHERE rolname =
            'gruman_settlement_engine_owner'
          AND NOT rolcanlogin
          AND NOT rolsuper
          AND NOT rolbypassrls
          AND NOT rolcreaterole
          AND NOT rolcreatedb
          AND NOT rolreplication
          AND NOT rolinherit
    ) THEN
        RAISE EXCEPTION 'TEST 04 FAILED';
    END IF;

    RAISE NOTICE 'TEST 04 PASS';

    -- TEST 05: Existing and new activation gates.

    FOREACH v_gate IN ARRAY ARRAY[
        'checkout_order_activation_blocked',
        'payment_event_activation_blocked',
        'payment_settlement_activation_blocked',
        'credit_topup_activation_blocked',
        'settlement_evidence_activation_blocked'
    ]
    LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conname = v_gate
              AND convalidated
              AND connamespace =
                  'public'::regnamespace
        ) THEN
            RAISE EXCEPTION
                'TEST 05 FAILED: %', v_gate;
        END IF;
    END LOOP;

    RAISE NOTICE 'TEST 05 PASS';

    -- TEST 06: Runtime roles cannot mutate settlement evidence.

    FOREACH v_role IN ARRAY ARRAY[
        'gruman_app_user',
        'gruman_worker_user',
        'gruman_webhook_ingestor',
        'gruman_auth_user'
    ]
    LOOP
        IF has_table_privilege(
            v_role,
            'public.payment_settlement_evidence',
            'INSERT,UPDATE,DELETE,TRUNCATE'
        )
        OR has_any_column_privilege(
            v_role,
            'public.payment_settlement_evidence',
            'INSERT,UPDATE'
        )
        THEN
            RAISE EXCEPTION
                'TEST 06 FAILED: %', v_role;
        END IF;
    END LOOP;

    -- Restricted engine cannot modify or delete evidence.

    IF has_table_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_settlement_evidence',
        'UPDATE,DELETE,TRUNCATE'
    )
    OR has_any_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_settlement_evidence',
        'UPDATE'
    )
    THEN
        RAISE EXCEPTION
            'TEST 06 FAILED: Evidence mutation permission';
    END IF;

    -- Restricted engine can insert only approved columns.

    IF has_table_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_settlement_evidence',
        'INSERT'
    )
    OR NOT has_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_settlement_evidence',
        'payment_order_id',
        'INSERT'
    )
    OR NOT has_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_settlement_evidence',
        'evidence_hash',
        'INSERT'
    )
    OR has_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_settlement_evidence',
        'id',
        'INSERT'
    )
    THEN
        RAISE EXCEPTION
            'TEST 06 FAILED: Restricted insert permission';
    END IF;

    RAISE NOTICE 'TEST 06 PASS';

    -- TEST 07: Unique settlement top-up index.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_index
        WHERE indexrelid =
            'public.credit_one_topup_per_settlement_idx'
            ::regclass
          AND indisunique
          AND indisvalid
    ) THEN
        RAISE EXCEPTION 'TEST 07 FAILED';
    END IF;

    RAISE NOTICE 'TEST 07 PASS';

    -- TEST 08: No settlement records.

    IF EXISTS (
        SELECT 1
        FROM public.payment_settlement_evidence
    ) THEN
        RAISE EXCEPTION 'TEST 08 FAILED';
    END IF;

    RAISE NOTICE 'TEST 08 PASS';

    -- TEST 09: No top-up allocations.

    IF EXISTS (
        SELECT 1
        FROM public.credit_ledger_entries
        WHERE entry_type = 'topup'
    ) THEN
        RAISE EXCEPTION 'TEST 09 FAILED';
    END IF;

    RAISE NOTICE 'TEST 09 PASS';

    -- TEST 10: Provider spending remains disabled.

    IF EXISTS (
        SELECT 1
        FROM public.provider_fund_accounts
        WHERE spending_enabled = TRUE
    ) THEN
        RAISE EXCEPTION 'TEST 10 FAILED';
    END IF;

    RAISE NOTICE 'TEST 10 PASS';

    -- TEST 11: No active merchants.

    IF EXISTS (
        SELECT 1
        FROM public.payment_merchant_accounts
        WHERE status = 'active'
    ) THEN
        RAISE EXCEPTION 'TEST 11 FAILED';
    END IF;

    RAISE NOTICE 'TEST 11 PASS';
        -- TEST 12: Runtime function execution denied.

    FOREACH v_role IN ARRAY ARRAY[
        'gruman_app_user',
        'gruman_worker_user',
        'gruman_webhook_ingestor',
        'gruman_auth_user'
    ]
    LOOP

        IF has_function_privilege(
            v_role,
            'gruman_security.allocate_synthetic_settlement(
                uuid,uuid,uuid,uuid,
                text,text,
                bigint,bigint,bigint,bigint,
                timestamptz,text
            )',
            'EXECUTE'
        )
        THEN
            RAISE EXCEPTION
                'TEST 12 FAILED: Runtime execute: %',
                v_role;
        END IF;

        IF pg_has_role(
            v_role,
            'gruman_settlement_engine_owner',
            'MEMBER'
        )
        THEN
            RAISE EXCEPTION
                'TEST 12 FAILED: Engine membership: %',
                v_role;
        END IF;

    END LOOP;

    RAISE NOTICE 'TEST 12 PASS';

    -- TEST 13: Provider funding permissions denied.

    IF has_table_privilege(
        'gruman_settlement_engine_owner',
        'public.provider_fund_accounts',
        'INSERT,UPDATE,DELETE,TRUNCATE'
    )
    OR has_any_column_privilege(
        'gruman_settlement_engine_owner',
        'public.provider_fund_accounts',
        'INSERT,UPDATE'
    )
    THEN
        RAISE EXCEPTION
            'TEST 13 FAILED: Provider funding permissions';
    END IF;

    RAISE NOTICE 'TEST 13 PASS';

    -- TEST 14: Settlement ledger immutability.

    IF has_table_privilege(
        'gruman_settlement_engine_owner',
        'public.credit_ledger_entries',
        'UPDATE,DELETE,TRUNCATE'
    )
    OR has_any_column_privilege(
        'gruman_settlement_engine_owner',
        'public.credit_ledger_entries',
        'UPDATE'
    )
    THEN
        RAISE EXCEPTION
            'TEST 14 FAILED: Ledger mutation permissions';
    END IF;

    RAISE NOTICE 'TEST 14 PASS';

    -- TEST 15: Refund mutation permissions denied.

    IF has_table_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_refunds',
        'INSERT,UPDATE,DELETE,TRUNCATE'
    )
    OR has_any_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_refunds',
        'INSERT,UPDATE'
    )
    THEN
        RAISE EXCEPTION
            'TEST 15 FAILED: Refund mutation permissions';
    END IF;

    RAISE NOTICE 'TEST 15 PASS';

    -- TEST 16: Settlement engine RLS policies.

    SELECT count(*)
    INTO v_count
    FROM pg_policies
    WHERE schemaname = 'public'
      AND policyname LIKE 'settlement_engine_%'
      AND 'gruman_settlement_engine_owner' = ANY(roles);

    IF v_count <> 14 THEN
    RAISE EXCEPTION
        'TEST 16 FAILED: Expected 14 policies, found %',
        v_count;
    END IF;

    RAISE NOTICE 'TEST 16 PASS';
        -- TEST 17: Refund activation remains blocked.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid =
            'public.payment_refunds'::regclass
          AND conname =
            'payment_refund_activation_blocked'
          AND convalidated
          AND pg_get_expr(conbin, conrelid) = 'false'
    )
    THEN
        RAISE EXCEPTION 'TEST 17 FAILED';
    END IF;

    RAISE NOTICE 'TEST 17 PASS';

    -- TEST 18: Captured event locking permissions.

    IF NOT has_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_events',
        'id',
        'UPDATE'
    )
    OR has_table_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_events',
        'UPDATE,INSERT,DELETE,TRUNCATE'
    )
    OR has_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_events',
        'status',
        'UPDATE'
    )
    OR has_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_events',
        'payload_hash',
        'UPDATE'
    )
    THEN
        RAISE EXCEPTION 'TEST 18 FAILED';
    END IF;

    RAISE NOTICE 'TEST 18 PASS';

    -- TEST 19: Settlement timestamp permission.

    IF NOT has_column_privilege(
        'gruman_settlement_engine_owner',
        'public.payment_settlement_evidence',
        'created_at',
        'INSERT'
    )
    THEN
        RAISE EXCEPTION 'TEST 19 FAILED';
    END IF;

    RAISE NOTICE 'TEST 19 PASS';

    -- TEST 20: Evidence fingerprint constraint.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid =
            'public.payment_settlement_evidence'::regclass
          AND conname =
            'settlement_evidence_hash_format_valid'
          AND convalidated
    )
    THEN
        RAISE EXCEPTION 'TEST 20 FAILED';
    END IF;

    RAISE NOTICE 'TEST 20 PASS';

END;
$$;

ROLLBACK;

\echo 'SETTLEMENT FOUNDATION SECURITY CHECKS: PASS'