import "server-only";

import { z } from "zod";

import {
    isVerifiedPaymentEvent,
    type VerifiedPaymentEvent,
} from "./webhook-validation";

export class PaymentVerificationError extends Error {

    readonly code = "PAYMENT_VERIFICATION_INVALID";

    constructor() {
        super("Payment verification failed");
        this.name = "PaymentVerificationError";
    }
}

const amountSchema = z.string().refine(
    (value) => {

        if (
            !/^[1-9][0-9]{0,15}(?![\s\S])/.test(value)
        ) {
            return false;
        }

        return BigInt(value) <=
            BigInt("9007199254740991");
    },
    {
        message: "Invalid payment amount",
    }
);

const accountSchema = z.string()
    .regex(/^acc_[A-Za-z0-9]{1,128}(?![\s\S])/);

const orderSchema = z.string()
    .regex(/^order_[A-Za-z0-9]{1,128}(?![\s\S])/);

const paymentSchema = z.string()
    .regex(/^pay_[A-Za-z0-9]{1,128}(?![\s\S])/);

const internalOrderSchema = z.object({

    orderId: z.uuid(),

    merchantAccountId: z.uuid(),

    providerAccountId: accountSchema,

    providerOrderId: orderSchema,

    providerPaymentId: paymentSchema.nullable(),

    provider: z.literal("razorpay"),

    environment: z.literal("test"),

    amountMinor: amountSchema,

    currency: z.literal("INR"),

    status: z.enum([
        "pending",
        "paid",
        "failed",
        "cancelled",
        "partially_refunded",
        "refunded",
    ]),

}).strict();

const syntheticProviderEvidenceSchema = z.object({

    source: z.literal("synthetic-test"),

    providerAccountId: accountSchema,

    providerOrderId: orderSchema,

    providerPaymentId: paymentSchema,

    amountMinor: amountSchema,

    currency: z.literal("INR"),

    status: z.literal("captured"),

    captured: z.literal(true),

}).strict();

export type VerificationDecision =
    | "HOLD_FOR_RECONCILIATION"
    | "RECORD_AUTHORIZATION"
    | "RECORD_FAILED_ATTEMPT"
    | "NO_STATE_CHANGE"
    | "SYNTHETIC_CAPTURE_MATCH";

function decision(result: VerificationDecision) {

    return Object.freeze({

        decision: result,

        paymentVerified: false as const,

        settlementVerified: false as const,

        paymentStateMutationAuthorized: false as const,

        creditAllocationAuthorized: false as const,

        providerSpendingAuthorized: false as const,
    });
}

export function evaluateSyntheticPaymentVerification(
    event: VerifiedPaymentEvent,
    internalOrderInput: unknown,
    providerEvidenceInput: unknown
) {

   if (
    process.env.NODE_ENV !== "test" ||
    !isVerifiedPaymentEvent(event)
) {
    throw new PaymentVerificationError();
}
    const parsedOrder =
        internalOrderSchema.safeParse(
            internalOrderInput
        );

    if (!parsedOrder.success) {
        throw new PaymentVerificationError();
    }

    const order = parsedOrder.data;

    if (

        event.signatureVerified !== true

        || event.provider !== "razorpay"

        || event.environment !== "test"

        || event.providerAccountId !==
            order.providerAccountId

        || event.providerOrderId !==
            order.providerOrderId

        || event.amountMinor !==
            order.amountMinor

        || event.currency !== order.currency

    ) {

        throw new PaymentVerificationError();

    }

    if (order.status !== "pending") {

        if (

            order.status === "paid"

            && order.providerPaymentId ===
                event.providerPaymentId

        ) {

            return decision("NO_STATE_CHANGE");

        }

        return decision("HOLD_FOR_RECONCILIATION");

    }

    if (

        order.providerPaymentId !== null

        && order.providerPaymentId !==
            event.providerPaymentId

    ) {

        return decision("HOLD_FOR_RECONCILIATION");

    }

    if (

        event.eventType === "payment.authorized"

        && event.paymentStatus === "authorized"

        && event.captured === false

    ) {

        return decision("RECORD_AUTHORIZATION");

    }

    if (

        event.eventType === "payment.failed"

        && event.paymentStatus === "failed"

        && event.captured === false

    ) {

        return decision("RECORD_FAILED_ATTEMPT");

    }

    if (

        event.eventType !== "payment.captured"

        || event.paymentStatus !== "captured"

        || event.captured !== true

    ) {

        throw new PaymentVerificationError();

    }

    const parsedEvidence =
        syntheticProviderEvidenceSchema.safeParse(
            providerEvidenceInput
        );

    if (!parsedEvidence.success) {

        return decision("HOLD_FOR_RECONCILIATION");

    }

    const evidence = parsedEvidence.data;

    if (

        evidence.providerAccountId !==
            order.providerAccountId

        || evidence.providerOrderId !==
            order.providerOrderId

        || evidence.providerPaymentId !==
            event.providerPaymentId

        || evidence.amountMinor !==
            order.amountMinor

        || evidence.currency !==
            order.currency

    ) {

        throw new PaymentVerificationError();

    }

    return decision("SYNTHETIC_CAPTURE_MATCH");
}