# Phase 3 Batch 1 · Credits and payments

Status on December 16, 2026. Planning and the settlement-first credit rule are approved. Other decisions below are proposals for Surya's review. Schema planning and implementation have separate approval gates.

## Owner decisions

| Decision | Proposed V1 baseline | Evidence or owner input needed |
| --- | --- | --- |
| Payment provider | One provider, hosted checkout, and isolated sandbox fixtures first. Razorpay and Stripe are schema candidates | Approve a shortlist based on supported merchant setup, payment methods, fees, settlement evidence, refunds, disputes, and reconciliation exports. Provider capabilities and terms remain unverified |
| Catalog and currency | INR, one-time workspace packs, integer paise and integer credits, versioned purchase terms | Approve pack sizes, prices, expiry policy, expected tax treatment, and customer-facing terms before publishing |
| Credit availability | **Approved.** Add credits once after the server verifies payment and confirms settlement against the matching order. Keep the balance unchanged before settlement | Define accepted settlement evidence after provider selection. Paid execution still requires separate spending authorization |
| Refunds and chargebacks | Apply compensating entries. If consumed or reserved credits prevent a full reversal, freeze further paid spending and record the outstanding exposure for review | Approve partial refund rounding, handling of active reservations, dispute workflow, and authority to clear a hold |
| Provider cost limits | Separate credit and money balances. Require both an eligible credit reservation and a provider budget reservation before paid execution | Approve cost ceilings, minimum margin, fee and loss buffers, quote expiry, and stop thresholds before activation |
| Operations ownership | Name an owner for settlement reconciliation, exceptions, and incident response | Approve reconciliation cadence, permitted manual actions, and escalation coverage |

Use supported payment and settlement evidence from the selected provider before finalizing the event contract. Derive any proposed pack price from expected net receipts, generation cost, payment fees, and loss buffers. Final prices and customer terms require owner approval.

## Financial invariants

1. Bind each purchase to its authorized workspace and a server-owned snapshot of pack, credit quantity, amount, currency, and provider. A browser return may refresh status from the server.
2. Treat payment verification, settlement, and top-up as distinct facts. Before settlement, display “Payment received. Your credit balance will update once settlement is complete.” Require trusted settlement evidence tied to the same verified payment before the one-time grant. Funding eligible for provider spend comes from reconciled settlement.
3. Commit each allowed financial transition and its immutable ledger entries in one database transaction. Lock or conditionally update the authoritative balance and enforce idempotency at the durable boundary. After an uncertain commit, resolve by operation key before attempting another write.
4. Keep available credits equal to balance minus active reservations. Balance and reserved credits stay nonnegative, with reserved credits at most equal to balance. Capture and release resolve a reservation within its original amount. Reversals use compensating entries and an explicit hold or exposure record when necessary.
5. Before admitting paid work, validate current authorization and reserve customer credits and eligible provider funds together. Enforce spending limits against outstanding reservations and retain the generation and provider-spending gates until a separate activation review.
6. Use exact integer arithmetic at all boundaries, including PostgreSQL `BIGINT` and JavaScript conversions. Persist operation identities, reasons, and enough sanitized references to reconcile balances, settlements, reversals, and costs.

## Threat model and acceptance evidence

| Risk | Required control | Evidence before activation |
| --- | --- | --- |
| False or misapplied payment | Authenticate provider events using the provider's documented verification scheme. Match account, order, payment, amount, currency, and confirmed settlement before granting credits | Verify no balance change on payment verification alone or on mismatched settlement. Confirm matching settlement produces one grant across retries |
| Duplicate or out-of-order delivery | Use stable provider/event identifiers and durable transition-specific idempotency. Defer ambiguous states for reconciliation | Repeat and reorder fixture deliveries. Verify a single ledger effect and deterministic eventual status |
| Cross-tenant reads or financial mutations | Enforce role, workspace membership, and resource ownership at the server and database boundary. Check authorization alongside the mutation | Negative access checks across workspaces and a membership-revocation concurrency check using least-privilege roles |
| Overspend, split writes, or uncertain commit | Use atomic transitions, consistent locking, database constraints, and operation-key lookup | Concurrent reserve/capture/release tests, simulated transaction failures, and a ledger-to-balance reconciliation check |
| Refund or dispute after spending | Apply a replay-safe reversal or hold with an auditable exception record. Prevent spending against held or unsettled funds | Partial, duplicate and post-consumption reversal fixtures, including active reservations and insufficient reversible credit |
| Provider cost exceeds funding | Enforce a server cost quote, settled funding, reservations, and a circuit breaker. Reconcile actual costs independently | Exercise insufficient, unsettled, and stale-budget conditions, plus ambiguous provider outcomes, using synthetic fixtures |
| Sensitive data exposure or operator misuse | Minimize stored payloads and redacted logs. Separate roles, audit adjustments, and require MFA and reauthentication for admin financial actions | Log and grant review, authorized adjustment audit checks, and a recovery drill |

## Initial schema finding

The migrations provide an optional settlement timestamp, top-up linkage to a payment event, and a unique top-up per order. The settlement timestamp constraint checks chronology. The top-up constraints do not establish that the referenced event confirms settlement. A future schema proposal should specify durable settlement evidence and an atomic, idempotent grant tied to that evidence.

## Next approval gate

Record the remaining decisions for provider selection, catalog, refunds and chargebacks, and spending controls. The next proposed batch reviews the checked-in schema against these invariants, verifies migration provenance, and prepares a manual migration and restore proposal. Runtime role changes, provider integration, migration execution, and production activation each follow the existing owner-approval workflow.
