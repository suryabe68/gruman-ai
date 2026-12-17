BEGIN;

SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
    v_table TEXT;
    v_role TEXT;
    v_privilege TEXT;
    v_constraint TEXT;

    v_pack_id UUID;
    v_pack_version_id UUID;
    v_policy_id UUID;

    v_error_constraint TEXT;

BEGIN

    -- TEST 01: Pricing tables exist

    FOREACH v_table IN ARRAY ARRAY[
        'credit_pack_versions',
        'pricing_policies',
        'model_pricing_versions',
        'model_pricing_rules',
        'generation_price_quotes',
        'generation_quote_consumptions'
    ]
    LOOP

        IF to_regclass(
            'public.' || v_table
        ) IS NULL THEN
            RAISE EXCEPTION
                'Missing table: %', v_table;
        END IF;

    END LOOP;

    RAISE NOTICE
        'PASS 01: All six pricing tables exist';


    -- TEST 02: Forced RLS

    FOREACH v_table IN ARRAY ARRAY[
        'credit_pack_versions',
        'pricing_policies',
        'model_pricing_versions',
        'model_pricing_rules',
        'generation_price_quotes',
        'generation_quote_consumptions'
    ]
    LOOP

        IF NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_class
            WHERE oid = to_regclass(
                'public.' || v_table
            )
            AND relrowsecurity
            AND relforcerowsecurity
        ) THEN
            RAISE EXCEPTION
                'Forced RLS missing: %', v_table;
        END IF;

    END LOOP;

    RAISE NOTICE
        'PASS 02: Forced RLS on six tables';


    -- TEST 03: Runtime privilege isolation

    FOREACH v_role IN ARRAY ARRAY[
        'gruman_app_user',
        'gruman_worker_user',
        'gruman_webhook_ingestor',
        'gruman_auth_user'
    ]
    LOOP

        FOREACH v_table IN ARRAY ARRAY[
            'credit_pack_versions',
            'pricing_policies',
            'model_pricing_versions',
            'model_pricing_rules',
            'generation_price_quotes',
            'generation_quote_consumptions'
        ]
        LOOP

            FOREACH v_privilege IN ARRAY ARRAY[
                'SELECT',
                'INSERT',
                'UPDATE',
                'DELETE',
                'TRUNCATE',
                'REFERENCES',
                'TRIGGER'
            ]
            LOOP

                IF has_table_privilege(
                    v_role,
                    'public.' || v_table,
                    v_privilege
                ) THEN
                    RAISE EXCEPTION
                        'Unexpected privilege: % % %',
                        v_role,
                        v_table,
                        v_privilege;
                END IF;

            END LOOP;

        END LOOP;

    END LOOP;

    RAISE NOTICE
        'PASS 03: 168 runtime table privilege checks';


    -- TEST 04: Activation gates exist and are validated

    FOREACH v_constraint IN ARRAY ARRAY[
        'pack_pricing_publication_blocked',
        'model_pricing_publication_blocked',
        'quote_issuance_activation_blocked',
        'quote_consumption_activation_blocked',
        'payment_settlement_activation_blocked',
        'credit_topup_activation_blocked',
        'provider_spending_blocked',
        'generation_live_execution_blocked'
    ]
    LOOP

        IF NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_constraint
            WHERE conname = v_constraint
            AND contype = 'c'
            AND convalidated
        ) THEN
            RAISE EXCEPTION
                'Missing activation gate: %',
                v_constraint;
        END IF;

    END LOOP;

    RAISE NOTICE
        'PASS 04: Eight validated activation gates';


    -- TEST 05: No pricing records seeded

    IF EXISTS (
        SELECT 1 FROM public.credit_pack_versions
    ) OR EXISTS (
        SELECT 1 FROM public.pricing_policies
    ) OR EXISTS (
        SELECT 1 FROM public.model_pricing_versions
    ) OR EXISTS (
        SELECT 1 FROM public.model_pricing_rules
    ) OR EXISTS (
        SELECT 1 FROM public.generation_price_quotes
    ) OR EXISTS (
        SELECT 1 FROM public.generation_quote_consumptions
    ) THEN
        RAISE EXCEPTION
            'Unexpected pricing records';
    END IF;

    RAISE NOTICE
        'PASS 05: No production pricing seeded';


    -- Synthetic test fixture only

    INSERT INTO public.credit_packs (
        code,
        name,
        credits,
        price_minor,
        currency,
        is_active
    )
    VALUES (
        'synthetic-' || gen_random_uuid()::text,
        'Synthetic pricing security test',
        100,
        22000,
        'INR',
        false
    )
    RETURNING id INTO v_pack_id;


    -- TEST 06: Valid pack version

    INSERT INTO public.credit_pack_versions (
        credit_pack_id,
        version,
        credits,
        price_minor,
        currency,
        estimated_deductions_minor
    )
    VALUES (
        v_pack_id,
        1,
        100,
        22000,
        'INR',
        2000
    )
    RETURNING id INTO v_pack_version_id;

    RAISE NOTICE
        'PASS 06: Valid synthetic pack version';


    -- TEST 07: Duplicate version rejected

    BEGIN

        INSERT INTO public.credit_pack_versions (
            credit_pack_id,
            version,
            credits,
            price_minor,
            currency,
            estimated_deductions_minor
        )
        VALUES (
            v_pack_id,
            1,
            100,
            22000,
            'INR',
            2000
        );

        RAISE EXCEPTION
            'Duplicate version accepted';

    EXCEPTION
        WHEN unique_violation THEN

            GET STACKED DIAGNOSTICS
                v_error_constraint = CONSTRAINT_NAME;

            IF v_error_constraint <>
                'credit_pack_version_unique'
            THEN
                RAISE;
            END IF;

    END;

    RAISE NOTICE
        'PASS 07: Duplicate version rejected';


    -- TEST 08: Invalid deductions rejected

    BEGIN

        INSERT INTO public.credit_pack_versions (
            credit_pack_id,
            version,
            credits,
            price_minor,
            currency,
            estimated_deductions_minor
        )
        VALUES (
            v_pack_id,
            2,
            100,
            22000,
            'INR',
            22000
        );

        RAISE EXCEPTION
            'Invalid deductions accepted';

    EXCEPTION
        WHEN check_violation THEN

            GET STACKED DIAGNOSTICS
                v_error_constraint = CONSTRAINT_NAME;

            IF v_error_constraint <>
                'pack_version_deductions_valid'
            THEN
                RAISE;
            END IF;

    END;

    RAISE NOTICE
        'PASS 08: Invalid deductions rejected';


    -- TEST 09: Pricing history update rejected

    BEGIN

        UPDATE public.credit_pack_versions
        SET price_minor = 1
        WHERE id = v_pack_version_id;

        RAISE EXCEPTION
            'Pricing history update accepted';

    EXCEPTION
        WHEN insufficient_privilege THEN

            IF SQLERRM <>
                'Protected record cannot be modified'
            THEN
                RAISE;
            END IF;

    END;

    RAISE NOTICE
        'PASS 09: Pricing history immutable on update';


    -- TEST 10: Pricing history delete rejected

    BEGIN

        DELETE FROM public.credit_pack_versions
        WHERE id = v_pack_version_id;

        RAISE EXCEPTION
            'Pricing history deletion accepted';

    EXCEPTION
        WHEN insufficient_privilege THEN

            IF SQLERRM <>
                'Protected record cannot be modified'
            THEN
                RAISE;
            END IF;

    END;

    RAISE NOTICE
        'PASS 10: Pricing history immutable on delete';


    -- TEST 11: Pack publication blocked

    BEGIN

        UPDATE public.credit_packs
        SET current_pricing_version_id =
            v_pack_version_id
        WHERE id = v_pack_id;

        RAISE EXCEPTION
            'Pack publication unexpectedly enabled';

    EXCEPTION
        WHEN check_violation THEN

            GET STACKED DIAGNOSTICS
                v_error_constraint = CONSTRAINT_NAME;

            IF v_error_constraint <>
                'pack_pricing_publication_blocked'
            THEN
                RAISE;
            END IF;

    END;

    RAISE NOTICE
        'PASS 11: Pack publication blocked';


    -- TEST 12: Valid synthetic pricing policy

    INSERT INTO public.pricing_policies (
        policy_code,
        version,
        currency,
        minimum_credit_value_minor,
        minimum_margin_bps,
        cost_buffer_bps,
        max_provider_cost_minor,
        max_generation_credits,
        quote_ttl_seconds
    )
    VALUES (
        'synthetic-security-test',
        1,
        'INR',
        200,
        4000,
        1000,
        100000,
        1000,
        300
    )
    RETURNING id INTO v_policy_id;

    RAISE NOTICE
        'PASS 12: Valid synthetic pricing policy';


    -- TEST 13: Invalid margin rejected

    BEGIN

        INSERT INTO public.pricing_policies (
            policy_code,
            version,
            currency,
            minimum_credit_value_minor,
            minimum_margin_bps,
            cost_buffer_bps,
            max_provider_cost_minor,
            max_generation_credits,
            quote_ttl_seconds
        )
        VALUES (
            'synthetic-invalid-margin',
            1,
            'INR',
            200,
            10000,
            1000,
            100000,
            1000,
            300
        );

        RAISE EXCEPTION
            'Invalid margin accepted';

    EXCEPTION
        WHEN check_violation THEN

            GET STACKED DIAGNOSTICS
                v_error_constraint = CONSTRAINT_NAME;

            IF v_error_constraint <>
                'pricing_policies_minimum_margin_bps_check'
            THEN
                RAISE;
            END IF;

    END;

    RAISE NOTICE
        'PASS 13: Invalid margin rejected';


    -- TEST 14: Excessive quote TTL rejected

    BEGIN

        INSERT INTO public.pricing_policies (
            policy_code,
            version,
            currency,
            minimum_credit_value_minor,
            minimum_margin_bps,
            cost_buffer_bps,
            max_provider_cost_minor,
            max_generation_credits,
            quote_ttl_seconds
        )
        VALUES (
            'synthetic-invalid-ttl',
            1,
            'INR',
            200,
            4000,
            1000,
            100000,
            1000,
            901
        );

        RAISE EXCEPTION
            'Invalid quote TTL accepted';

    EXCEPTION
        WHEN check_violation THEN

            GET STACKED DIAGNOSTICS
                v_error_constraint = CONSTRAINT_NAME;

            IF v_error_constraint <>
                'pricing_policies_quote_ttl_seconds_check'
            THEN
                RAISE;
            END IF;

    END;

    RAISE NOTICE
        'PASS 14: Excessive quote TTL rejected';


    -- TEST 15: TRUNCATE protection

    BEGIN

        TRUNCATE TABLE
            public.generation_quote_consumptions;

        RAISE EXCEPTION
            'Protected table truncate accepted';

    EXCEPTION
        WHEN insufficient_privilege THEN

            IF SQLERRM <>
                'Protected record cannot be modified'
            THEN
                RAISE;
            END IF;

        WHEN feature_not_supported THEN

            -- Other referencing tables may prevent
            -- this particular TRUNCATE operation.
            -- Do not count that as trigger verification.

            RAISE EXCEPTION
                'TRUNCATE trigger test requires FK adjustment';

    END;

    RAISE NOTICE
        'PASS 15: Protected table truncate rejected';

END;
$$;

ROLLBACK;