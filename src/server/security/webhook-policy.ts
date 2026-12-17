import "server-only";

export class WebhookPolicyError extends Error {

    readonly code = "WEBHOOK_RUNTIME_DISABLED";

    constructor() {

        super("Payment webhook processing is disabled");

        this.name = "WebhookPolicyError";
    }
}

export function assertWebhookRuntimeEnabled(): never {

    throw new WebhookPolicyError();
}

export function getWebhookRuntimeStatus() {

    return Object.freeze({

        webhookIngestionEnabled: false,

        externalPaymentVerificationEnabled: false,

        paymentStateMutationEnabled: false,

        settlementVerificationEnabled: false,

        creditAllocationEnabled: false,

        providerSpendingEnabled: false,

        productionEnabled: false,
    });
}