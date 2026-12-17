import "server-only";

import {
    assertWebhookRuntimeEnabled,
} from "../security/webhook-policy";

export class PaymentEventRepositoryError extends Error {

    readonly code:
        | "PAYMENT_EVENT_UNAVAILABLE"
        | "PAYMENT_EVENT_OUTCOME_UNKNOWN";

    constructor(
        code:
            | "PAYMENT_EVENT_UNAVAILABLE"
            | "PAYMENT_EVENT_OUTCOME_UNKNOWN"
    ) {

        super("Payment event processing unavailable");

        this.name = "PaymentEventRepositoryError";

        this.code = code;
    }
}

export async function recordPaymentEvent(
    _input: unknown
): Promise<never> {

    assertWebhookRuntimeEnabled();
}

export function getPaymentEventRecoveryPolicy(
    reason: unknown
) {

    if (

        reason !== "DATABASE_COMMIT_OUTCOME_UNKNOWN"

        && reason !== "PROVIDER_OUTCOME_UNKNOWN"

    ) {

        throw new PaymentEventRepositoryError(
            "PAYMENT_EVENT_UNAVAILABLE"
        );

    }

    return Object.freeze({

        action: "RECONCILE_EXISTING_EVENT" as const,

        preserveEventIdentity: true,

        preservePayloadHash: true,

        automaticPaymentRetryAllowed: false,

        newPaymentAllowed: false,

        creditAllocationAllowed: false,

        providerSpendingAllowed: false,
    });
}