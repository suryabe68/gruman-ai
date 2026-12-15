BEGIN;

SET LOCAL search_path = pg_catalog, public;

-- 1. Automatic updated_at maintenance

CREATE FUNCTION public.fn_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_set_updated_at()
FROM PUBLIC;

DO $$
DECLARE
    target_table TEXT;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'users',
        'workspaces',
        'workspace_members',
        'provider_fund_accounts',
        'model_registry',
        'assets',
        'generation_jobs',
        'projects',
        'commercial_projects',
        'characters',
        'creative_memories',
        'project_scenes',
        'project_shots',
        'audio_timelines',
        'workflow_definitions'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER set_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION public.fn_set_updated_at()',
            target_table
        );
    END LOOP;
END;
$$;


-- 2. Validate audio track duration

CREATE FUNCTION public.fn_validate_audio_track_bounds()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    timeline_duration BIGINT;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
           OR NEW.timeline_id IS DISTINCT FROM OLD.timeline_id
        THEN
            RAISE EXCEPTION
                'Audio track cannot change its parent timeline'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    SELECT duration_ms
    INTO timeline_duration
    FROM public.audio_timelines
    WHERE workspace_id = NEW.workspace_id
      AND id = NEW.timeline_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Audio timeline unavailable'
            USING ERRCODE = '23503';
    END IF;

    IF NEW.start_ms < 0
       OR NEW.duration_ms <= 0
       OR NEW.start_ms > timeline_duration
       OR NEW.duration_ms >
          timeline_duration - NEW.start_ms
    THEN
        RAISE EXCEPTION
            'Audio track exceeds timeline duration'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_validate_audio_track_bounds()
FROM PUBLIC;

CREATE TRIGGER validate_audio_track_bounds
BEFORE INSERT OR UPDATE
ON public.audio_tracks
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_validate_audio_track_bounds();


-- 3. Prevent invalid timeline shortening

CREATE FUNCTION public.fn_validate_timeline_duration()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF NEW.duration_ms < OLD.duration_ms THEN

        IF EXISTS (
            SELECT 1
            FROM public.audio_tracks
            WHERE workspace_id = OLD.workspace_id
              AND timeline_id = OLD.id
              AND (
                  start_ms::numeric +
                  duration_ms::numeric
              ) > NEW.duration_ms::numeric
        ) THEN
            RAISE EXCEPTION
                'Timeline duration conflicts with existing tracks'
                USING ERRCODE = '23514';
        END IF;

    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_validate_timeline_duration()
FROM PUBLIC;

CREATE TRIGGER validate_timeline_duration
BEFORE UPDATE OF duration_ms
ON public.audio_timelines
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_validate_timeline_duration();


-- 4. Approved creative plan protection

CREATE FUNCTION public.fn_protect_approved_plan()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF OLD.status = 'approved'
       OR OLD.approved_at IS NOT NULL
    THEN
        RAISE EXCEPTION
            'Approved creative plan is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_protect_approved_plan()
FROM PUBLIC;

CREATE TRIGGER protect_approved_plan
BEFORE UPDATE OR DELETE
ON public.creative_plans
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_protect_approved_plan();


-- 5. Locked scene continuity protection

CREATE FUNCTION public.fn_protect_locked_scene()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF OLD.is_locked = TRUE THEN
        RAISE EXCEPTION
            'Locked scene continuity state is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_protect_locked_scene()
FROM PUBLIC;

CREATE TRIGGER protect_locked_scene
BEFORE UPDATE OR DELETE
ON public.scene_continuity_states
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_protect_locked_scene();


-- 6. OTP lifecycle integrity

ALTER TABLE public.otp_challenges
    ADD CONSTRAINT otp_consumption_time_valid
    CHECK (
        consumed_at IS NULL
        OR (
            consumed_at >= created_at
            AND consumed_at <= expires_at
        )
    );

ALTER TABLE public.otp_challenges
    ADD CONSTRAINT otp_email_length_valid
    CHECK (
        char_length(email) BETWEEN 3 AND 254
    );


-- 7. Session lifecycle integrity

ALTER TABLE public.user_sessions
    ADD CONSTRAINT session_revocation_time_valid
    CHECK (
        revoked_at IS NULL
        OR revoked_at >= created_at
    );

ALTER TABLE public.user_sessions
    ADD CONSTRAINT session_last_seen_valid
    CHECK (
        last_seen_at >= created_at
        AND last_seen_at <= absolute_expires_at
    );


-- 8. Generation lifecycle integrity

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_start_time_valid
    CHECK (
        started_at IS NULL
        OR started_at >= created_at
    );

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_completion_time_valid
    CHECK (
        completed_at IS NULL
        OR (
            completed_at >= created_at
            AND (
                started_at IS NULL
                OR completed_at >= started_at
            )
        )
    );

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_running_attempt_valid
    CHECK (
        status <> 'running'
        OR (
            attempt_count > 0
            AND started_at IS NOT NULL
            AND heartbeat_at >= started_at
        )
    );

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_completed_start_required
    CHECK (
        status <> 'completed'
        OR started_at IS NOT NULL
    );


-- 9. Webhook lifecycle integrity

ALTER TABLE public.provider_webhook_events
    ADD CONSTRAINT webhook_verification_time_valid
    CHECK (
        verified_at IS NULL
        OR verified_at >= received_at
    );

ALTER TABLE public.provider_webhook_events
    ADD CONSTRAINT webhook_processing_time_valid
    CHECK (
        processed_at IS NULL
        OR (
            verified_at IS NOT NULL
            AND processed_at >= verified_at
        )
    );


-- 10. Preserve fail-closed runtime permissions

REVOKE ALL PRIVILEGES
ON ALL FUNCTIONS IN SCHEMA public
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor;

COMMIT;
