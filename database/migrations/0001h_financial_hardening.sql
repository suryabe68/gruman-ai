BEGIN;

SET LOCAL search_path = pg_catalog, public;

-- 1. Payment lifecycle integrity

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_paid_state_valid
    CHECK (
        status NOT IN (
            'paid', 'partially_refunded', 'refunded'
        )
        OR (
            paid_at IS NOT NULL
            AND provider_payment_id IS NOT NULL
        )
    );

ALTER TABLE public.payment_orders
    ADD CONSTRAINT payment_settlement_time_valid
    CHECK (
        settled_at IS NULL
        OR (
            paid_at IS NOT NULL
            AND settled_at >= paid_at
        )
    );

-- 2. Refund lifecycle integrity

ALTER TABLE public.payment_refunds
    ADD CONSTRAINT processed_refund_valid
    CHECK (
        status <> 'processed'
        OR (
            processed_at IS NOT NULL
            AND provider_refund_id IS NOT NULL
        )
    );

-- 3. Credit ledger transaction integrity

ALTER TABLE public.credit_ledger_entries
    ADD CONSTRAINT credit_ledger_delta_valid
    CHECK (
        CASE entry_type

            WHEN 'topup' THEN
                credit_delta > 0
                AND reserved_delta = 0
                AND payment_order_id IS NOT NULL

            WHEN 'reserve' THEN
                credit_delta = 0
                AND reserved_delta > 0
                AND reservation_id IS NOT NULL

            WHEN 'capture' THEN
                credit_delta < 0
                AND reserved_delta = credit_delta
                AND reservation_id IS NOT NULL

            WHEN 'release' THEN
                credit_delta = 0
                AND reserved_delta < 0
                AND reservation_id IS NOT NULL

            WHEN 'refund' THEN
                credit_delta > 0
                AND reserved_delta = 0
                AND reservation_id IS NOT NULL

            WHEN 'payment_reversal' THEN
                credit_delta < 0
                AND reserved_delta = 0
                AND payment_order_id IS NOT NULL

            WHEN 'adjustment' THEN
                credit_delta <> 0
                AND reserved_delta = 0

            ELSE FALSE
        END
    );

-- 4. Provider fund ledger integrity

ALTER TABLE public.provider_fund_ledger_entries
    ADD CONSTRAINT provider_fund_delta_valid
    CHECK (
        CASE entry_type

            WHEN 'settled_funding' THEN
                funds_delta_minor > 0
                AND reserved_delta_minor = 0
                AND source_reference IS NOT NULL

            WHEN 'reserve' THEN
                funds_delta_minor = 0
                AND reserved_delta_minor > 0
                AND fund_reservation_id IS NOT NULL

            WHEN 'capture' THEN
                funds_delta_minor < 0
                AND reserved_delta_minor =
                    funds_delta_minor
                AND fund_reservation_id IS NOT NULL

            WHEN 'release' THEN
                funds_delta_minor = 0
                AND reserved_delta_minor < 0
                AND fund_reservation_id IS NOT NULL

            WHEN 'provider_refund' THEN
                funds_delta_minor > 0
                AND reserved_delta_minor = 0
                AND source_reference IS NOT NULL

            WHEN 'funding_reversal' THEN
                funds_delta_minor < 0
                AND reserved_delta_minor = 0
                AND source_reference IS NOT NULL

            WHEN 'adjustment' THEN
                funds_delta_minor <> 0
                AND reserved_delta_minor = 0

            ELSE FALSE
        END
    );

-- 5. Prevent duplicate reservation ledger operations

CREATE UNIQUE INDEX credit_reservation_operation_unique
    ON public.credit_ledger_entries(
        reservation_id, entry_type
    )
    WHERE reservation_id IS NOT NULL
      AND entry_type IN (
          'reserve', 'capture', 'release'
      );

CREATE UNIQUE INDEX fund_reservation_operation_unique
    ON public.provider_fund_ledger_entries(
        fund_reservation_id, entry_type
    )
    WHERE fund_reservation_id IS NOT NULL
      AND entry_type IN (
          'reserve', 'capture', 'release'
      );

-- 6. Prevent duplicate fund reservation

ALTER TABLE public.provider_fund_reservations
    ADD CONSTRAINT one_fund_per_credit_reservation
    UNIQUE (workspace_id, credit_reservation_id);

-- 7. Mock generation must not consume paid funds

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT mock_generation_financial_isolation
    CHECK (
        execution_mode <> 'mock'
        OR (
            credit_reservation_id IS NULL
            AND fund_reservation_id IS NULL
            AND quoted_credits = 0
            AND quoted_provider_cost_minor = 0
        )
    );

-- 8. Temporary live execution safety gate
-- Removed only through an approved migration
-- after financial and worker security tests pass.

ALTER TABLE public.generation_jobs
    ADD CONSTRAINT generation_live_execution_blocked
    CHECK (execution_mode = 'mock');

ALTER TABLE public.provider_fund_accounts
    ADD CONSTRAINT provider_spending_blocked
    CHECK (spending_enabled = FALSE);

-- 9. Temporary voice verification safety gate

ALTER TABLE public.voice_consents
    ADD CONSTRAINT voice_verification_blocked
    CHECK (status <> 'verified');

COMMIT;
