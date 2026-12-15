BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.otp_challenges
    ADD COLUMN invalidated_at TIMESTAMPTZ,
    ADD COLUMN invalidation_reason TEXT;

ALTER TABLE public.otp_challenges
    ADD CONSTRAINT otp_invalidation_consistency
    CHECK (
        (
            invalidated_at IS NULL
            AND invalidation_reason IS NULL
        )
        OR
        (
            invalidated_at IS NOT NULL
            AND invalidation_reason IS NOT NULL
            AND invalidation_reason IN (
                'superseded',
                'attempts_exhausted',
                'cancelled'
            )
        )
    );

ALTER TABLE public.otp_challenges
    ADD CONSTRAINT otp_invalidation_timestamp
    CHECK (
        invalidated_at IS NULL
        OR invalidated_at >= created_at
    );

ALTER TABLE public.otp_challenges
    ADD CONSTRAINT otp_terminal_state_exclusive
    CHECK (
        consumed_at IS NULL
        OR invalidated_at IS NULL
    );

CREATE UNIQUE INDEX otp_one_open_challenge
ON public.otp_challenges (
    email,
    purpose
)
WHERE consumed_at IS NULL
  AND invalidated_at IS NULL;

CREATE INDEX otp_challenge_lookup_idx
ON public.otp_challenges (
    email,
    purpose,
    created_at DESC
);

CREATE INDEX otp_challenge_expiry_idx
ON public.otp_challenges (
    expires_at
)
WHERE consumed_at IS NULL
  AND invalidated_at IS NULL;

REVOKE ALL ON TABLE public.otp_challenges
FROM PUBLIC,
    gruman_app_user,
    gruman_worker_user,
    gruman_webhook_ingestor;

DO $verification$
DECLARE
    runtime_role TEXT;
BEGIN
    FOREACH runtime_role IN ARRAY ARRAY[
        'gruman_app_user',
        'gruman_worker_user',
        'gruman_webhook_ingestor'
    ]
    LOOP
        IF pg_catalog.has_any_column_privilege(
            runtime_role,
            'public.otp_challenges',
            'SELECT'
        )
        OR pg_catalog.has_any_column_privilege(
            runtime_role,
            'public.otp_challenges',
            'INSERT'
        )
        OR pg_catalog.has_any_column_privilege(
            runtime_role,
            'public.otp_challenges',
            'UPDATE'
        )
        OR pg_catalog.has_table_privilege(
            runtime_role,
            'public.otp_challenges',
            'DELETE'
        )
        OR pg_catalog.has_table_privilege(
            runtime_role,
            'public.otp_challenges',
            'TRUNCATE'
        )
        THEN
            RAISE EXCEPTION
                'Unexpected OTP table privilege';
        END IF;
    END LOOP;
END;
$verification$;

COMMIT;
