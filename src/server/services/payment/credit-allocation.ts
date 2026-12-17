import "server-only";

import {
    assertCreditAllocationEnabled,
    assertSyntheticSettlementTestMode,
} from "../../security/settlement-policy";

import {
    isSyntheticSettlementDecision,
} from "./settlement-verification";

const MAX_BIGINT = BigInt("9223372036854775807");

export class CreditAllocationValidationError
    extends Error {
    readonly code = "CREDIT_ALLOCATION_INVALID";

    constructor() {
        super("Credit allocation validation failed");
        this.name = "CreditAllocationValidationError";
    }
}

function parseNonNegativeBigInt(
    value: unknown,
): bigint {
    if (
        typeof value !== "string" ||
        !/^(0|[1-9][0-9]{0,18})(?![\s\S])/.test(
            value,
        )
    ) {
        throw new CreditAllocationValidationError();
    }

    const parsed = BigInt(value);

    if (parsed < BigInt(0) || parsed > MAX_BIGINT) {
        throw new CreditAllocationValidationError();
    }

    return parsed;
}

export function calculateSyntheticCreditAllocation(
    decision: unknown,
    currentBalance: unknown,
    currentReservedCredits: unknown,
) {
    assertSyntheticSettlementTestMode();

    if (
        !isSyntheticSettlementDecision(decision) ||
        decision.decision !==
            "SYNTHETIC_SETTLEMENT_MATCH" ||
        !decision.syntheticEvidenceMatched
    ) {
        throw new CreditAllocationValidationError();
    }

    const balance =
        parseNonNegativeBigInt(currentBalance);

    const reserved =
        parseNonNegativeBigInt(currentReservedCredits);

    const credits =
        parseNonNegativeBigInt(
            decision.proposedCredits,
        );

    if (
        reserved > balance ||
        credits <= BigInt(0) ||
        credits > MAX_BIGINT - balance
    ) {
        throw new CreditAllocationValidationError();
    }

    const balanceAfter = balance + credits;

    return Object.freeze({
        source: "synthetic-test",

        workspaceId: decision.workspaceId,

        paymentOrderId: decision.paymentOrderId,

        evidenceHash: decision.evidenceHash,

        idempotencyKey:
            `settlement-topup:${decision.paymentOrderId}`,

        balanceBefore: balance.toString(),

        reservedBefore: reserved.toString(),

        proposedCreditDelta: credits.toString(),

        proposedBalanceAfter:
            balanceAfter.toString(),

        proposedReservedAfter:
            reserved.toString(),

        proposedAvailableAfter:
            (balanceAfter - reserved).toString(),

        financialMutationPerformed: false,

        creditAllocationAuthorized: false,

        providerFundingAuthorized: false,

        providerSpendingAuthorized: false,
    } as const);
}

export async function executeCreditAllocation(
    _input: unknown,
): Promise<never> {
    return assertCreditAllocationEnabled();
}