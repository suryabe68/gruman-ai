BEGIN;

-- ==================================================
-- 1. CREATIVE MEMORY
-- ==================================================

CREATE TABLE public.creative_memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    project_id UUID,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    title TEXT NOT NULL
        CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),

    memory_type TEXT NOT NULL CHECK (memory_type IN (
        'brand', 'style', 'character',
        'camera', 'lighting', 'negative_rule', 'custom'
    )),

    content TEXT NOT NULL
        CHECK (char_length(btrim(content)) BETWEEN 1 AND 20000),

    priority INTEGER NOT NULL DEFAULT 0
        CHECK (priority BETWEEN 0 AND 100),

    is_active BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, project_id)
        REFERENCES public.projects(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id)
);

CREATE TABLE public.job_applied_memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    job_id UUID NOT NULL,
    memory_id UUID NOT NULL,

    memory_snapshot JSONB NOT NULL
        CHECK (jsonb_typeof(memory_snapshot) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, memory_id)
        REFERENCES public.creative_memories(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (job_id, memory_id)
);

-- ==================================================
-- 2. CREATIVE DIRECTOR & STORYBOARD
-- ==================================================

CREATE TABLE public.creative_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    version_number INTEGER NOT NULL DEFAULT 1
        CHECK (version_number > 0),

    brief TEXT NOT NULL
        CHECK (char_length(btrim(brief)) BETWEEN 1 AND 30000),

    plan_json JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(plan_json) = 'object'),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'review', 'approved', 'archived'
        )),

    approved_by UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    approved_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, project_id)
        REFERENCES public.projects(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        status <> 'approved'
        OR (
            approved_by IS NOT NULL
            AND approved_at IS NOT NULL
        )
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (project_id, version_number)
);

CREATE TABLE public.project_scenes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,

    scene_number INTEGER NOT NULL
        CHECK (scene_number > 0),

    title TEXT NOT NULL
        CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),

    description TEXT
        CHECK (char_length(description) <= 20000),

    duration_ms BIGINT
        CHECK (duration_ms > 0),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'approved', 'generating',
            'completed', 'failed'
        )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, project_id)
        REFERENCES public.projects(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, project_id, id),
    UNIQUE (project_id, scene_number)
);

CREATE TABLE public.scene_continuity_states (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    scene_id UUID NOT NULL,

    version_number INTEGER NOT NULL DEFAULT 1
        CHECK (version_number > 0),

    last_frame_asset_id UUID,

    continuity_json JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(continuity_json) = 'object'),

    is_locked BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, scene_id)
        REFERENCES public.project_scenes(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, last_frame_asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (scene_id, version_number)
);

CREATE TABLE public.project_shots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    scene_id UUID NOT NULL,

    shot_number INTEGER NOT NULL
        CHECK (shot_number > 0),

    visual_prompt TEXT NOT NULL
        CHECK (char_length(btrim(visual_prompt))
            BETWEEN 1 AND 20000),

    dialogue TEXT
        CHECK (char_length(dialogue) <= 10000),

    dialogue_language TEXT,

    camera_settings JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(camera_settings) = 'object'),

    lighting_settings JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(lighting_settings) = 'object'),

    duration_ms BIGINT CHECK (duration_ms > 0),

    start_frame_asset_id UUID,
    end_frame_asset_id UUID,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, scene_id)
        REFERENCES public.project_scenes(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, start_frame_asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, end_frame_asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        dialogue IS NULL
        OR dialogue_language IS NOT NULL
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (scene_id, shot_number)
);

-- ==================================================
-- 3. MULTI-MODEL ARENA
-- ==================================================

CREATE TABLE public.arena_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    prompt TEXT NOT NULL
        CHECK (char_length(btrim(prompt)) BETWEEN 1 AND 20000),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'queued', 'running', 'completed',
            'partially_completed', 'failed', 'cancelled'
        )),

    model_count INTEGER NOT NULL
        CHECK (model_count BETWEEN 2 AND 4),

    idempotency_key TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key)
);

CREATE TABLE public.arena_run_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    arena_run_id UUID NOT NULL,

    model_id UUID NOT NULL
        REFERENCES public.model_registry(id) ON DELETE RESTRICT,

    generation_job_id UUID,

    position INTEGER NOT NULL
        CHECK (position BETWEEN 1 AND 4),

    is_selected BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, arena_run_id)
        REFERENCES public.arena_runs(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, generation_job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (arena_run_id, position),
    UNIQUE (arena_run_id, model_id),
    UNIQUE (workspace_id, generation_job_id)
);

CREATE UNIQUE INDEX arena_single_selection_idx
    ON public.arena_run_items(arena_run_id)
    WHERE is_selected = TRUE;

-- ==================================================
-- 4. AUDIO TIMELINE
-- ==================================================

CREATE TABLE public.audio_timelines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,

    title TEXT NOT NULL
        CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),

    duration_ms BIGINT NOT NULL
        CHECK (duration_ms > 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, project_id)
        REFERENCES public.projects(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id)
);

CREATE TABLE public.audio_tracks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    timeline_id UUID NOT NULL,
    asset_id UUID NOT NULL,

    track_type TEXT NOT NULL
        CHECK (track_type IN (
            'dialogue', 'voiceover', 'foley',
            'ambience', 'background_music'
        )),

    start_ms BIGINT NOT NULL DEFAULT 0
        CHECK (start_ms >= 0),

    duration_ms BIGINT NOT NULL
        CHECK (duration_ms > 0),

    volume_percent INTEGER NOT NULL DEFAULT 100
        CHECK (volume_percent BETWEEN 0 AND 100),

    is_muted BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, timeline_id)
        REFERENCES public.audio_timelines(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id)
);

-- ==================================================
-- 5. UNIVERSAL LOCALIZATION
-- ==================================================

CREATE TABLE public.localization_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    source_asset_id UUID NOT NULL,
    voice_consent_id UUID,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    source_language TEXT NOT NULL,
    target_language TEXT NOT NULL,

    localization_type TEXT NOT NULL
        CHECK (localization_type IN (
            'subtitles', 'translation', 'dubbing', 'lip_sync'
        )),

    uses_cloned_voice BOOLEAN NOT NULL DEFAULT FALSE,

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'queued', 'running',
            'completed', 'failed', 'cancelled'
        )),

    idempotency_key TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, source_asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, voice_consent_id)
        REFERENCES public.voice_consents(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        uses_cloned_voice = FALSE
        OR voice_consent_id IS NOT NULL
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key)
);

CREATE TABLE public.localization_outputs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    localization_job_id UUID NOT NULL,
    asset_id UUID NOT NULL,

    output_type TEXT NOT NULL
        CHECK (output_type IN (
            'subtitle', 'audio', 'video', 'transcript'
        )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, localization_job_id)
        REFERENCES public.localization_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, asset_id)
        REFERENCES public.assets(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (localization_job_id, asset_id, output_type)
);

-- ==================================================
-- 6. CAMPAIGN GENERATOR
-- ==================================================

CREATE TABLE public.campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    project_id UUID NOT NULL,

    name TEXT NOT NULL
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),

    brief TEXT NOT NULL
        CHECK (char_length(btrim(brief)) BETWEEN 1 AND 30000),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'approved', 'running',
            'completed', 'failed', 'cancelled'
        )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, project_id)
        REFERENCES public.projects(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id)
);

CREATE TABLE public.campaign_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    campaign_id UUID NOT NULL,

    generation_job_id UUID,

    platform TEXT NOT NULL
        CHECK (platform IN (
            'youtube', 'youtube_shorts',
            'instagram', 'facebook',
            'tiktok', 'linkedin', 'custom'
        )),

    aspect_ratio TEXT NOT NULL
        CHECK (aspect_ratio IN (
            '16:9', '9:16', '1:1', '4:5'
        )),

    prompt TEXT NOT NULL
        CHECK (char_length(btrim(prompt)) BETWEEN 1 AND 20000),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'approved', 'generating',
            'completed', 'failed', 'cancelled'
        )),

    approved_by UUID
        REFERENCES public.users(id) ON DELETE RESTRICT,

    approved_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, campaign_id)
        REFERENCES public.campaigns(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, generation_job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        status NOT IN ('approved', 'generating', 'completed')
        OR (
            approved_by IS NOT NULL
            AND approved_at IS NOT NULL
        )
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, generation_job_id)
);

-- ==================================================
-- 7. VISUAL WORKFLOW BUILDER
-- ==================================================

CREATE TABLE public.workflow_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL
        REFERENCES public.workspaces(id) ON DELETE RESTRICT,

    created_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    name TEXT NOT NULL
        CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),

    description TEXT
        CHECK (char_length(description) <= 10000),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'active', 'archived'
        )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (workspace_id, id)
);

CREATE TABLE public.workflow_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    workflow_id UUID NOT NULL,

    version_number INTEGER NOT NULL
        CHECK (version_number > 0),

    graph_json JSONB NOT NULL
        CHECK (jsonb_typeof(graph_json) = 'object'),

    graph_hash TEXT NOT NULL
        CHECK (graph_hash ~ '^[a-f0-9]{64}$'),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),

    published_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, workflow_id)
        REFERENCES public.workflow_definitions(workspace_id, id)
        ON DELETE RESTRICT,

    CHECK (
        status <> 'published'
        OR published_at IS NOT NULL
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, workflow_id, id),
    UNIQUE (workflow_id, version_number)
);

CREATE TABLE public.workflow_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    workflow_id UUID NOT NULL,
    workflow_version_id UUID NOT NULL,

    requested_by UUID NOT NULL
        REFERENCES public.users(id) ON DELETE RESTRICT,

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN (
            'draft', 'queued', 'running',
            'completed', 'failed', 'cancelled'
        )),

    input_json JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(input_json) = 'object'),

    idempotency_key TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    FOREIGN KEY (workspace_id, workflow_id)
        REFERENCES public.workflow_definitions(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (
        workspace_id, workflow_id, workflow_version_id
    )
        REFERENCES public.workflow_versions(
            workspace_id, workflow_id, id
        )
        ON DELETE RESTRICT,

    CHECK (
        (status IN ('completed', 'failed', 'cancelled'))
        = (completed_at IS NOT NULL)
    ),

    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, idempotency_key)
);

CREATE TABLE public.workflow_node_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workspace_id UUID NOT NULL,
    execution_id UUID NOT NULL,

    node_key TEXT NOT NULL
        CHECK (char_length(btrim(node_key)) BETWEEN 1 AND 200),

    generation_job_id UUID,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN (
            'pending', 'running', 'completed',
            'failed', 'skipped', 'cancelled'
        )),

    output_json JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(output_json) = 'object'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (workspace_id, execution_id)
        REFERENCES public.workflow_executions(workspace_id, id)
        ON DELETE RESTRICT,

    FOREIGN KEY (workspace_id, generation_job_id)
        REFERENCES public.generation_jobs(workspace_id, id)
        ON DELETE RESTRICT,

    UNIQUE (workspace_id, id),
    UNIQUE (execution_id, node_key),
    UNIQUE (workspace_id, generation_job_id)
);

-- ==================================================
-- 8. PERFORMANCE INDEXES
-- ==================================================

CREATE INDEX creative_memories_project_idx
    ON public.creative_memories(workspace_id, project_id)
    WHERE is_active = TRUE;

CREATE INDEX applied_memories_memory_idx
    ON public.job_applied_memories(workspace_id, memory_id);

CREATE INDEX arena_items_job_idx
    ON public.arena_run_items(workspace_id, generation_job_id);

CREATE INDEX audio_tracks_timeline_idx
    ON public.audio_tracks(workspace_id, timeline_id);

CREATE INDEX audio_tracks_asset_idx
    ON public.audio_tracks(workspace_id, asset_id);

CREATE INDEX localization_jobs_workspace_idx
    ON public.localization_jobs(workspace_id, created_at DESC);

CREATE INDEX localization_outputs_asset_idx
    ON public.localization_outputs(workspace_id, asset_id);

CREATE INDEX campaign_variants_campaign_idx
    ON public.campaign_variants(workspace_id, campaign_id);

CREATE INDEX workflow_executions_workspace_idx
    ON public.workflow_executions(workspace_id, created_at DESC);

CREATE INDEX workflow_nodes_execution_idx
    ON public.workflow_node_runs(workspace_id, execution_id);

-- ==================================================
-- 9. FAIL-CLOSED ROW LEVEL SECURITY
-- ==================================================

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'creative_memories',
        'job_applied_memories',
        'creative_plans',
        'project_scenes',
        'scene_continuity_states',
        'project_shots',
        'arena_runs',
        'arena_run_items',
        'audio_timelines',
        'audio_tracks',
        'localization_jobs',
        'localization_outputs',
        'campaigns',
        'campaign_variants',
        'workflow_definitions',
        'workflow_versions',
        'workflow_executions',
        'workflow_node_runs'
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
