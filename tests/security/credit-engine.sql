\set ON_ERROR_STOP on

BEGIN;

DO $test$
DECLARE
    v_user_id uuid := gen_random_uuid();
    v_workspace_id uuid := gen_random_uuid();
    v_other_workspace_id uuid := gen_random_uuid();

    v_reference_id uuid := gen_random_uuid();
    v_token text := repeat('a', 64);

    v_result jsonb;
    v_retry jsonb;
    v_resolution jsonb;

    v_reservation_id uuid;

    v_balance bigint;
    v_reserved bigint;
    v_count bigint;

    v_pass integer := 0;

BEGIN

    -- Synthetic test user.

    INSERT INTO public.users (
        id,
        email,
        full_name,
        status,
        email_verified_at
    )
    VALUES (
        v_user_id,
        'credit-test-' || v_user_id::text || '@example.invalid',
        'Credit Engine Test',
        'active',
        clock_timestamp()
    );

    -- Synthetic workspaces.

    INSERT INTO public.workspaces (
        id,
        owner_id,
        name,
        slug,
        credit_balance,
        reserved_credits
    )
    VALUES
    (
        v_workspace_id,
        v_user_id,
        'Credit Test Workspace',
        'credit-test-' || v_workspace_id::text,
        100,
        0
    ),
    (
        v_other_workspace_id,
        v_user_id,
        'Other Test Workspace',
        'credit-test-' || v_other_workspace_id::text,
        50,
        0
    );

    INSERT INTO public.workspace_members (
        workspace_id,
        user_id,
        role
    )
    VALUES
        (v_workspace_id, v_user_id, 'owner'),
        (v_other_workspace_id, v_user_id, 'owner');

    INSERT INTO public.user_sessions (
        user_id,
        session_token_hash,
        active_workspace_id,
        expires_at,
        absolute_expires_at
    )
    VALUES (
        v_user_id,
        encode(
            sha256(convert_to(v_token, 'UTF8')),
            'hex'
        ),
        v_workspace_id,
        clock_timestamp() + interval '1 hour',
        clock_timestamp() + interval '1 day'
    );

    -- TEST 1: Reserve 30 credits.

    v_result :=
        gruman_security.reserve_generation_credits(
            v_token,
            v_workspace_id,
            v_reference_id,
            30,
            'test_reserve_key_0001'
        );

    v_reservation_id :=
        (v_result->>'reservation_id')::uuid;

    IF v_result->>'status' IS DISTINCT FROM 'reserved'
       OR v_result->>'credit_balance' IS DISTINCT FROM '100'
       OR v_result->>'available_credits' IS DISTINCT FROM '70'
    THEN
        RAISE EXCEPTION 'FAIL: Atomic reservation';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 01: Atomic reservation';

    -- TEST 2: Identical request retry.

    v_retry :=
        gruman_security.reserve_generation_credits(
            v_token,
            v_workspace_id,
            v_reference_id,
            30,
            'test_reserve_key_0001'
        );

    IF v_retry IS DISTINCT FROM v_result THEN
        RAISE EXCEPTION 'FAIL: Idempotent reserve';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 02: Idempotent reserve';

    -- TEST 3: Same key with changed amount.

    BEGIN

        PERFORM gruman_security.reserve_generation_credits(
            v_token,
            v_workspace_id,
            v_reference_id,
            31,
            'test_reserve_key_0001'
        );

        RAISE EXCEPTION 'FAIL: Changed payload accepted';

    EXCEPTION
        WHEN SQLSTATE '22023' THEN
            IF SQLERRM <> 'Idempotency conflict' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 03: Idempotency conflict rejected';

    -- TEST 4: Insufficient available credits.

    BEGIN

        PERFORM gruman_security.reserve_generation_credits(
            v_token,
            v_workspace_id,
            gen_random_uuid(),
            71,
            'test_overspend_0001'
        );

        RAISE EXCEPTION 'FAIL: Overspending accepted';

    EXCEPTION
        WHEN SQLSTATE 'P0001' THEN
            IF SQLERRM <> 'Insufficient credits' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 04: Overspending rejected';

    -- TEST 5: Duplicate generation reference.

    BEGIN

        PERFORM gruman_security.reserve_generation_credits(
            v_token,
            v_workspace_id,
            v_reference_id,
            30,
            'test_duplicate_0001'
        );

        RAISE EXCEPTION 'FAIL: Duplicate reference accepted';

    EXCEPTION
        WHEN SQLSTATE '23505' THEN
            IF SQLERRM <> 'Generation already reserved' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 05: Duplicate reference rejected';

    -- TEST 6: Invalid session.

    BEGIN

        PERFORM gruman_security.reserve_generation_credits(
            repeat('b', 64),
            v_workspace_id,
            gen_random_uuid(),
            1,
            'test_bad_session_0001'
        );

        RAISE EXCEPTION 'FAIL: Invalid session accepted';

    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            IF SQLERRM <> 'Access denied' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 06: Invalid session rejected';

    -- TEST 7: Cross-workspace resolution.

    BEGIN

        PERFORM gruman_security.resolve_generation_credits(
            v_other_workspace_id,
            v_reservation_id,
            10,
            'test_cross_tenant_0001'
        );

        RAISE EXCEPTION 'FAIL: Cross-workspace resolution';

    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            IF SQLERRM <> 'Reservation unavailable' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 07: Cross-workspace resolution rejected';

    -- TEST 8: Capture above reserved amount.

    BEGIN

        PERFORM gruman_security.resolve_generation_credits(
            v_workspace_id,
            v_reservation_id,
            31,
            'test_overcapture_0001'
        );

        RAISE EXCEPTION 'FAIL: Overcapture accepted';

    EXCEPTION
        WHEN SQLSTATE '22023' THEN
            IF SQLERRM <> 'Capture exceeds reservation' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 08: Overcapture rejected';

    -- TEST 9: Partial capture.
    -- Reserve 30, capture 20, release 10.

    v_resolution :=
        gruman_security.resolve_generation_credits(
            v_workspace_id,
            v_reservation_id,
            20,
            'test_resolution_0001'
        );

    IF v_resolution->>'status'
            IS DISTINCT FROM 'partially_captured'
       OR v_resolution->>'captured_credits'
            IS DISTINCT FROM '20'
       OR v_resolution->>'released_credits'
            IS DISTINCT FROM '10'
       OR v_resolution->>'available_credits'
            IS DISTINCT FROM '80'
    THEN
        RAISE EXCEPTION 'FAIL: Partial capture';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 09: Partial capture';

    -- TEST 10: Resolution retry.

    v_retry :=
        gruman_security.resolve_generation_credits(
            v_workspace_id,
            v_reservation_id,
            20,
            'test_resolution_0001'
        );

    IF v_retry IS DISTINCT FROM v_resolution THEN
        RAISE EXCEPTION 'FAIL: Resolution retry';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 10: Idempotent resolution';

    -- TEST 11: Duplicate terminal resolution.

    BEGIN

        PERFORM gruman_security.resolve_generation_credits(
            v_workspace_id,
            v_reservation_id,
            20,
            'test_resolve_again_0001'
        );

        RAISE EXCEPTION 'FAIL: Repeated resolution';

    EXCEPTION
        WHEN SQLSTATE '55000' THEN
            IF SQLERRM <> 'Reservation already resolved' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 11: Repeated resolution rejected';

    -- TEST 12: Full capture.

    v_result :=
        gruman_security.reserve_generation_credits(
            v_token,
            v_workspace_id,
            gen_random_uuid(),
            15,
            'test_reserve_key_0002'
        );

    v_reservation_id :=
        (v_result->>'reservation_id')::uuid;

    v_resolution :=
        gruman_security.resolve_generation_credits(
            v_workspace_id,
            v_reservation_id,
            15,
            'test_resolution_0002'
        );

    IF v_resolution->>'status' IS DISTINCT FROM 'captured'
       OR v_resolution->>'available_credits'
            IS DISTINCT FROM '65'
    THEN
        RAISE EXCEPTION 'FAIL: Full capture';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 12: Full capture';

    -- TEST 13: Full release.

    v_result :=
        gruman_security.reserve_generation_credits(
            v_token,
            v_workspace_id,
            gen_random_uuid(),
            10,
            'test_reserve_key_0003'
        );

    v_reservation_id :=
        (v_result->>'reservation_id')::uuid;

    v_resolution :=
        gruman_security.resolve_generation_credits(
            v_workspace_id,
            v_reservation_id,
            0,
            'test_resolution_0003'
        );

    IF v_resolution->>'status' IS DISTINCT FROM 'released'
       OR v_resolution->>'available_credits'
            IS DISTINCT FROM '65'
    THEN
        RAISE EXCEPTION 'FAIL: Full release';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 13: Full release';

    -- TEST 14: Final workspace accounting.

    SELECT credit_balance, reserved_credits
    INTO v_balance, v_reserved
    FROM public.workspaces
    WHERE id = v_workspace_id;

    IF v_balance IS DISTINCT FROM 65::bigint
       OR v_reserved IS DISTINCT FROM 0::bigint
    THEN
        RAISE EXCEPTION 'FAIL: Final balance';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 14: Final balance 65, reserved 0';

    -- TEST 15: Ledger reconciliation.

    SELECT count(*)
    INTO v_count
    FROM public.credit_ledger_entries
    WHERE workspace_id = v_workspace_id;

    IF v_count <> 7 THEN
        RAISE EXCEPTION 'FAIL: Ledger entry count';
    END IF;

    IF (
        SELECT sum(credit_delta)
        FROM public.credit_ledger_entries
        WHERE workspace_id = v_workspace_id
    ) IS DISTINCT FROM -35::numeric
    THEN
        RAISE EXCEPTION 'FAIL: Ledger credit reconciliation';
    END IF;

    IF (
        SELECT sum(reserved_delta)
        FROM public.credit_ledger_entries
        WHERE workspace_id = v_workspace_id
    ) IS DISTINCT FROM 0::numeric
    THEN
        RAISE EXCEPTION 'FAIL: Ledger reservation reconciliation';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 15: Ledger reconciliation';

    -- TEST 16: Durable operation count.

    SELECT count(*)
    INTO v_count
    FROM public.credit_engine_operations
    WHERE workspace_id = v_workspace_id;

    IF v_count <> 6 THEN
        RAISE EXCEPTION 'FAIL: Durable operation count';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 16: Durable operation count';

    -- TEST 17: Ledger immutability.

    BEGIN

        UPDATE public.credit_ledger_entries
        SET metadata = '{}'::jsonb
        WHERE workspace_id = v_workspace_id;

        RAISE EXCEPTION 'FAIL: Ledger mutation accepted';

    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            IF SQLERRM <> 'Protected record cannot be modified' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 17: Ledger immutability';

    -- TEST 18: Operation history immutability.

    BEGIN

        DELETE FROM public.credit_engine_operations
        WHERE workspace_id = v_workspace_id;

        RAISE EXCEPTION 'FAIL: Operation deletion accepted';

    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            IF SQLERRM <> 'Protected record cannot be modified' THEN
                RAISE;
            END IF;
    END;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 18: Operation history immutability';

    -- TEST 19: Other workspace unchanged.

    SELECT credit_balance, reserved_credits
    INTO v_balance, v_reserved
    FROM public.workspaces
    WHERE id = v_other_workspace_id;

    IF v_balance IS DISTINCT FROM 50::bigint
       OR v_reserved IS DISTINCT FROM 0::bigint
    THEN
        RAISE EXCEPTION 'FAIL: Other workspace modified';
    END IF;

    v_pass := v_pass + 1;
    RAISE NOTICE 'PASS 19: Other workspace unchanged';

    RAISE NOTICE '================================';
    RAISE NOTICE 'CREDIT ENGINE TESTS: % / 19', v_pass;
    RAISE NOTICE '================================';

END;
$test$;

ROLLBACK;