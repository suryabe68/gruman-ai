BEGIN;

-- Creative projects

CREATE TABLE public.projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    name TEXT NOT NULL
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),

    description TEXT
        CHECK (char_length(description) <= 10000),

    project_type TEXT NOT NULL DEFAULT 'creative'
        CHECK (project_type IN (
            'creative', 'commercial', 'storyboard',
            'campaign', 'workflow'
        )),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'active', 'completed', 'archived', 'deleted'
        )),

    settings JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(settings) = 'object'),

    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        (status = 'deleted') = (deleted_at IS NOT NULL)
    ),

    UNIQUE (workspace_id, id)
);

-- Commercial Studio

CREATE TABLE public.commercial_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,

    commercial_type TEXT NOT NULL
        CHECK (commercial_type IN (
            'product_photography',
            'product_video',
            'product_advertisement',
            'social_media_ad',
            'ugc',
            'idea_to_image',
            'idea_to_video'
        )),

    product_name TEXT NOT NULL
        CHECK (char_length(btrim(product_name))
            BETWEEN 1 AND 200),

    brand_name TEXT
        CHECK (char_length(brand_name) <= 200),

    product_description TEXT
        CHECK (char_length(product_description) <= 10000),

    target_audience TEXT
        CHECK (char_length(target_audience) <= 5000),

    brand_guidelines JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(brand_guidelines) = 'object'),

    preserve_logo BOOLEAN NOT NULL DEFAULT TRUE,
    preserve_product_shape BOOLEAN NOT NULL DEFAULT TRUE,
    preserve_product_colors BOOLEAN NOT NULL DEFAULT TRUE,
    preserve_packaging BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, project_id)
        REFERENCES public.projects(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, project_id)
);

-- Commercial product reference assets

CREATE TABLE public.commercial_product_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    commercial_project_id UUID NOT NULL,
    asset_id UUID NOT NULL,

    reference_type TEXT NOT NULL
        CHECK (reference_type IN (
            'product_front',
            'product_back',
            'product_side',
            'packaging',
            'logo',
            'brand_reference',
            'style_reference'
        )),

    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, commercial_project_id)
        REFERENCES public.commercial_projects(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (
        commercial_project_id,
        asset_id,
        reference_type
    )
);

-- Voice consent records
-- Consent is never automatically verified.

CREATE TABLE public.voice_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    requested_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    subject_reference TEXT NOT NULL
        CHECK (char_length(btrim(subject_reference))
            BETWEEN 1 AND 200),

    evidence_asset_id UUID NOT NULL,

    consent_scope TEXT NOT NULL
        CHECK (consent_scope IN (
            'voice_cloning',
            'voice_conversion',
            'dubbing'
        )),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'verified', 'rejected', 'revoked'
        )),

    verified_by UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    verified_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, evidence_asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        status <> 'verified'
        OR (
            verified_by IS NOT NULL
            AND verified_at IS NOT NULL
            AND revoked_at IS NULL
        )
    ),

    CHECK (
        verified_by IS NULL
        OR verified_by <> requested_by
    ),

    CHECK (
        (status = 'revoked') = (revoked_at IS NOT NULL)
    ),

    CHECK (
        verified_at IS NULL
        OR verified_at >= created_at
    ),

    CHECK (
        revoked_at IS NULL
        OR revoked_at >= created_at
    ),

    CHECK (
        expires_at IS NULL
        OR expires_at > created_at
    ),

    UNIQUE (workspace_id, id)
);

-- Voice consent event history

CREATE TABLE public.voice_consent_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    consent_id UUID NOT NULL,

    actor_user_id UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    event_type TEXT NOT NULL
        CHECK (event_type IN (
            'requested',
            'verified',
            'rejected',
            'revoked',
            'expired'
        )),

    reason TEXT
        CHECK (char_length(reason) <= 5000),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, consent_id)
        REFERENCES public.voice_consents(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id)
);

-- Character identity foundation

CREATE TABLE public.characters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    name TEXT NOT NULL
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),

    handle TEXT NOT NULL
        CHECK (handle ~ '^[a-z0-9][a-z0-9_-]{0,99}$'),

    character_type TEXT NOT NULL DEFAULT 'fictional'
        CHECK (character_type IN (
            'fictional',
            'real_person',
            'brand_mascot'
        )),

    description TEXT
        CHECK (char_length(description) <= 10000),

    traits JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(traits) = 'object'),

    voice_consent_id UUID,

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'active', 'archived', 'deleted'
        )),

    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, voice_consent_id)
        REFERENCES public.voice_consents(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        (status = 'deleted') = (deleted_at IS NOT NULL)
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, handle)
);

-- Character reference images

CREATE TABLE public.character_reference_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    character_id UUID NOT NULL,
    asset_id UUID NOT NULL,

    reference_angle TEXT NOT NULL DEFAULT 'other'
        CHECK (reference_angle IN (
            'front', 'left', 'right', 'back',
            'three_quarter', 'full_body', 'other'
        )),

    sort_order INTEGER NOT NULL DEFAULT 0
        CHECK (sort_order >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, character_id)
        REFERENCES public.characters(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (character_id, asset_id)
);

-- Character references used by generation jobs

CREATE TABLE public.job_character_references (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    job_id UUID NOT NULL,
    character_id UUID NOT NULL,

    character_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(character_snapshot) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, character_id)
        REFERENCES public.characters(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (job_id, character_id)
);

-- Connect generation jobs to creative projects

ALTER TABLE public.generation_jobs
    ADD COLUMN project_id UUID;

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_project_workspace_fk
    FOREIGN KEY (workspace_id, project_id)
    REFERENCES public.projects(workspace_id, id)
    ON DELETE SET NULL (project_id);

-- Performance indexes

CREATE INDEX projects_workspace_idx
    ON public.projects(workspace_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX commercial_assets_asset_idx
    ON public.commercial_product_assets(
        workspace_id, asset_id
    );

CREATE INDEX voice_consents_status_idx
    ON public.voice_consents(workspace_id, status);

CREATE INDEX voice_consents_expiry_idx
    ON public.voice_consents(expires_at)
    WHERE status = 'verified';

CREATE INDEX voice_consent_events_history_idx
    ON public.voice_consent_events(
        workspace_id, consent_id, created_at
    );

CREATE INDEX characters_workspace_idx
    ON public.characters(workspace_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX character_assets_asset_idx
    ON public.character_reference_assets(
        workspace_id, asset_id
    );

CREATE INDEX job_characters_character_idx
    ON public.job_character_references(
        workspace_id, character_id
    );

CREATE INDEX generation_jobs_project_idx
    ON public.generation_jobs(workspace_id, project_id);

-- Fail-closed tenant protection

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'projects',
        'commercial_projects',
        'commercial_product_assets',
        'voice_consents',
        'voice_consent_events',
        'characters',
        'character_reference_assets',
        'job_character_references'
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

COMMIT;
