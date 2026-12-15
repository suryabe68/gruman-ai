
BEGIN;

SET LOCAL search_path = pg_catalog, public;

-- 1. Workspace ownership consistency

ALTER TABLE public.workspace_members
    ADD CONSTRAINT workspace_member_identity_role_unique
    UNIQUE (workspace_id, user_id, role);

ALTER TABLE public.workspaces
    ADD COLUMN required_owner_role TEXT
    GENERATED ALWAYS AS ('owner'::text) STORED;

ALTER TABLE public.workspaces
    ADD CONSTRAINT workspace_owner_membership_fk
    FOREIGN KEY (id, owner_id, required_owner_role)
    REFERENCES public.workspace_members(
        workspace_id, user_id, role
    )
    DEFERRABLE INITIALLY DEFERRED;


-- 2. Append-only financial and audit records

CREATE FUNCTION public.fn_reject_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION 'Protected record cannot be modified'
        USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_reject_record_mutation()
FROM PUBLIC;

DO $$
DECLARE
    target_table TEXT;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'credit_ledger_entries',
        'provider_fund_ledger_entries',
        'audit_logs',
        'voice_consent_events'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER reject_record_mutation
             BEFORE UPDATE OR DELETE ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION
             public.fn_reject_record_mutation()',
            target_table
        );

        EXECUTE format(
            'CREATE TRIGGER reject_table_truncate
             BEFORE TRUNCATE ON public.%I
             FOR EACH STATEMENT
             EXECUTE FUNCTION
             public.fn_reject_record_mutation()',
            target_table
        );
    END LOOP;
END;
$$;


-- 3. Prevent duplicate payment credit allocation

ALTER TABLE public.credit_ledger_entries
    ADD CONSTRAINT credit_topup_reference_required
    CHECK (
        entry_type <> 'topup'
        OR (
            payment_order_id IS NOT NULL
            AND reservation_id IS NULL
            AND credit_delta > 0
            AND reserved_delta = 0
        )
    );

CREATE UNIQUE INDEX credit_one_topup_per_payment_idx
    ON public.credit_ledger_entries(payment_order_id)
    WHERE entry_type = 'topup';


-- 4. Match payment event to payment provider

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_order_provider_unique
    UNIQUE (workspace_id, id, provider);

ALTER TABLE public.payment_events
    ADD CONSTRAINT payment_event_provider_fk
    FOREIGN KEY (
        workspace_id,
        payment_order_id,
        provider
    )
    REFERENCES public.payment_orders(
        workspace_id,
        id,
        provider
    )
    ON DELETE RESTRICT;

ALTER TABLE public.payment_events
    ADD CONSTRAINT processed_payment_event_valid
    CHECK (
        status <> 'processed'
        OR (
            signature_verified = TRUE
            AND workspace_id IS NOT NULL
            AND payment_order_id IS NOT NULL
            AND processed_at IS NOT NULL
        )
    );


-- 5. Link credit top-up to payment event

ALTER TABLE public.payment_events
    ADD CONSTRAINT payment_event_order_unique
    UNIQUE (workspace_id, payment_order_id, id);

ALTER TABLE public.credit_ledger_entries
    ADD COLUMN payment_event_id UUID;

ALTER TABLE public.credit_ledger_entries
    ADD CONSTRAINT credit_payment_event_fk
    FOREIGN KEY (
        workspace_id,
        payment_order_id,
        payment_event_id
    )
    REFERENCES public.payment_events(
        workspace_id,
        payment_order_id,
        id
    )
    ON DELETE RESTRICT;

ALTER TABLE public.credit_ledger_entries
    ADD CONSTRAINT credit_topup_event_required
    CHECK (
        entry_type <> 'topup'
        OR payment_event_id IS NOT NULL
    );

CREATE UNIQUE INDEX credit_topup_event_unique_idx
    ON public.credit_ledger_entries(payment_event_id)
    WHERE entry_type = 'topup';


-- 6. Match generation and fund reservations

ALTER TABLE public.provider_fund_reservations
    ADD CONSTRAINT fund_credit_reservation_unique
    UNIQUE (
        workspace_id,
        credit_reservation_id,
        id
    );

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_matching_reservations_fk
    FOREIGN KEY (
        workspace_id,
        credit_reservation_id,
        fund_reservation_id
    )
    REFERENCES public.provider_fund_reservations(
        workspace_id,
        credit_reservation_id,
        id
    )
    ON DELETE RESTRICT;

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_fund_requires_credit
    CHECK (
        fund_reservation_id IS NULL
        OR credit_reservation_id IS NOT NULL
    );


-- 7. Match provider fund ledger to fund account

ALTER TABLE public.provider_fund_reservations
    ADD CONSTRAINT fund_reservation_account_unique
    UNIQUE (
        workspace_id,
        id,
        fund_account_id
    );

ALTER TABLE public.provider_fund_ledger_entries
    ADD CONSTRAINT fund_ledger_account_match_fk
    FOREIGN KEY (
        workspace_id,
        fund_reservation_id,
        fund_account_id
    )
    REFERENCES public.provider_fund_reservations(
        workspace_id,
        id,
        fund_account_id
    )
    ON DELETE RESTRICT;


-- 8. Match provider webhook to execution attempt

ALTER TABLE public.job_attempts
    ADD CONSTRAINT attempt_provider_unique
    UNIQUE (workspace_id, id, provider_code);

ALTER TABLE public.provider_webhook_events
    ADD CONSTRAINT webhook_attempt_provider_fk
    FOREIGN KEY (
        workspace_id,
        job_attempt_id,
        provider_code
    )
    REFERENCES public.job_attempts(
        workspace_id,
        id,
        provider_code
    )
    ON DELETE RESTRICT;


-- 9. Worker lease integrity

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_lease_time_valid
    CHECK (
        status <> 'running'
        OR lease_expires_at > heartbeat_at
    );

CREATE UNIQUE INDEX generation_active_lease_unique_idx
    ON public.generation_jobs(active_lease_token)
    WHERE active_lease_token IS NOT NULL;

ALTER TABLE public.job_attempts
    ADD CONSTRAINT job_attempt_lease_unique
    UNIQUE (lease_token);


-- 10. User avatar reference integrity

ALTER TABLE public.users
    ADD CONSTRAINT user_avatar_asset_fk
    FOREIGN KEY (avatar_asset_id)
    REFERENCES public.assets(id)
    ON DELETE SET NULL;


-- 11. Published workflow immutability

ALTER TABLE public.workflow_versions
    ADD CONSTRAINT workflow_publication_state_valid
    CHECK (
        status <> 'draft'
        OR published_at IS NULL
    );

CREATE FUNCTION public.fn_protect_published_workflow()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF OLD.published_at IS NOT NULL
       OR OLD.status = 'published'
    THEN
        RAISE EXCEPTION
            'Published workflow version is immutable'
            USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_protect_published_workflow()
FROM PUBLIC;

CREATE TRIGGER protect_published_workflow
BEFORE UPDATE OR DELETE
ON public.workflow_versions
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_protect_published_workflow();


-- 12. Voice consent must start pending

CREATE FUNCTION public.fn_validate_initial_voice_consent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF NEW.status <> 'pending'
       OR NEW.verified_by IS NOT NULL
       OR NEW.verified_at IS NOT NULL
       OR NEW.revoked_at IS NOT NULL
    THEN
        RAISE EXCEPTION
            'Voice consent must begin as pending'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.fn_validate_initial_voice_consent()
FROM PUBLIC;

CREATE TRIGGER validate_initial_voice_consent
BEFORE INSERT
ON public.voice_consents
FOR EACH ROW
EXECUTE FUNCTION
    public.fn_validate_initial_voice_consent();


-- 13. Idempotency lock validity

ALTER TABLE public.api_idempotency_keys
    ADD CONSTRAINT api_idempotency_lock_valid
    CHECK (
        status <> 'processing'
        OR (
            locked_until > created_at
            AND locked_until <= expires_at
        )
    );

ALTER TABLE public.user_idempotency_keys
    ADD CONSTRAINT user_idempotency_lock_valid
    CHECK (
        status <> 'processing'
        OR (
            locked_until > created_at
            AND locked_until <= expires_at
        )
    );


-- 14. Preserve restricted runtime access

REVOKE ALL PRIVILEGES
ON ALL TABLES IN SCHEMA public
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor;

REVOKE ALL PRIVILEGES
ON ALL SEQUENCES IN SCHEMA public
FROM PUBLIC,
     gruman_app_user,
     gruman_worker_user,
     gruman_webhook_ingestor;

COMMIT;

