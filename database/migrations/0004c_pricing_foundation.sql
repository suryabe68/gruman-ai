BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- =====================================================
-- GRUMAN AI
-- STEP 3.3: VERSIONED PRICING FOUNDATION
-- =====================================================

-- 1. Credit pack version history

CREATE TABLE public.credit_pack_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    credit_pack_id UUID NOT NULL
        REFERENCES public.credit_packs(id)
        ON DELETE RESTRICT,

    version INTEGER NOT NULL
        CHECK (version > 0),

    credits BIGINT NOT NULL
        CHECK (credits > 0),

    price_minor BIGINT NOT NULL
        CHECK (price_minor > 0),

    currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (currency = 'INR'),

    estimated_deductions_minor BIGINT NOT NULL
        CHECK (estimated_deductions_minor >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT pack_version_deductions_valid
        CHECK (
            estimated_deductions_minor < price_minor
        ),

    CONSTRAINT credit_pack_version_unique
        UNIQUE (credit_pack_id, version),

    CONSTRAINT credit_pack_version_identity
        UNIQUE (credit_pack_id, id),

    CONSTRAINT credit_pack_snapshot_identity
        UNIQUE (
            credit_pack_id,
            id,
            credits,
            price_minor,
            currency
        )
);


-- 2. Financial pricing policies

CREATE TABLE public.pricing_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    policy_code TEXT NOT NULL
        CHECK (
            policy_code ~ '^[a-z0-9_-]{1,80}$'
        ),

    version INTEGER NOT NULL
        CHECK (version > 0),

    currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (currency = 'INR'),

    minimum_credit_value_minor BIGINT NOT NULL
        CHECK (minimum_credit_value_minor > 0),

    minimum_margin_bps INTEGER NOT NULL
        CHECK (
            minimum_margin_bps >= 0
            AND minimum_margin_bps < 10000
        ),

    cost_buffer_bps INTEGER NOT NULL
        CHECK (
            cost_buffer_bps >= 0
            AND cost_buffer_bps <= 10000
        ),

    max_provider_cost_minor BIGINT NOT NULL
        CHECK (max_provider_cost_minor > 0),

    max_generation_credits BIGINT NOT NULL
        CHECK (max_generation_credits > 0),

    quote_ttl_seconds INTEGER NOT NULL
        CHECK (
            quote_ttl_seconds >= 30
            AND quote_ttl_seconds <= 900
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT pricing_policy_version_unique
        UNIQUE (policy_code, version)
);


-- 3. AI model pricing versions

CREATE TABLE public.model_pricing_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    model_id UUID NOT NULL
        REFERENCES public.model_registry(id)
        ON DELETE RESTRICT,

    pricing_policy_id UUID NOT NULL
        REFERENCES public.pricing_policies(id)
        ON DELETE RESTRICT,

    version INTEGER NOT NULL
        CHECK (version > 0),

    provider_code_snapshot TEXT NOT NULL
        CHECK (
            char_length(provider_code_snapshot)
            BETWEEN 1 AND 100
        ),

    provider_model_id_snapshot TEXT NOT NULL
        CHECK (
            char_length(provider_model_id_snapshot)
            BETWEEN 1 AND 255
        ),

    rate_source TEXT NOT NULL
        CHECK (
            char_length(rate_source)
            BETWEEN 1 AND 1000
        ),

    rate_verified_at TIMESTAMPTZ NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT model_pricing_version_unique
        UNIQUE (model_id, version),

    CONSTRAINT model_pricing_identity
        UNIQUE (model_id, id),

    CONSTRAINT model_rate_verification_time
        CHECK (rate_verified_at <= created_at)
);


-- 4. Exact configuration pricing rules
--
-- A rule represents one explicitly supported
-- generation configuration.
--
-- Duration 0 means non-time-based generation.

CREATE TABLE public.model_pricing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    pricing_version_id UUID NOT NULL
        REFERENCES public.model_pricing_versions(id)
        ON DELETE RESTRICT,

    resolution_code TEXT NOT NULL
        CHECK (
            resolution_code ~ '^[a-z0-9_-]{1,40}$'
        ),

    quality_code TEXT NOT NULL
        CHECK (
            quality_code ~ '^[a-z0-9_-]{1,40}$'
        ),

    duration_seconds INTEGER NOT NULL
        CHECK (
            duration_seconds >= 0
            AND duration_seconds <= 3600
        ),

    max_quantity INTEGER NOT NULL
        CHECK (
            max_quantity >= 1
            AND max_quantity <= 100
        ),

    provider_cost_minor_per_output BIGINT NOT NULL
        CHECK (
            provider_cost_minor_per_output > 0
        ),

    variable_cost_minor_per_output BIGINT NOT NULL
        DEFAULT 0
        CHECK (
            variable_cost_minor_per_output >= 0
        ),

    minimum_credits_per_output BIGINT NOT NULL
        CHECK (
            minimum_credits_per_output > 0
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT model_configuration_unique
        UNIQUE (
            pricing_version_id,
            resolution_code,
            quality_code,
            duration_seconds
        ),

    CONSTRAINT model_rule_version_identity
        UNIQUE (pricing_version_id, id)
);


-- 5. Immutable generation quote records
--
-- These records are not spend authorization.
-- Runtime quote issuance remains disabled.

CREATE TABLE public.generation_price_quotes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    model_id UUID NOT NULL,

    pricing_version_id UUID NOT NULL,

    pricing_rule_id UUID NOT NULL,

    generation_reference_id UUID NOT NULL,

    quantity INTEGER NOT NULL
        CHECK (
            quantity >= 1
            AND quantity <= 100
        ),

    request_hash TEXT NOT NULL
        CHECK (
            request_hash ~ '^[a-f0-9]{64}$'
        ),

    estimated_provider_cost_minor BIGINT NOT NULL
        CHECK (
            estimated_provider_cost_minor > 0
        ),

    buffered_provider_cost_minor BIGINT NOT NULL,

    total_estimated_cost_minor BIGINT NOT NULL,

    required_credits BIGINT NOT NULL
        CHECK (required_credits > 0),

    currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (currency = 'INR'),

    idempotency_key TEXT NOT NULL
        CHECK (
            idempotency_key ~
            '^[A-Za-z0-9_-]{16,128}$'
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    expires_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT quote_model_version_fk
        FOREIGN KEY (
            model_id,
            pricing_version_id
        )
        REFERENCES public.model_pricing_versions(
            model_id,
            id
        )
        ON DELETE RESTRICT,

    CONSTRAINT quote_rule_version_fk
        FOREIGN KEY (
            pricing_version_id,
            pricing_rule_id
        )
        REFERENCES public.model_pricing_rules(
            pricing_version_id,
            id
        )
        ON DELETE RESTRICT,

    CONSTRAINT quote_cost_valid
        CHECK (
            buffered_provider_cost_minor >=
                estimated_provider_cost_minor
            AND total_estimated_cost_minor >=
                buffered_provider_cost_minor
        ),

    CONSTRAINT quote_expiry_valid
        CHECK (
            expires_at > created_at
            AND expires_at <=
                created_at + INTERVAL '15 minutes'
        ),

    CONSTRAINT quote_workspace_identity
        UNIQUE (workspace_id, id),

    CONSTRAINT quote_idempotency_unique
        UNIQUE (workspace_id, idempotency_key)
);

CREATE INDEX generation_quotes_expiry_idx
    ON public.generation_price_quotes(expires_at);

CREATE INDEX generation_quotes_workspace_idx
    ON public.generation_price_quotes(
        workspace_id,
        created_at DESC
    );


-- 6. Payment order versioned purchase snapshots
--
-- Nullable for compatibility with existing records.
-- Mandatory version binding must be enforced
-- before checkout activation.

ALTER TABLE public.payment_orders
    ADD COLUMN credit_pack_version_id UUID;

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_pack_snapshot_fk
    FOREIGN KEY (
        credit_pack_id,
        credit_pack_version_id,
        credits_to_grant,
        amount_minor,
        currency
    )
    REFERENCES public.credit_pack_versions(
        credit_pack_id,
        id,
        credits,
        price_minor,
        currency
    )
    ON DELETE RESTRICT;


-- Protect existing order purchase identity.

CREATE FUNCTION
    public.fn_protect_payment_purchase_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO pg_catalog, pg_temp
AS $$
BEGIN

    IF ROW(
        NEW.workspace_id,
        NEW.user_id,
        NEW.credit_pack_id,
        NEW.credit_pack_version_id,
        NEW.merchant_account_id,
        NEW.provider,
        NEW.amount_minor,
        NEW.credits_to_grant,
        NEW.currency,
        NEW.idempotency_key,
        NEW.created_at
    )
    IS DISTINCT FROM ROW(
        OLD.workspace_id,
        OLD.user_id,
        OLD.credit_pack_id,
        OLD.credit_pack_version_id,
        OLD.merchant_account_id,
        OLD.provider,
        OLD.amount_minor,
        OLD.credits_to_grant,
        OLD.currency,
        OLD.idempotency_key,
        OLD.created_at
    )
    THEN
        RAISE EXCEPTION
            'Payment purchase snapshot cannot be modified'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER protect_payment_purchase_snapshot
BEFORE UPDATE ON public.payment_orders
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_protect_payment_purchase_snapshot();

REVOKE ALL ON FUNCTION
    public.fn_protect_payment_purchase_snapshot()
FROM PUBLIC;


-- 7. Immutable pricing history and tenant isolation

DO $$
DECLARE
    table_name TEXT;
BEGIN

    FOREACH table_name IN ARRAY ARRAY[
        'credit_pack_versions',
        'pricing_policies',
        'model_pricing_versions',
        'model_pricing_rules',
        'generation_price_quotes'
    ]
    LOOP

        EXECUTE format(
            'ALTER TABLE public.%I
             ENABLE ROW LEVEL SECURITY',
            table_name
        );

        EXECUTE format(
            'ALTER TABLE public.%I
             FORCE ROW LEVEL SECURITY',
            table_name
        );

        EXECUTE format(
            'CREATE TRIGGER reject_record_mutation
             BEFORE UPDATE OR DELETE
             ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION
             public.fn_reject_record_mutation()',
            table_name
        );

        EXECUTE format(
            'CREATE TRIGGER reject_table_truncate
             BEFORE TRUNCATE
             ON public.%I
             FOR EACH STATEMENT
             EXECUTE FUNCTION
             public.fn_reject_record_mutation()',
            table_name
        );

        EXECUTE format(
            'REVOKE ALL ON TABLE public.%I
             FROM PUBLIC,
             gruman_app_user,
             gruman_worker_user,
             gruman_webhook_ingestor,
             gruman_auth_user',
            table_name
        );

    END LOOP;

END;
$$;

-- No pricing seeds.
-- No runtime grants.
-- No provider activation.
-- No live payment activation.
-- =====================================================
-- 8. Trusted pricing selection and activation protection
-- =====================================================

ALTER TABLE public.credit_packs
    ADD COLUMN current_pricing_version_id UUID;

ALTER TABLE public.credit_packs
    ADD CONSTRAINT current_pack_pricing_version_fk
    FOREIGN KEY (
        id,
        current_pricing_version_id
    )
    REFERENCES public.credit_pack_versions(
        credit_pack_id,
        id
    )
    ON DELETE RESTRICT;

ALTER TABLE public.model_registry
    ADD COLUMN current_pricing_version_id UUID;

ALTER TABLE public.model_registry
    ADD CONSTRAINT current_model_pricing_version_fk
    FOREIGN KEY (
        id,
        current_pricing_version_id
    )
    REFERENCES public.model_pricing_versions(
        model_id,
        id
    )
    ON DELETE RESTRICT;


-- New pricing publication remains disabled.

ALTER TABLE public.credit_packs
    ADD CONSTRAINT pack_pricing_publication_blocked
    CHECK (current_pricing_version_id IS NULL);

ALTER TABLE public.model_registry
    ADD CONSTRAINT model_pricing_publication_blocked
    CHECK (current_pricing_version_id IS NULL);


-- Prevent multiple quotes for the same generation
-- reference within one workspace.

ALTER TABLE public.generation_price_quotes
    ADD CONSTRAINT quote_generation_reference_unique
    UNIQUE (
        workspace_id,
        generation_reference_id
    );


-- Future single-use quote consumption records.

CREATE TABLE public.generation_quote_consumptions (
    quote_id UUID PRIMARY KEY,

    workspace_id UUID NOT NULL,

    credit_reservation_id UUID NOT NULL,

    consumed_at TIMESTAMPTZ NOT NULL
        DEFAULT clock_timestamp(),

    CONSTRAINT consumed_quote_workspace_fk
        FOREIGN KEY (
            workspace_id,
            quote_id
        )
        REFERENCES public.generation_price_quotes(
            workspace_id,
            id
        )
        ON DELETE RESTRICT,

    CONSTRAINT consumed_quote_reservation_fk
        FOREIGN KEY (
            workspace_id,
            credit_reservation_id
        )
        REFERENCES public.credit_reservations(
            workspace_id,
            id
        )
        ON DELETE RESTRICT,

    CONSTRAINT consumed_reservation_unique
        UNIQUE (credit_reservation_id),

    CONSTRAINT quote_consumption_activation_blocked
        CHECK (false)
);

ALTER TABLE public.generation_quote_consumptions
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.generation_quote_consumptions
    FORCE ROW LEVEL SECURITY;

CREATE TRIGGER reject_record_mutation
BEFORE UPDATE OR DELETE
ON public.generation_quote_consumptions
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_reject_record_mutation();

CREATE TRIGGER reject_table_truncate
BEFORE TRUNCATE
ON public.generation_quote_consumptions
FOR EACH STATEMENT
EXECUTE FUNCTION
    public.fn_reject_record_mutation();

REVOKE ALL
ON TABLE public.generation_quote_consumptions
FROM PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor,
    gruman_auth_user;


-- Prevent runtime quote insertion until the trusted
-- issuance and reservation transaction is implemented.

ALTER TABLE public.generation_price_quotes
    ADD CONSTRAINT quote_issuance_activation_blocked
    CHECK (false);

COMMIT;