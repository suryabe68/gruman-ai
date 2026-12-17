import "server-only";

import { z } from "zod";

import {
    assertSyntheticSettlementTestMode,
} from "../../security/settlement-policy";

import {
    isVerifiedSyntheticSettlement,
    type VerifiedSyntheticSettlement,
} from "./settlement-validation";

const amountSchema = z.string()
    .regex(/^[1-9][0-9]{0,15}(?![\s\S])/)
    .refine((value) => {
        try {
            return BigInt(value) <=
                BigInt("9007199254740991");
        } catch {
            return false;
        }
    });

const orderSchema = z.object({
    workspaceId: z.string().uuid(),
    paymentOrderId: z.string().uuid(),
    paymentEventId: z.string().uuid(),
    merchantAccountId: z.string().uuid(),

    provider: z.literal("razorpay"),
    environment: z.literal("test"),

    providerAccountId: z.string(),
    providerOrderId: z.string(),
    providerPaymentId: z.string(),

    amountMinor: amountSchema,
    creditsToGrant: amountSchema,

    currency: z.literal("INR"),

    status: z.enum([
        "pending",
        "paid",
        "failed",
        "cancelled",
        "partially_refunded",
        "refunded",
    ]),

    paymentCapturedAt: z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    capturedPaymentVerified: z.literal(true),

    refundDetected: z.boolean(),
    disputeDetected: z.boolean(),

    alreadyAllocated: z.boolean(),

    estimatedDeductionsMinor: z.string()
        .regex(/^(0|[1-9][0-9]{0,15})(?![\s\S])/)
        .refine((value) => {
            try {
                return BigInt(value) <=
                    BigInt("9007199254740991");
            } catch {
                return false;
            }
        }),
}).strict();

export type SettlementDecisionType =
    | "SYNTHETIC_SETTLEMENT_MATCH"
    | "HOLD_FOR_RECONCILIATION"
    | "RECONCILE_EXISTING_ALLOCATION";

export type SettlementDecision = Readonly<{
    decision: SettlementDecisionType;
    paymentOrderId: string;
    workspaceId: string;
    evidenceHash: string;
    proposedCredits: string;
    syntheticEvidenceMatched: boolean;
    realSettlementVerified: false;
    creditAllocationAuthorized: false;
    providerFundingAuthorized: false;
    providerSpendingAuthorized: false;
}>;

const decisionRegistry = new WeakSet<object>();

export class SettlementVerificationError
    extends Error {
    readonly code = "SETTLEMENT_VERIFICATION_FAILED";

    constructor() {
        super("Settlement verification failed");
        this.name = "SettlementVerificationError";
    }
}

export function evaluateSyntheticSettlement(
    evidence: unknown,
    internalOrder: unknown,
): SettlementDecision {
    assertSyntheticSettlementTestMode();

    if (!isVerifiedSyntheticSettlement(evidence)) {
        throw new SettlementVerificationError();
    }

    const parsed = orderSchema.safeParse(
        internalOrder,
    );

    if (!parsed.success) {
        throw new SettlementVerificationError();
    }

    const order = parsed.data;

    const matches = (
        evidence.workspaceId === order.workspaceId &&
        evidence.paymentOrderId === order.paymentOrderId &&
        evidence.paymentEventId === order.paymentEventId &&
        evidence.merchantAccountId ===
            order.merchantAccountId &&
        evidence.provider === order.provider &&
        evidence.environment === order.environment &&
        evidence.providerAccountId ===
            order.providerAccountId &&
        evidence.providerOrderId ===
            order.providerOrderId &&
        evidence.providerPaymentId ===
            order.providerPaymentId &&
        evidence.currency === order.currency &&
        evidence.grossAmountMinor ===
            order.amountMinor &&
        evidence.paymentCapturedAt ===
            order.paymentCapturedAt
    );

    if (!matches) {
        throw new SettlementVerificationError();
    }

    const result = (
        decision: SettlementDecisionType,
        proposedCredits: string,
        matched: boolean,
    ): SettlementDecision => {
        const value: SettlementDecision =
            Object.freeze({
                decision,
                paymentOrderId: order.paymentOrderId,
                workspaceId: order.workspaceId,
                evidenceHash: evidence.evidenceHash,
                proposedCredits,
                syntheticEvidenceMatched: matched,
                realSettlementVerified: false,
                creditAllocationAuthorized: false,
                providerFundingAuthorized: false,
                providerSpendingAuthorized: false,
            });

        decisionRegistry.add(value);

        return value;
    };

    if (order.alreadyAllocated) {
        return result(
            "RECONCILE_EXISTING_ALLOCATION",
            "0",
            false,
        );
    }

    if (
        order.status !== "paid" ||
        order.refundDetected ||
        order.disputeDetected
    ) {
        return result(
            "HOLD_FOR_RECONCILIATION",
            "0",
            false,
        );
    }

    // Synthetic verification only.
    // Production funding requirements are not finalized.
    const gross = BigInt(order.amountMinor);

    const deductions =
        BigInt(order.estimatedDeductionsMinor);

    const minimumRequiredNet = gross - deductions;

    if (
        minimumRequiredNet <= BigInt(0) ||
        BigInt(evidence.netAmountMinor) <
            minimumRequiredNet
    ) {
        return result(
            "HOLD_FOR_RECONCILIATION",
            "0",
            false,
        );
    }

    return result(
        "SYNTHETIC_SETTLEMENT_MATCH",
        order.creditsToGrant,
        true,
    );
}

export function isSyntheticSettlementDecision(
    value: unknown,
): value is SettlementDecision {
    return (
        typeof value === "object" &&
        value !== null &&
        Object.isFrozen(value) &&
        decisionRegistry.has(value)
    );
}