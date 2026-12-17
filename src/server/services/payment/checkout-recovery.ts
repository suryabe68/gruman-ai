import "server-only";

export type CheckoutRecoveryReason =
    | "DATABASE_COMMIT_OUTCOME_UNKNOWN"
    | "PROVIDER_REQUEST_TIMEOUT"
    | "PROVIDER_RESPONSE_INVALID"
    | "PROVIDER_OUTCOME_UNKNOWN";

export type CheckoutRecoveryDecision = Readonly<{
    action:
        | "RECONCILE_INTERNAL_ORDER"
        | "RECONCILE_PROVIDER_ORDER";

    preserveIdempotencyKey: true;
    automaticProviderRetryAllowed: false;
    newOrderAllowed: false;
    creditAllocationAllowed: false;
}>;

export function getCheckoutRecoveryDecision(
    reason: CheckoutRecoveryReason
): CheckoutRecoveryDecision {

    switch (reason) {
        case "DATABASE_COMMIT_OUTCOME_UNKNOWN":
            return Object.freeze({
                action: "RECONCILE_INTERNAL_ORDER",
                preserveIdempotencyKey: true,
                automaticProviderRetryAllowed: false,
                newOrderAllowed: false,
                creditAllocationAllowed: false,
            });

        case "PROVIDER_REQUEST_TIMEOUT":
        case "PROVIDER_RESPONSE_INVALID":
        case "PROVIDER_OUTCOME_UNKNOWN":
            return Object.freeze({
                action: "RECONCILE_PROVIDER_ORDER",
                preserveIdempotencyKey: true,
                automaticProviderRetryAllowed: false,
                newOrderAllowed: false,
                creditAllocationAllowed: false,
            });

        default:
            throw new Error(
                "Unsupported checkout recovery reason"
            );
    }
}