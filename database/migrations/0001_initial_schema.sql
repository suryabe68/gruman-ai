BEGIN;

-- GRUMAN AI
-- Stage 9 / Phase 1 / Step 1.7
-- Batch 1: Identity and Workspace Foundation

CREATE TABLE public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    avatar_asset_id UUID,
    email_verified_at TIMESTAMPTZ,
    free_image_samples_remaining INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT users_email_normalized
        CHECK (email = lower(btrim(email))),

    CONSTRAINT users_email_length
        CHECK (char_length(email) BETWEEN 3 AND 254),

    CONSTRAINT users_name_length
        CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 200),

    CONSTRAINT users_free_samples_valid
        CHECK (free_image_samples_remaining BETWEEN 0 AND 1),

    CONSTRAINT users_status_valid
        CHECK (status IN ('active', 'suspended', 'deleted')),

    CONSTRAINT users_deletion_valid
        CHECK ((status = 'deleted') = (deleted_at IS NOT NULL))
);

CREATE TABLE public.user_credentials (
    user_id UUID PRIMARY KEY
        REFERENCES public.users(id) ON DELETE CASCADE,

    password_hash TEXT NOT NULL,

    password_updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

    CONSTRAINT credentials_password_hash_valid
        CHECK (password_hash LIKE '$argon2id$%')
);

CREATE TABLE public.user_oauth_identities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,

    provider TEXT NOT NULL,
    provider_subject TEXT NOT NULL,
    provider_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT oauth_provider_valid
        CHECK (provider IN ('google')),

    CONSTRAINT oauth_subject_valid
        CHECK (char_length(provider_subject) > 0),

    UNIQUE (provider, provider_subject),
    UNIQUE (user_id, provider)
);

CREATE TABLE public.workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    owner_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,

    credit_balance BIGINT NOT NULL DEFAULT 0,
    reserved_credits BIGINT NOT NULL DEFAULT 0,

    plan_tier TEXT NOT NULL DEFAULT 'free',

    settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,

    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT workspace_name_valid
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),

    CONSTRAINT workspace_slug_valid
        CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,99}$'),

    CONSTRAINT workspace_balance_valid
        CHECK (credit_balance >= 0),

    CONSTRAINT workspace_reserved_valid
        CHECK (reserved_credits >= 0),

    CONSTRAINT workspace_credit_integrity
        CHECK (reserved_credits <= credit_balance),

    CONSTRAINT workspace_settings_valid
        CHECK (jsonb_typeof(settings_json) = 'object')
);

CREATE TABLE public.workspace_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    role TEXT NOT NULL DEFAULT 'viewer',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT workspace_member_role_valid
        CHECK (role IN ('owner', 'editor', 'viewer')),

    UNIQUE (workspace_id, user_id),
    UNIQUE (workspace_id, id)
);

CREATE UNIQUE INDEX workspace_single_owner_idx
    ON public.workspace_members(workspace_id)
    WHERE role = 'owner';

CREATE TABLE public.user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,

    active_workspace_id UUID,

    session_token_hash TEXT NOT NULL UNIQUE,

    ip_address INET,
    user_agent TEXT,

    expires_at TIMESTAMPTZ NOT NULL,
    absolute_expires_at TIMESTAMPTZ NOT NULL,

    revoked_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT session_workspace_membership_fk
        FOREIGN KEY (active_workspace_id, user_id)
        REFERENCES public.workspace_members(workspace_id, user_id)
        ON DELETE SET NULL (active_workspace_id),

    CONSTRAINT session_token_hash_valid
        CHECK (session_token_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT session_expiry_valid
        CHECK (expires_at > created_at),

    CONSTRAINT session_absolute_expiry_valid
        CHECK (
            absolute_expires_at >= expires_at
            AND absolute_expires_at <=
                created_at + INTERVAL '30 days'
        )
);

CREATE TABLE public.otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,

    attempt_count INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,

    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT otp_email_normalized
        CHECK (email = lower(btrim(email))),

    CONSTRAINT otp_purpose_valid
        CHECK (purpose IN (
            'login',
            'registration',
            'email_verification',
            'password_reset'
        )),

    CONSTRAINT otp_hash_valid
        CHECK (code_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT otp_attempts_valid
        CHECK (
            max_attempts BETWEEN 1 AND 5
            AND attempt_count BETWEEN 0 AND max_attempts
        ),

    CONSTRAINT otp_expiry_valid
        CHECK (
            expires_at > created_at
            AND expires_at <=
                created_at + INTERVAL '10 minutes'
        )
);

-- Performance indexes

CREATE INDEX workspaces_owner_idx
    ON public.workspaces(owner_id);

CREATE INDEX workspace_members_user_idx
    ON public.workspace_members(user_id);

CREATE INDEX user_sessions_user_idx
    ON public.user_sessions(user_id);

CREATE INDEX user_sessions_expiry_idx
    ON public.user_sessions(expires_at)
    WHERE revoked_at IS NULL;

CREATE INDEX otp_email_purpose_idx
    ON public.otp_challenges(email, purpose, created_at DESC);

CREATE INDEX otp_expiry_idx
    ON public.otp_challenges(expires_at);

-- Fail-closed tenant protection.
-- Access policies will be added in Step 1.8.

ALTER TABLE public.workspaces
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.workspaces
    FORCE ROW LEVEL SECURITY;

ALTER TABLE public.workspace_members
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.workspace_members
    FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
    public.users,
    public.user_credentials,
    public.user_oauth_identities,
    public.user_sessions,
    public.otp_challenges,
    public.workspaces,
    public.workspace_members
FROM PUBLIC;

COMMIT;
