
-- GRUMAN AI
-- Phase 3 / Batch 1
-- Financial Security Foundation
-- Migration: 0004a
-- PostgreSQL 16+
--
-- No live payment activation.
-- No external API calls.
-- No runtime financial permissions.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- =========================================================
-- 1. Protect migration against concurrent financial writes
-- =========================================================

LOCK TABLE
    public.payment_orders,
    public.payment_events,
    public.payment_refunds,
    public.credit_ledger_entries
IN ACCESS EXCLUSIVE MODE;

-- =========================================================
-- 2. Fail-closed migration preconditions
-- =========================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.payment_orders
    ) OR EXISTS (
        SELECT 1 FROM public.payment_events
    ) OR EXISTS (
        SELECT 1 FROM public.payment_refunds
    ) OR EXISTS (
        SELECT 1
        FROM public.credit_ledger_entries
        WHERE entry_type = 'topup'
    ) THEN
        RAISE EXCEPTION
            'Existing payment records require an approved merchant mapping migration';
    END IF;
END;
$$;

-- =========================================================
-- 3. Merchant account registry
-- =========================================================

CREATE TABLE public.payment_merchant_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider TEXT NOT NULL,

    account_code TEXT NOT NULL,

    provider_account_id TEXT,

    environment TEXT NOT NULL,

    business_type TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'disabled',

    predecessor_account_id UUID,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    retired_at TIMESTAMPTZ,

    CONSTRAINT merchant_provider_valid
        CHECK (provider IN ('razorpay', 'stripe')),

    CONSTRAINT merchant_environment_valid
        CHECK (environment IN ('test', 'live')),

    CONSTRAINT merchant_live_account_blocked
        CHECK (environment = 'test'),

    CONSTRAINT merchant_business_type_valid
        CHECK (
            business_type IN (
                'individual',
                'sole_proprietorship',
                'private_limited',
                'other'
            )
        ),

    CONSTRAINT merchant_status_valid
        CHECK (
            status IN (
                'disabled',
                'active',
                'retired'
            )
        ),

    CONSTRAINT merchant_activation_blocked
        CHECK (status <> 'active'),

    CONSTRAINT merchant_code_valid
        CHECK (
            account_code ~ '^[a-z0-9][a-z0-9_-]{0,99}$'
        ),

    CONSTRAINT merchant_provider_account_valid
        CHECK (
            provider_account_id IS NULL
            OR (
                char_length(provider_account_id)
                    BETWEEN 1 AND 255
                AND provider_account_id =
                    btrim(provider_account_id)
            )
        ),

    CONSTRAINT merchant_retirement_valid
        CHECK (
            (status = 'retired') =
            (retired_at IS NOT NULL)
        ),

    CONSTRAINT merchant_retirement_time_valid
        CHECK (
            retired_at IS NULL
            OR retired_at >= created_at
        ),

    CONSTRAINT merchant_not_own_predecessor
        CHECK (
            predecessor_account_id IS NULL
            OR predecessor_account_id <> id
        ),

    CONSTRAINT merchant_account_code_unique
        UNIQUE (account_code),

    CONSTRAINT merchant_external_account_unique
        UNIQUE (
            provider,
            environment,
            provider_account_id
        ),

    CONSTRAINT merchant_provider_identity_unique
        UNIQUE (id, provider),

    CONSTRAINT merchant_environment_identity_unique
        UNIQUE (id, provider, environment),

    CONSTRAINT merchant_predecessor_fk
        FOREIGN KEY (
            predecessor_account_id,
            provider,
            environment
        )
        REFERENCES public.payment_merchant_accounts (
            id,
            provider,
            environment
        )
        ON DELETE RESTRICT
);

ALTER TABLE public.payment_merchant_accounts
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.payment_merchant_accounts
    FORCE ROW LEVEL SECURITY;

-- =========================================================
-- 4. Bind payment orders to merchant identity
-- =========================================================

ALTER TABLE public.payment_orders
    ADD COLUMN merchant_account_id UUID NOT NULL;

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_order_merchant_fk
    FOREIGN KEY (
        merchant_account_id,
        provider
    )
    REFERENCES public.payment_merchant_accounts (
        id,
        provider
    )
    ON DELETE RESTRICT;

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_order_merchant_identity_unique
    UNIQUE (
        workspace_id,
        id,
        merchant_account_id
    );

-- =========================================================
-- 5. Bind payment events to the same merchant
-- =========================================================

ALTER TABLE public.payment_events
    ADD COLUMN merchant_account_id UUID NOT NULL;

ALTER TABLE public.payment_events
    ADD CONSTRAINT payment_event_merchant_fk
    FOREIGN KEY (
        merchant_account_id,
        provider
    )
    REFERENCES public.payment_merchant_accounts (
        id,
        provider
    )
    ON DELETE RESTRICT;

ALTER TABLE public.payment_events
    ADD CONSTRAINT payment_event_order_merchant_fk
    FOREIGN KEY (
        workspace_id,
        payment_order_id,
        merchant_account_id
    )
    REFERENCES public.payment_orders (
        workspace_id,
        id,
        merchant_account_id
    )
    ON DELETE RESTRICT;

-- =========================================================
-- 6. Scope external identifiers to merchant account
-- =========================================================

ALTER TABLE public.payment_orders
    DROP CONSTRAINT
        payment_orders_provider_provider_order_id_key,

    DROP CONSTRAINT
        payment_orders_provider_provider_payment_id_key;

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_merchant_order_unique
    UNIQUE (
        merchant_account_id,
        provider_order_id
    ),

    ADD CONSTRAINT payment_merchant_payment_unique
    UNIQUE (
        merchant_account_id,
        provider_payment_id
    );

ALTER TABLE public.payment_events
    DROP CONSTRAINT
        payment_events_provider_provider_event_id_key;

ALTER TABLE public.payment_events
    ADD CONSTRAINT payment_merchant_event_unique
    UNIQUE (
        merchant_account_id,
        provider_event_id
    );

-- =========================================================
-- 7. Settlement evidence registry
-- =========================================================
--
-- Stores sanitized reconciliation evidence.
-- No raw payloads, credentials or bank account numbers.
--
-- Test evidence is not authorization to grant credits.

CREATE TABLE public.payment_settlement_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,

    payment_order_id UUID NOT NULL,

    merchant_account_id UUID NOT NULL,

    provider_payment_id TEXT NOT NULL,

    provider_settlement_id TEXT NOT NULL,

    reconciliation_reference TEXT NOT NULL,

    gross_amount_minor BIGINT NOT NULL,

    fee_amount_minor BIGINT NOT NULL DEFAULT 0,

    tax_amount_minor BIGINT NOT NULL DEFAULT 0,

    net_amount_minor BIGINT NOT NULL,

    currency TEXT NOT NULL DEFAULT 'INR',

    evidence_hash TEXT NOT NULL,

    settled_at TIMESTAMPTZ NOT NULL,

    verified_at TIMESTAMPTZ NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT settlement_currency_valid
        CHECK (currency ~ '^[A-Z]{3}$'),

    CONSTRAINT settlement_gross_valid
        CHECK (gross_amount_minor > 0),

    CONSTRAINT settlement_fee_valid
        CHECK (
            fee_amount_minor >= 0
            AND fee_amount_minor <= gross_amount_minor
        ),

    CONSTRAINT settlement_tax_valid
        CHECK (
            tax_amount_minor >= 0
            AND tax_amount_minor <=
                gross_amount_minor - fee_amount_minor
        ),

    CONSTRAINT settlement_net_valid
        CHECK (
            net_amount_minor >= 0
            AND net_amount_minor =
                gross_amount_minor
                - fee_amount_minor
                - tax_amount_minor
        ),

    CONSTRAINT settlement_hash_valid
        CHECK (
            evidence_hash ~ '^[a-f0-9]{64}$'
        ),

    CONSTRAINT settlement_time_valid
        CHECK (
            settled_at <= verified_at
            AND verified_at <= created_at
        ),

    CONSTRAINT settlement_references_valid
        CHECK (
            char_length(provider_payment_id)
                BETWEEN 1 AND 255
            AND char_length(provider_settlement_id)
                BETWEEN 1 AND 255
            AND char_length(reconciliation_reference)
                BETWEEN 1 AND 255
        ),

    CONSTRAINT settlement_order_merchant_fk
        FOREIGN KEY (
            workspace_id,
            payment_order_id,
            merchant_account_id
        )
        REFERENCES public.payment_orders (
            workspace_id,
            id,
            merchant_account_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT settlement_order_unique
        UNIQUE (payment_order_id),

    CONSTRAINT settlement_payment_unique
        UNIQUE (
            merchant_account_id,
            provider_payment_id
        ),

    CONSTRAINT settlement_reconciliation_unique
        UNIQUE (
            merchant_account_id,
            reconciliation_reference
        )
);

ALTER TABLE public.payment_settlement_evidence
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.payment_settlement_evidence
    FORCE ROW LEVEL SECURITY;

-- =========================================================
-- 8. Immutable settlement evidence
-- =========================================================

CREATE TRIGGER reject_record_mutation
BEFORE UPDATE OR DELETE
ON public.payment_settlement_evidence
FOR EACH ROW
EXECUTE FUNCTION public.fn_reject_record_mutation();

CREATE TRIGGER reject_table_truncate
BEFORE TRUNCATE
ON public.payment_settlement_evidence
FOR EACH STATEMENT
EXECUTE FUNCTION public.fn_reject_record_mutation();

-- =========================================================
-- 9. Temporary financial activation gates
-- =========================================================

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_settlement_activation_blocked
    CHECK (settled_at IS NULL);

ALTER TABLE public.credit_ledger_entries
    ADD CONSTRAINT credit_topup_activation_blocked
    CHECK (entry_type <> 'topup');

-- =========================================================
-- 10. Explicit runtime permission restrictions
-- =========================================================

REVOKE ALL
ON TABLE
    public.payment_merchant_accounts,
    public.payment_settlement_evidence
FROM
    PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor,
    gruman_auth_user;

-- =========================================================
-- 11. Register disabled local test merchant
-- =========================================================

INSERT INTO public.payment_merchant_accounts (
    provider,
    account_code,
    environment,
    business_type,
    status
)
VALUES (
    'razorpay',
    'razorpay-individual-test',
    'test',
    'individual',
    'disabled'
);

COMMIT;
