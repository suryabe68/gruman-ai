BEGIN;

-- ==================================================
-- 1. PROVIDER WEBHOOK EVENTS
-- ==================================================

CREATE TABLE public.provider_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID,
    job_attempt_id UUID,

    provider_code TEXT NOT NULL,
    provider_event_id TEXT NOT NULL,
    provider_request_id TEXT,

    event_type TEXT NOT NULL,

    signature_verified BOOLEAN NOT NULL DEFAULT FALSE,

    payload_hash TEXT NOT NULL
        CHECK (payload_hash ~ '^[a-f0-9]{64}$'),

    status TEXT NOT NULL DEFAULT 'received'
        CHECK (status IN (
            'received', 'verified', 'processed',
            'rejected', 'failed'
        )),

    error_code TEXT,

    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verified_at TIMESTAMPTZ,
    processed_at TIMESTAMPTZ,

    FOREIGN KEY (workspace_id, job_attempt_id)
        REFERENCES public.job_attempts(workspace_id, id)
        MATCH FULL ON DELETE RESTRICT,

    CHECK (
        status NOT IN ('verified', 'processed')
        OR (
            signature_verified = TRUE
            AND verified_at IS NOT NULL
        )
    ),

    CHECK (
        status <> 'processed'
        OR (
            processed_at IS NOT NULL
            AND workspace_id IS NOT NULL
            AND job_attempt_id IS NOT NULL
        )
    ),

    UNIQUE (provider_code, provider_event_id),
    UNIQUE (workspace_id, id)
);

-- ==================================================
-- 2. AUDIT LOGS
-- ==================================================

CREATE TABLE public.audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    workspace_id UUID
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    actor_user_id UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    actor_type TEXT NOT NULL
        CHECK (actor_type IN (
            'user', 'system', 'worker',
            'webhook', 'administrator'
        )),

    action TEXT NOT NULL
        CHECK (char_length(action) BETWEEN 1 AND 200),

    resource_type TEXT NOT NULL,
    resource_id UUID,

    request_id UUID,

    outcome TEXT NOT NULL
        CHECK (outcome IN (
            'success', 'failure', 'denied'
        )),

    ip_address INET,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(metadata) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==================================================
-- 3. WORKSPACE API IDEMPOTENCY
-- ==================================================

CREATE TABLE public.api_idempotency_keys (
    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    route TEXT NOT NULL
        CHECK (char_length(route) BETWEEN 1 AND 300),

    idempotency_key TEXT NOT NULL
        CHECK (
            char_length(idempotency_key)
            BETWEEN 1 AND 200
        ),

    request_hash TEXT NOT NULL
        CHECK (request_hash ~ '^[a-f0-9]{64}$'),

    status TEXT NOT NULL DEFAULT 'processing'
        CHECK (status IN (
            'processing', 'completed', 'failed'
        )),

    lock_token UUID,

    locked_until TIMESTAMPTZ,

    response_status INTEGER
        CHECK (response_status BETWEEN 200 AND 599),

    response_body JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    expires_at TIMESTAMPTZ NOT NULL
        DEFAULT (NOW() + INTERVAL '24 hours'),

    CHECK (expires_at > created_at),

    CHECK (
        (
            status = 'processing'
            AND lock_token IS NOT NULL
            AND locked_until IS NOT NULL
            AND completed_at IS NULL
            AND response_status IS NULL
            AND response_body IS NULL
        )
        OR
        (
            status IN ('completed', 'failed')
            AND lock_token IS NULL
            AND locked_until IS NULL
            AND completed_at IS NOT NULL
            AND response_status IS NOT NULL
        )
    ),

    PRIMARY KEY (
        workspace_id,
        user_id,
        route,
        idempotency_key
    )
);

-- ==================================================
-- 4. USER API IDEMPOTENCY
-- ==================================================

CREATE TABLE public.user_idempotency_keys (
    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    route TEXT NOT NULL
        CHECK (char_length(route) BETWEEN 1 AND 300),

    idempotency_key TEXT NOT NULL
        CHECK (
            char_length(idempotency_key)
            BETWEEN 1 AND 200
        ),

    request_hash TEXT NOT NULL
        CHECK (request_hash ~ '^[a-f0-9]{64}$'),

    status TEXT NOT NULL DEFAULT 'processing'
        CHECK (status IN (
            'processing', 'completed', 'failed'
        )),

    lock_token UUID,
    locked_until TIMESTAMPTZ,

    response_status INTEGER
        CHECK (response_status BETWEEN 200 AND 599),

    response_body JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    expires_at TIMESTAMPTZ NOT NULL
        DEFAULT (NOW() + INTERVAL '24 hours'),

    CHECK (expires_at > created_at),

    CHECK (
        (
            status = 'processing'
            AND lock_token IS NOT NULL
            AND locked_until IS NOT NULL
            AND completed_at IS NULL
            AND response_status IS NULL
            AND response_body IS NULL
        )
        OR
        (
            status IN ('completed', 'failed')
            AND lock_token IS NULL
            AND locked_until IS NULL
            AND completed_at IS NOT NULL
            AND response_status IS NOT NULL
        )
    ),

    PRIMARY KEY (
        user_id,
        route,
        idempotency_key
    )
);

-- ==================================================
-- 5. TRANSACTIONAL OUTBOX
-- ==================================================

CREATE TABLE public.transactional_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    event_type TEXT NOT NULL,
    aggregate_type TEXT NOT NULL,
    aggregate_id UUID NOT NULL,

    deduplication_key TEXT NOT NULL UNIQUE,

    payload JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(payload) = 'object'),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'processing',
            'published', 'failed', 'dead_letter'
        )),

    attempt_count INTEGER NOT NULL DEFAULT 0,

    max_attempts INTEGER NOT NULL DEFAULT 5
        CHECK (max_attempts BETWEEN 1 AND 10),

    lease_token UUID,
    lease_expires_at TIMESTAMPTZ,

    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (attempt_count BETWEEN 0 AND max_attempts),

    CHECK (
        (
            status = 'processing'
            AND lease_token IS NOT NULL
            AND lease_expires_at IS NOT NULL
        )
        OR
        (
            status <> 'processing'
            AND lease_token IS NULL
            AND lease_expires_at IS NULL
        )
    ),

    CHECK (
        (status = 'published')
        = (published_at IS NOT NULL)
    )
);

-- ==================================================
-- 6. SCENE LOCKED CHARACTERS
-- ==================================================

CREATE TABLE public.scene_locked_characters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    continuity_state_id UUID NOT NULL,
    character_id UUID NOT NULL,

    character_snapshot JSONB NOT NULL
        CHECK (jsonb_typeof(character_snapshot) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, continuity_state_id)
        REFERENCES public.scene_continuity_states(
            workspace_id, id
        )
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, character_id)
        REFERENCES public.characters(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (continuity_state_id, character_id)
);

-- ==================================================
-- 7. PROVIDER FUND LEDGER
-- ==================================================

CREATE TABLE public.provider_fund_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    fund_account_id UUID NOT NULL
        REFERENCES public.provider_fund_accounts(id)
        ON DELETE RESTRICT,

    workspace_id UUID
        REFERENCES public.workspaces(id)
        ON DELETE RESTRICT,

    fund_reservation_id UUID,

    entry_type TEXT NOT NULL
        CHECK (entry_type IN (
            'settled_funding',
            'reserve',
            'capture',
            'release',
            'provider_refund',
            'funding_reversal',
            'adjustment'
        )),

    funds_delta_minor BIGINT NOT NULL DEFAULT 0,
    reserved_delta_minor BIGINT NOT NULL DEFAULT 0,

    balance_after_minor BIGINT NOT NULL
        CHECK (balance_after_minor >= 0),

    reserved_after_minor BIGINT NOT NULL
        CHECK (reserved_after_minor >= 0),

    idempotency_key TEXT NOT NULL UNIQUE,

    source_reference TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, fund_reservation_id)
        REFERENCES public.provider_fund_reservations(
            workspace_id, id
        )
        ON DELETE RESTRICT,

    CHECK (
        fund_reservation_id IS NULL
        OR workspace_id IS NOT NULL
    ),

    CHECK (
        reserved_after_minor <= balance_after_minor
    ),

    CHECK (
        funds_delta_minor <> 0
        OR reserved_delta_minor <> 0
    )
);

-- ==================================================
-- 8. PERFORMANCE INDEXES
-- ==================================================

CREATE INDEX provider_webhooks_status_idx
    ON public.provider_webhook_events(
        status, received_at
    );

CREATE INDEX audit_workspace_idx
    ON public.audit_logs(
        workspace_id, created_at DESC
    );

CREATE INDEX audit_actor_idx
    ON public.audit_logs(
        actor_user_id, created_at DESC
    );

CREATE INDEX api_idempotency_expiry_idx
    ON public.api_idempotency_keys(expires_at);

CREATE INDEX user_idempotency_expiry_idx
    ON public.user_idempotency_keys(expires_at);

CREATE INDEX outbox_pending_idx
    ON public.transactional_outbox(
        available_at, created_at
    )
    WHERE status IN ('pending', 'failed');

CREATE INDEX outbox_lease_idx
    ON public.transactional_outbox(lease_expires_at)
    WHERE status = 'processing';

CREATE INDEX scene_locked_character_idx
    ON public.scene_locked_characters(
        workspace_id, character_id
    );

CREATE INDEX provider_fund_ledger_account_idx
    ON public.provider_fund_ledger_entries(
        fund_account_id, created_at DESC
    );

-- ==================================================
-- 9. FAIL-CLOSED ACCESS PROTECTION
-- ==================================================

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'provider_webhook_events',
        'audit_logs',
        'api_idempotency_keys',
        'user_idempotency_keys',
        'transactional_outbox',
        'scene_locked_characters',
        'provider_fund_ledger_entries'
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

        EXECUTE format(
            'REVOKE ALL ON TABLE public.%I FROM PUBLIC',
            table_name
        );
    END LOOP;
END;
$$;

REVOKE ALL ON SEQUENCE
    public.audit_logs_id_seq
FROM PUBLIC;

COMMIT;
