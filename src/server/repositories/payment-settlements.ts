import "server-only";

import {
    assertSettlementRuntimeEnabled,
    assertCreditAllocationEnabled,
} from "../security/settlement-policy";

export async function recordSettlementEvidence(
    _input: unknown,
): Promise<never> {
    return assertSettlementRuntimeEnabled();
}

export async function allocateSettledCredits(
    _input: unknown,
): Promise<never> {
    return assertCreditAllocationEnabled();
}

export function getSettlementRecoveryDecision(
    reason: unknown,
) {
    if (
        reason !== "UNKNOWN_DATABASE_COMMIT" &&
        reason !== "UNKNOWN_PROVIDER_OUTCOME"
    ) {
        throw new Error(
            "Unsupported settlement recovery reason",
        );
    }

    return Object.freeze({
        action: "RECONCILE_EXISTING_ALLOCATION",
        preservePaymentIdentity: true,
        preserveSettlementIdentity: true,
        preserveEvidenceHash: true,
        preserveIdempotencyIdentity: true,
        automaticRetryAuthorized: false,
        newAllocationAuthorized: false,
        providerSpendingAuthorized: false,
    } as const);
}