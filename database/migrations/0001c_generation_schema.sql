BEGIN;

-- AI model registry

CREATE TABLE public.model_registry (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    model_code TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    provider_code TEXT NOT NULL,
    provider_model_id TEXT NOT NULL,

    modality TEXT NOT NULL CHECK (modality IN (
        't2i', 'i2i', 't2v', 'i2v', 'v2v',
        't2a', 'a2i', 'a2v', 'v2a', 'i2a',
        'stt', 'tts', 'dubbing', 'translation',
        'lip_sync', 'upscale', 'llm_reasoning',
        'background_removal', 'object_removal'
    )),

    credit_cost BIGINT NOT NULL
        CHECK (credit_cost > 0),

    max_provider_cost_minor BIGINT NOT NULL
        CHECK (max_provider_cost_minor > 0),

    cost_currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (cost_currency ~ '^[A-Z]{3}$'),

    pricing_version INTEGER NOT NULL DEFAULT 1
        CHECK (pricing_version > 0),

    capabilities JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(capabilities) = 'object'),

    parameter_schema JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(parameter_schema) = 'object'),

    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (provider_code, provider_model_id, modality)
);

-- Private asset storage

CREATE TABLE public.assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    title TEXT NOT NULL
        CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),

    handle TEXT,

    media_type TEXT NOT NULL
        CHECK (media_type IN ('image', 'video', 'audio', 'document')),

    category TEXT NOT NULL DEFAULT 'creations'
        CHECK (category IN (
            'creations', 'references', 'starter', 'uploads'
        )),

    storage_provider TEXT NOT NULL
        CHECK (storage_provider IN ('r2', 's3', 'local')),

    storage_bucket TEXT NOT NULL,
    storage_key TEXT NOT NULL,

    mime_type TEXT NOT NULL,

    size_bytes BIGINT
        CHECK (size_bytes > 0),

    checksum_sha256 TEXT
        CHECK (checksum_sha256 ~ '^[a-f0-9]{64}$'),

    width INTEGER CHECK (width > 0),
    height INTEGER CHECK (height > 0),
    duration_ms BIGINT CHECK (duration_ms > 0),

    status TEXT NOT NULL DEFAULT 'pending_upload'
        CHECK (status IN (
            'pending_upload', 'validating', 'ready',
            'quarantined', 'failed', 'deleted'
        )),

    is_starred BOOLEAN NOT NULL DEFAULT FALSE,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(metadata) = 'object'),

    verified_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        handle IS NULL
        OR handle ~ '^[a-z0-9][a-z0-9_-]{0,99}$'
    ),

    CHECK (
        status <> 'ready'
        OR (
            verified_at IS NOT NULL
            AND checksum_sha256 IS NOT NULL
            AND size_bytes IS NOT NULL
        )
    ),

    CHECK (
        (status = 'deleted') = (deleted_at IS NOT NULL)
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, handle),
    UNIQUE (storage_provider, storage_bucket, storage_key)
);

-- Generation job queue

CREATE TABLE public.generation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    model_id UUID NOT NULL
        REFERENCES public.model_registry(id) ON DELETE RESTRICT,

    credit_reservation_id UUID,
    fund_reservation_id UUID,

    execution_mode TEXT NOT NULL DEFAULT 'mock'
        CHECK (execution_mode IN ('mock', 'live')),

    prompt TEXT NOT NULL
        CHECK (char_length(btrim(prompt)) BETWEEN 1 AND 20000),

    negative_prompt TEXT
        CHECK (char_length(negative_prompt) <= 10000),

    parameters JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(parameters) = 'object'),

    pricing_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(pricing_snapshot) = 'object'),

    quoted_credits BIGINT NOT NULL DEFAULT 0
        CHECK (quoted_credits >= 0),

    quoted_provider_cost_minor BIGINT NOT NULL DEFAULT 0
        CHECK (quoted_provider_cost_minor >= 0),

    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN (
            'queued', 'running', 'retry_wait',
            'completed', 'failed', 'cancelled',
            'dead_letter'
        )),

    progress INTEGER NOT NULL DEFAULT 0
        CHECK (progress BETWEEN 0 AND 100),

    priority INTEGER NOT NULL DEFAULT 0
        CHECK (priority BETWEEN 0 AND 100),

    attempt_count INTEGER NOT NULL DEFAULT 0,

    max_attempts INTEGER NOT NULL DEFAULT 3
        CHECK (max_attempts BETWEEN 1 AND 5),

    active_lease_token UUID,
    leased_by TEXT,
    lease_expires_at TIMESTAMPTZ,
    heartbeat_at TIMESTAMPTZ,

    idempotency_key TEXT NOT NULL,

    error_code TEXT,

    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, credit_reservation_id)
        REFERENCES public.credit_reservations(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, fund_reservation_id)
        REFERENCES public.provider_fund_reservations(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        execution_mode <> 'live'
        OR (
            credit_reservation_id IS NOT NULL
            AND fund_reservation_id IS NOT NULL
            AND quoted_credits > 0
            AND quoted_provider_cost_minor > 0
        )
    ),

    CHECK (attempt_count BETWEEN 0 AND max_attempts),

    CHECK (
        (
            status = 'running'
            AND active_lease_token IS NOT NULL
            AND leased_by IS NOT NULL
            AND lease_expires_at IS NOT NULL
            AND heartbeat_at IS NOT NULL
        )
        OR
        (
            status <> 'running'
            AND active_lease_token IS NULL
            AND leased_by IS NULL
            AND lease_expires_at IS NULL
            AND heartbeat_at IS NULL
        )
    ),

    CHECK (
        (status IN (
            'completed', 'failed', 'cancelled', 'dead_letter'
        )) = (completed_at IS NOT NULL)
    ),

    CHECK (status <> 'completed' OR progress = 100),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key),
    UNIQUE (workspace_id, credit_reservation_id),
    UNIQUE (workspace_id, fund_reservation_id)
);

-- Provider execution attempts

CREATE TABLE public.job_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    job_id UUID NOT NULL,

    attempt_number INTEGER NOT NULL
        CHECK (attempt_number BETWEEN 1 AND 5),

    lease_token UUID NOT NULL,

    provider_code TEXT NOT NULL,
    provider_request_id TEXT,
    provider_idempotency_key TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'started'
        CHECK (status IN (
            'started', 'submitted', 'succeeded',
            'failed', 'timed_out', 'unknown'
        )),

    actual_cost_minor BIGINT
        CHECK (actual_cost_minor >= 0),

    cost_currency TEXT NOT NULL DEFAULT 'INR'
        CHECK (cost_currency ~ '^[A-Z]{3}$'),

    error_code TEXT,

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,

    FOREIGN KEY (workspace_id, job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        finished_at IS NULL
        OR finished_at >= started_at
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (job_id, attempt_number),
    UNIQUE (provider_code, provider_request_id),
    UNIQUE (provider_code, provider_idempotency_key)
);

-- Job asset references

CREATE TABLE public.job_asset_references (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    job_id UUID NOT NULL,
    asset_id UUID NOT NULL,

    reference_role TEXT NOT NULL
        CHECK (reference_role IN (
            'input', 'start_frame', 'end_frame',
            'character', 'product', 'style',
            'audio', 'mask', 'output'
        )),

    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (job_id, asset_id, reference_role)
);

-- Durable generation event stream

CREATE TABLE public.job_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    workspace_id UUID NOT NULL,
    job_id UUID NOT NULL,

    event_type TEXT NOT NULL
        CHECK (event_type IN (
            'queued', 'started', 'progress',
            'retry_scheduled', 'completed',
            'failed', 'cancelled', 'dead_letter'
        )),

    payload JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(payload) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT
);

-- Dead letter queue

CREATE TABLE public.dead_letter_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    job_id UUID NOT NULL,

    failure_code TEXT NOT NULL,

    recovery_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (recovery_status IN (
            'pending', 'reviewing', 'resolved', 'discarded'
        )),

    reviewed_by UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, job_id)
);

-- Performance indexes

CREATE INDEX model_registry_enabled_idx
    ON public.model_registry(modality)
    WHERE is_enabled = TRUE;

CREATE INDEX assets_workspace_created_idx
    ON public.assets(workspace_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX assets_workspace_status_idx
    ON public.assets(workspace_id, status);

CREATE INDEX generation_jobs_queue_idx
    ON public.generation_jobs(
        priority DESC, available_at, created_at
    )
    WHERE status IN ('queued', 'retry_wait');

CREATE INDEX generation_jobs_lease_idx
    ON public.generation_jobs(lease_expires_at)
    WHERE status = 'running';

CREATE INDEX generation_jobs_workspace_idx
    ON public.generation_jobs(workspace_id, created_at DESC);

CREATE INDEX job_attempts_job_idx
    ON public.job_attempts(workspace_id, job_id);

CREATE INDEX job_asset_references_asset_idx
    ON public.job_asset_references(workspace_id, asset_id);

CREATE INDEX job_events_stream_idx
    ON public.job_events(workspace_id, job_id, id);

CREATE INDEX dead_letter_recovery_idx
    ON public.dead_letter_jobs(recovery_status, created_at);

-- Fail-closed tenant isolation

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'assets',
        'generation_jobs',
        'job_attempts',
        'job_asset_references',
        'job_events',
        'dead_letter_jobs'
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

-- No runtime table permissions granted yet

REVOKE ALL ON TABLE
    public.model_registry,
    public.assets,
    public.generation_jobs,
    public.job_attempts,
    public.job_asset_references,
    public.job_events,
    public.dead_letter_jobs
FROM PUBLIC;

REVOKE ALL ON SEQUENCE
    public.job_events_id_seq
FROM PUBLIC;

COMMIT;
