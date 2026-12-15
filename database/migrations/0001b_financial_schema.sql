BEGIN;

-- Credit pack catalog

CREATE TABLE public.credit_packs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    credits BIGINT NOT NULL CHECK (credits > 0),
    price_minor BIGINT NOT NULL CHECK (price_minor > 0),
    currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Customer payment orders

CREATE TABLE public.payment_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    credit_pack_id UUID NOT NULL
        REFERENCES public.credit_packs(id) ON DELETE RESTRICT,

    provider TEXT NOT NULL
        CHECK (provider IN ('razorpay', 'stripe')),

    provider_order_id TEXT,
    provider_payment_id TEXT,

    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    credits_to_grant BIGINT NOT NULL CHECK (credits_to_grant > 0),

    currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'paid', 'failed', 'cancelled',
            'partially_refunded', 'refunded'
        )),

    idempotency_key TEXT NOT NULL,
    paid_at TIMESTAMPTZ,
    settled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key),
    UNIQUE (provider, provider_order_id),
    UNIQUE (provider, provider_payment_id)
);

-- Verified payment event inbox

CREATE TABLE public.payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID,
    payment_order_id UUID,

    provider TEXT NOT NULL
        CHECK (provider IN ('razorpay', 'stripe')),

    provider_event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,

    signature_verified BOOLEAN NOT NULL DEFAULT FALSE,

    payload_hash TEXT NOT NULL
        CHECK (payload_hash ~ '^[a-f0-9]{64}$'),

    status TEXT NOT NULL DEFAULT 'received'
        CHECK (status IN (
            'received', 'processed', 'rejected', 'failed'
        )),

    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,

    FOREIGN KEY (workspace_id, payment_order_id)
        REFERENCES public.payment_orders(workspace_id, id)
        MATCH FULL ON DELETE RESTRICT,

    CHECK (
        status <> 'processed'
        OR signature_verified = TRUE
    ),

    UNIQUE (provider, provider_event_id),
    UNIQUE (workspace_id, id)
);

-- Customer refund tracking

CREATE TABLE public.payment_refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    payment_order_id UUID NOT NULL,

    provider_refund_id TEXT,

    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),

    credits_to_reverse BIGINT NOT NULL DEFAULT 0
        CHECK (credits_to_reverse >= 0),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'processed', 'failed', 'cancelled'
        )),

    idempotency_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,

    FOREIGN KEY (workspace_id, payment_order_id)
        REFERENCES public.payment_orders(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key),
    UNIQUE (payment_order_id, provider_refund_id)
);

-- Credit reservation

CREATE TABLE public.credit_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    reference_type TEXT NOT NULL,
    reference_id UUID NOT NULL,

    reserved_credits BIGINT NOT NULL
        CHECK (reserved_credits > 0),

    captured_credits BIGINT NOT NULL DEFAULT 0
        CHECK (captured_credits >= 0),

    released_credits BIGINT NOT NULL DEFAULT 0
        CHECK (released_credits >= 0),

    status TEXT NOT NULL DEFAULT 'reserved'
        CHECK (status IN (
            'reserved', 'captured', 'released',
            'partially_captured'
        )),

    idempotency_key TEXT NOT NULL,

    expires_at TIMESTAMPTZ NOT NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        captured_credits <= reserved_credits
        AND released_credits <=
            reserved_credits - captured_credits
    ),

    CHECK (expires_at > created_at),

    CHECK (
        (status = 'reserved'
            AND captured_credits = 0
            AND released_credits = 0
            AND resolved_at IS NULL)
        OR
        (status = 'captured'
            AND captured_credits = reserved_credits
            AND released_credits = 0
            AND resolved_at IS NOT NULL)
        OR
        (status = 'released'
            AND released_credits = reserved_credits
            AND captured_credits = 0
            AND resolved_at IS NOT NULL)
        OR
        (status = 'partially_captured'
            AND captured_credits > 0
            AND released_credits > 0
            AND captured_credits =
                reserved_credits - released_credits
            AND resolved_at IS NOT NULL)
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key),
    UNIQUE (workspace_id, reference_type, reference_id)
);

-- Credit ledger

CREATE TABLE public.credit_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    user_id UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    reservation_id UUID,
    payment_order_id UUID,

    entry_type TEXT NOT NULL
        CHECK (entry_type IN (
            'topup', 'reserve', 'capture', 'release',
            'refund', 'payment_reversal', 'adjustment'
        )),

    credit_delta BIGINT NOT NULL,
    reserved_delta BIGINT NOT NULL DEFAULT 0,

    balance_after BIGINT NOT NULL
        CHECK (balance_after >= 0),

    reserved_after BIGINT NOT NULL
        CHECK (reserved_after >= 0),

    idempotency_key TEXT NOT NULL,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (reserved_after <= balance_after),

    CHECK (credit_delta <> 0 OR reserved_delta <> 0),

    CHECK (jsonb_typeof(metadata) = 'object'),

    FOREIGN KEY (workspace_id, reservation_id)
        REFERENCES public.credit_reservations(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, payment_order_id)
        REFERENCES public.payment_orders(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key)
);

-- Provider spending budget
-- Monetary values use integer minor currency units.

CREATE TABLE public.provider_fund_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_code TEXT NOT NULL,

    currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),

    available_funds_minor BIGINT NOT NULL DEFAULT 0
        CHECK (available_funds_minor >= 0),

    reserved_funds_minor BIGINT NOT NULL DEFAULT 0
        CHECK (reserved_funds_minor >= 0),

    spending_enabled BOOLEAN NOT NULL DEFAULT FALSE,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (reserved_funds_minor <= available_funds_minor),

    UNIQUE (provider_code, currency)
);

-- Provider spending reservations

CREATE TABLE public.provider_fund_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    fund_account_id UUID NOT NULL
        REFERENCES public.provider_fund_accounts(id)
        ON DELETE RESTRICT,

    credit_reservation_id UUID NOT NULL,

    reserved_minor BIGINT NOT NULL
        CHECK (reserved_minor > 0),

    captured_minor BIGINT NOT NULL DEFAULT 0
        CHECK (captured_minor >= 0),

    released_minor BIGINT NOT NULL DEFAULT 0
        CHECK (released_minor >= 0),

    status TEXT NOT NULL DEFAULT 'reserved'
        CHECK (status IN (
            'reserved', 'captured', 'released',
            'partially_captured'
        )),

    idempotency_key TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, credit_reservation_id)
        REFERENCES public.credit_reservations(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        captured_minor <= reserved_minor
        AND released_minor <=
            reserved_minor - captured_minor
    ),

    CHECK (expires_at > created_at),

    CHECK (
        (status = 'reserved'
            AND captured_minor = 0
            AND released_minor = 0
            AND resolved_at IS NULL)
        OR
        (status = 'captured'
            AND captured_minor = reserved_minor
            AND released_minor = 0
            AND resolved_at IS NOT NULL)
        OR
        (status = 'released'
            AND released_minor = reserved_minor
            AND captured_minor = 0
            AND resolved_at IS NOT NULL)
        OR
        (status = 'partially_captured'
            AND captured_minor > 0
            AND released_minor > 0
            AND captured_minor =
                reserved_minor - released_minor
            AND resolved_at IS NOT NULL)
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key)
);

-- Performance indexes

CREATE INDEX payment_orders_workspace_idx
    ON public.payment_orders(workspace_id, created_at DESC);

CREATE INDEX payment_events_status_idx
    ON public.payment_events(status, received_at);

CREATE INDEX payment_refunds_order_idx
    ON public.payment_refunds(workspace_id, payment_order_id);

CREATE INDEX credit_reservations_expiry_idx
    ON public.credit_reservations(expires_at)
    WHERE status = 'reserved';

CREATE INDEX credit_ledger_workspace_idx
    ON public.credit_ledger_entries(workspace_id, created_at DESC);

CREATE INDEX provider_reservations_expiry_idx
    ON public.provider_fund_reservations(expires_at)
    WHERE status = 'reserved';

-- Fail-closed RLS protection

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'payment_orders',
        'payment_events',
        'payment_refunds',
        'credit_reservations',
        'credit_ledger_entries',
        'provider_fund_reservations'
    ]
    LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
            table_name
        );

        EXECUTE format(
            'ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',
            table_name
        );
    END LOOP;
END;
$$;

REVOKE ALL ON TABLE
    public.credit_packs,
    public.payment_orders,
    public.payment_events,
    public.payment_refunds,
    public.credit_reservations,
    public.credit_ledger_entries,
    public.provider_fund_accounts,
    public.provider_fund_reservations
FROM PUBLIC;

COMMIT;
