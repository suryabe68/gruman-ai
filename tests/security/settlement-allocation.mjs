import assert from "node:assert/strict";
import { test } from "node:test";

import {
    validateSyntheticSettlement,
    isVerifiedSyntheticSettlement,
} from "../../src/server/services/payment/settlement-validation.ts";

import {
    evaluateSyntheticSettlement,
} from "../../src/server/services/payment/settlement-verification.ts";

import {
    calculateSyntheticCreditAllocation,
    executeCreditAllocation,
} from "../../src/server/services/payment/credit-allocation.ts";

import {
    getSettlementRuntimeStatus,
} from "../../src/server/security/settlement-policy.ts";

import {
    recordSettlementEvidence,
    allocateSettledCredits,
    getSettlementRecoveryDecision,
} from "../../src/server/repositories/payment-settlements.ts";

process.env.NODE_ENV = "test";
process.env.PAYMENT_PROVIDER = "razorpay";
process.env.PAYMENT_MODE = "test";
process.env.PAYMENT_LIVE_ENABLED = "false";

const now = Math.floor(Date.now() / 1000);

const fixture = {
    source: "synthetic-test",
    provider: "razorpay",
    environment: "test",

    workspaceId:
        "90000000-0000-4000-8000-000000000001",

    paymentOrderId:
        "90000000-0000-4000-8000-000000000002",

    merchantAccountId:
        "90000000-0000-4000-8000-000000000003",

    paymentEventId:
        "90000000-0000-4000-8000-000000000004",

    providerAccountId: "acc_SyntheticSettlement",
    providerOrderId: "order_SyntheticSettlement",
    providerPaymentId: "pay_SyntheticSettlement",
    providerSettlementId: "setl_SyntheticSettlement",

    reconciliationReference: "synthetic_recon_001",

    currency: "INR",

    grossAmountMinor: "99900",
    feeAmountMinor: "1998",
    taxAmountMinor: "360",
    netAmountMinor: "97542",

    paymentCapturedAt: now - 7200,
    settledAt: now - 3600,

    settlementStatus: "settled",

    bankReconciled: true,
    refundDetected: false,
    disputeDetected: false,
};

const order = {
    workspaceId: fixture.workspaceId,
    paymentOrderId: fixture.paymentOrderId,
    paymentEventId: fixture.paymentEventId,
    merchantAccountId: fixture.merchantAccountId,

    provider: fixture.provider,
    environment: fixture.environment,

    providerAccountId: fixture.providerAccountId,
    providerOrderId: fixture.providerOrderId,
    providerPaymentId: fixture.providerPaymentId,

    amountMinor: "99900",
    creditsToGrant: "300",

    currency: "INR",
    status: "paid",

    paymentCapturedAt: fixture.paymentCapturedAt,

    capturedPaymentVerified: true,

    refundDetected: false,
    disputeDetected: false,
    alreadyAllocated: false,

    estimatedDeductionsMinor: "2358",
};

function verified() {
    return validateSyntheticSettlement(fixture);
}

function decision() {
    return evaluateSyntheticSettlement(
        verified(),
        order,
    );
}

test("valid synthetic evidence", () => {
    const evidence = verified();

    assert.equal(
        isVerifiedSyntheticSettlement(evidence),
        true,
    );

    assert.equal(Object.isFrozen(evidence), true);
    assert.equal(evidence.evidenceHash.length, 64);
    assert.equal(evidence.realSettlementVerified, false);
});

test("deterministic evidence hash", () => {
    assert.equal(
        verified().evidenceHash,
        verified().evidenceHash,
    );
});

const invalidEvidence = [
    ["wrong source", { source: "provider" }],
    ["live environment", { environment: "live" }],
    ["wrong currency", { currency: "USD" }],
    ["wrong net amount", { netAmountMinor: "97543" }],
    ["negative fee", { feeAmountMinor: "-1" }],
    ["decimal amount", { grossAmountMinor: "999.00" }],
    ["unsafe amount", {
        grossAmountMinor: "9007199254740992",
    }],
    ["numeric amount", { grossAmountMinor: 99900 }],
    ["zero gross", { grossAmountMinor: "0" }],
    ["zero net", { netAmountMinor: "0" }],
    ["future settlement", { settledAt: now + 3600 }],
    ["settlement before capture", {
        settledAt: fixture.paymentCapturedAt - 1,
    }],
    ["unreconciled bank fixture", {
        bankReconciled: false,
    }],
    ["refund detected", { refundDetected: true }],
    ["dispute detected", { disputeDetected: true }],
    ["pending settlement", {
        settlementStatus: "pending",
    }],
    ["unknown property", { unexpected: true }],
    ["invalid payment identity", {
        providerPaymentId: "invalid",
    }],
];

for (const [name, change] of invalidEvidence) {
    test(`reject ${name}`, () => {
        assert.throws(() =>
            validateSyntheticSettlement({
                ...fixture,
                ...change,
            }),
        );
    });
}

test("reject fabricated verified object", () => {
    const fabricated = Object.freeze({
        ...verified(),
    });

    assert.equal(
        isVerifiedSyntheticSettlement(fabricated),
        false,
    );

    assert.throws(() =>
        evaluateSyntheticSettlement(
            fabricated,
            order,
        ),
    );
});

test("matching settlement decision", () => {
    const result = decision();

    assert.equal(
        result.decision,
        "SYNTHETIC_SETTLEMENT_MATCH",
    );

    assert.equal(result.proposedCredits, "300");
    assert.equal(result.creditAllocationAuthorized, false);
});

const mismatches = [
    ["workspace", {
        workspaceId:
            "90000000-0000-4000-8000-000000000099",
    }],
    ["merchant", {
        merchantAccountId:
            "90000000-0000-4000-8000-000000000099",
    }],
    ["payment event", {
        paymentEventId:
            "90000000-0000-4000-8000-000000000099",
    }],
    ["payment", {
        providerPaymentId: "pay_Different",
    }],
    ["provider order", {
        providerOrderId: "order_Different",
    }],
    ["provider account", {
        providerAccountId: "acc_Different",
    }],
    ["amount", {
        amountMinor: "99901",
    }],
];

for (const [name, change] of mismatches) {
    test(`reject mismatched ${name}`, () => {
        assert.throws(() =>
            evaluateSyntheticSettlement(
                verified(),
                { ...order, ...change },
            ),
        );
    });
}

for (const status of [
    "pending",
    "failed",
    "cancelled",
    "refunded",
    "partially_refunded",
]) {
    test(`hold ${status} order`, () => {
        const result = evaluateSyntheticSettlement(
            verified(),
            { ...order, status },
        );

        assert.equal(
            result.decision,
            "HOLD_FOR_RECONCILIATION",
        );

        assert.equal(result.proposedCredits, "0");
    });
}

test("hold insufficient net settlement", () => {
    const result = evaluateSyntheticSettlement(
        verified(),
        {
            ...order,
            estimatedDeductionsMinor: "900",
        },
    );

    assert.equal(
        result.decision,
        "HOLD_FOR_RECONCILIATION",
    );
});

test("hold refund exposure", () => {
    const result = evaluateSyntheticSettlement(
        verified(),
        { ...order, refundDetected: true },
    );

    assert.equal(
        result.decision,
        "HOLD_FOR_RECONCILIATION",
    );
});

test("hold dispute exposure", () => {
    const result = evaluateSyntheticSettlement(
        verified(),
        { ...order, disputeDetected: true },
    );

    assert.equal(
        result.decision,
        "HOLD_FOR_RECONCILIATION",
    );
});

test("reconcile existing allocation", () => {
    const result = evaluateSyntheticSettlement(
        verified(),
        { ...order, alreadyAllocated: true },
    );

    assert.equal(
        result.decision,
        "RECONCILE_EXISTING_ALLOCATION",
    );

    assert.equal(result.proposedCredits, "0");
});

test("exact credit calculation", () => {
    const result =
        calculateSyntheticCreditAllocation(
            decision(),
            "100",
            "25",
        );

    assert.equal(result.proposedBalanceAfter, "400");
    assert.equal(result.proposedReservedAfter, "25");
    assert.equal(result.proposedAvailableAfter, "375");
    assert.equal(result.financialMutationPerformed, false);
});

test("reject credit balance overflow", () => {
    assert.throws(() =>
        calculateSyntheticCreditAllocation(
            decision(),
            "9223372036854775807",
            "0",
        ),
    );
});

test("reject excessive reserved credits", () => {
    assert.throws(() =>
        calculateSyntheticCreditAllocation(
            decision(),
            "100",
            "101",
        ),
    );
});

test("reject negative balance", () => {
    assert.throws(() =>
        calculateSyntheticCreditAllocation(
            decision(),
            "-1",
            "0",
        ),
    );
});

test("reject fabricated allocation decision", () => {
    assert.throws(() =>
        calculateSyntheticCreditAllocation(
            Object.freeze({ ...decision() }),
            "100",
            "0",
        ),
    );
});

test("all runtime flags disabled", () => {
    for (const value of Object.values(
        getSettlementRuntimeStatus(),
    )) {
        assert.equal(value, false);
    }
});

test("settlement repository remains disabled", async () => {
    await assert.rejects(
        recordSettlementEvidence(fixture),
    );
});

test("credit repository remains disabled", async () => {
    await assert.rejects(
        allocateSettledCredits(fixture),
    );
});

test("credit execution remains disabled", async () => {
    await assert.rejects(
        executeCreditAllocation(decision()),
    );
});

test("unknown commit requires reconciliation", () => {
    const result = getSettlementRecoveryDecision(
        "UNKNOWN_DATABASE_COMMIT",
    );

    assert.equal(
        result.action,
        "RECONCILE_EXISTING_ALLOCATION",
    );

    assert.equal(result.automaticRetryAuthorized, false);
    assert.equal(result.newAllocationAuthorized, false);
});

test("unknown provider outcome requires reconciliation", () => {
    const result = getSettlementRecoveryDecision(
        "UNKNOWN_PROVIDER_OUTCOME",
    );

    assert.equal(result.newAllocationAuthorized, false);
    assert.equal(result.providerSpendingAuthorized, false);
});

test("production rejects synthetic settlement", () => {
    const previous = process.env.NODE_ENV;

    try {
        process.env.NODE_ENV = "production";

        assert.throws(() =>
            validateSyntheticSettlement(fixture),
        );
    } finally {
        process.env.NODE_ENV = previous;
    }
});

test("hold invalid synthetic pricing deductions", () => {
    const result = evaluateSyntheticSettlement(
        verified(),
        {
            ...order,
            estimatedDeductionsMinor: order.amountMinor,
        },
    );

    assert.equal(
        result.decision,
        "HOLD_FOR_RECONCILIATION",
    );
});

test("synthetic settlement is independent of fixed credit price", () => {
    const result = evaluateSyntheticSettlement(
        verified(),
        {
            ...order,
            creditsToGrant: "1500",
        },
    );

    assert.equal(
        result.decision,
        "SYNTHETIC_SETTLEMENT_MATCH",
    );

    assert.equal(result.proposedCredits, "1500");
    assert.equal(result.creditAllocationAuthorized, false);
});
