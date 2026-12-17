import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";

import {
    assertSyntheticSettlementTestMode,
} from "../../security/settlement-policy";

const MAX_MINOR = BigInt("9007199254740991");

const minorAmount = z.string()
    .regex(/^(0|[1-9][0-9]{0,15})(?![\s\S])/)
    .refine((value) => {
        try {
            return BigInt(value) <= MAX_MINOR;
        } catch {
            return false;
        }
    });

const positiveMinorAmount = minorAmount.refine(
    (value) => {
    try {
        return BigInt(value) > BigInt(0);
    } catch {
        return false;
    }
},
);

const syntheticSettlementSchema = z.object({
    source: z.literal("synthetic-test"),
    provider: z.literal("razorpay"),
    environment: z.literal("test"),

    workspaceId: z.string().uuid(),
    paymentOrderId: z.string().uuid(),
    paymentEventId: z.string().uuid(),
    merchantAccountId: z.string().uuid(),

    providerAccountId: z.string().regex(
        /^acc_[A-Za-z0-9]{1,100}(?![\s\S])/,
    ),

    providerOrderId: z.string().regex(
        /^order_[A-Za-z0-9]{1,100}(?![\s\S])/,
    ),

    providerPaymentId: z.string().regex(
        /^pay_[A-Za-z0-9]{1,100}(?![\s\S])/,
    ),

    providerSettlementId: z.string().regex(
        /^setl_[A-Za-z0-9]{1,100}(?![\s\S])/,
    ),

    reconciliationReference: z.string().regex(
        /^synthetic_[A-Za-z0-9_-]{1,100}(?![\s\S])/,
    ),

    currency: z.literal("INR"),

    grossAmountMinor: positiveMinorAmount,
    feeAmountMinor: minorAmount,
    taxAmountMinor: minorAmount,
    netAmountMinor: positiveMinorAmount,

    paymentCapturedAt: z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    settledAt: z.number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER),

    settlementStatus: z.literal("settled"),

    bankReconciled: z.literal(true),

    refundDetected: z.literal(false),

    disputeDetected: z.literal(false),
}).strict();

type SyntheticSettlementInput = z.infer<
    typeof syntheticSettlementSchema
>;

export type VerifiedSyntheticSettlement =
    Readonly<SyntheticSettlementInput & {
        evidenceHash: string;
        syntheticEvidence: true;
        realSettlementVerified: false;
        creditAllocationAuthorized: false;
        providerSpendingAuthorized: false;
    }>;

const verifiedSettlementRegistry =
    new WeakSet<object>();

export class SettlementValidationError
    extends Error {
    readonly code = "SETTLEMENT_EVIDENCE_INVALID";

    constructor() {
        super("Settlement evidence is invalid");
        this.name = "SettlementValidationError";
    }
}

export function validateSyntheticSettlement(
    input: unknown,
): VerifiedSyntheticSettlement {
    assertSyntheticSettlementTestMode();

    const parsed =
        syntheticSettlementSchema.safeParse(input);

    if (!parsed.success) {
        throw new SettlementValidationError();
    }

    const evidence = parsed.data;

    const gross = BigInt(evidence.grossAmountMinor);
    const fee = BigInt(evidence.feeAmountMinor);
    const tax = BigInt(evidence.taxAmountMinor);
    const net = BigInt(evidence.netAmountMinor);

    if (
        fee > gross ||
        tax > gross - fee ||
        net !== gross - fee - tax ||
        net <= BigInt(0)
    ) {
        throw new SettlementValidationError();
    }

    const currentTimestamp =
        Math.floor(Date.now() / 1000);

    if (
        evidence.settledAt <
            evidence.paymentCapturedAt ||
        evidence.settledAt > currentTimestamp
    ) {
        throw new SettlementValidationError();
    }

    const canonicalEvidence = JSON.stringify([
        evidence.source,
        evidence.provider,
        evidence.environment,
        evidence.workspaceId,
        evidence.paymentOrderId,
        evidence.paymentEventId,
        evidence.merchantAccountId,
        evidence.providerAccountId,
        evidence.providerOrderId,
        evidence.providerPaymentId,
        evidence.providerSettlementId,
        evidence.reconciliationReference,
        evidence.currency,
        evidence.grossAmountMinor,
        evidence.feeAmountMinor,
        evidence.taxAmountMinor,
        evidence.netAmountMinor,
        evidence.paymentCapturedAt,
        evidence.settledAt,
        evidence.settlementStatus,
        evidence.bankReconciled,
        evidence.refundDetected,
        evidence.disputeDetected,
    ]);

    const evidenceHash = createHash("sha256")
        .update(canonicalEvidence, "utf8")
        .digest("hex");

    const verified: VerifiedSyntheticSettlement =
        Object.freeze({
            ...evidence,
            evidenceHash,
            syntheticEvidence: true,
            realSettlementVerified: false,
            creditAllocationAuthorized: false,
            providerSpendingAuthorized: false,
        });

    verifiedSettlementRegistry.add(verified);

    return verified;
}

export function isVerifiedSyntheticSettlement(
    value: unknown,
): value is VerifiedSyntheticSettlement {
    return (
        typeof value === "object" &&
        value !== null &&
        Object.isFrozen(value) &&
        verifiedSettlementRegistry.has(value)
    );
}