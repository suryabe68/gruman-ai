import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";

import {
    verifyWebhookSignature,
    MAX_WEBHOOK_BYTES,
} from "./payment-signature";

import {
    parseStrictWebhookJson,
} from "./strict-webhook-json";

export class WebhookValidationError extends Error {
    readonly code = "WEBHOOK_EVENT_INVALID";

    constructor() {
        super("Invalid payment webhook event");
        this.name = "WebhookValidationError";
    }
}

const eventIdSchema = z.string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+(?![\s\S])/);

const accountIdSchema = z.string()
    .regex(/^acc_[A-Za-z0-9]{1,128}(?![\s\S])/);

const orderIdSchema = z.string()
    .regex(/^order_[A-Za-z0-9]{1,128}(?![\s\S])/);

const paymentIdSchema = z.string()
    .regex(/^pay_[A-Za-z0-9]{1,128}(?![\s\S])/);

const safePositiveInteger = z.number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER);

const paymentEntitySchema = z.object({

    id: paymentIdSchema,

    entity: z.literal("payment"),

    order_id: orderIdSchema,

    amount: safePositiveInteger,

    currency: z.literal("INR"),

    status: z.enum([
        "authorized",
        "captured",
        "failed",
    ]),

    captured: z.boolean(),

    created_at: safePositiveInteger,
});

const webhookSchema = z.object({

    entity: z.literal("event"),

    account_id: accountIdSchema,

    event: z.enum([
        "payment.authorized",
        "payment.captured",
        "payment.failed",
    ]),

    created_at: safePositiveInteger,

    payload: z.object({
        payment: z.object({
            entity: paymentEntitySchema,
        }),
    }),
});

export type VerifiedPaymentEvent = Readonly<{

    provider: "razorpay";

    environment: "test";

    providerEventId: string;

    providerAccountId: string;

    providerOrderId: string;

    providerPaymentId: string;

    eventType:
        | "payment.authorized"
        | "payment.captured"
        | "payment.failed";

    paymentStatus:
        | "authorized"
        | "captured"
        | "failed";

    amountMinor: string;

    currency: "INR";

    captured: boolean;

    providerEventCreatedAt: number;

    providerPaymentCreatedAt: number;

    payloadHash: string;

    signatureVerified: true;

    paymentVerified: false;

    settlementVerified: false;

    creditAllocationAuthorized: false;
}>;

const verifiedEventRegistry =
    new WeakSet<object>();

export function isVerifiedPaymentEvent(
    input: unknown
): input is VerifiedPaymentEvent {

    return (
        typeof input === "object" &&
        input !== null &&
        verifiedEventRegistry.has(input) &&
        Object.isFrozen(input)
    );
}

export function validateSignedPaymentWebhook(
    rawBody: Buffer,
    signature: unknown,
    providerEventId: unknown,
    trustedProviderAccountId: unknown
): VerifiedPaymentEvent {

if (
    !Buffer.isBuffer(rawBody) ||
    rawBody.length === 0 ||
    rawBody.length > MAX_WEBHOOK_BYTES
) {
    throw new WebhookValidationError();
}

// Use one private snapshot for signature,
// parsing and payload hashing.

const signedBody = Buffer.from(rawBody);

verifyWebhookSignature(
    signedBody,
    signature
);

    const eventId =
        eventIdSchema.safeParse(providerEventId);

    const trustedAccount =
        accountIdSchema.safeParse(
            trustedProviderAccountId
        );

    if (
        !eventId.success ||
        !trustedAccount.success
    ) {
        throw new WebhookValidationError();
    }

let decoded: unknown;

try {

    const text = new TextDecoder(
        "utf-8",
        {
            fatal: true,
            ignoreBOM: true,
        }
    ).decode(signedBody);

    decoded = parseStrictWebhookJson(text);

} catch {

    throw new WebhookValidationError();
}

    const result = webhookSchema.safeParse(decoded);

    if (!result.success) {
        throw new WebhookValidationError();
    }

    const event = result.data;
    const payment = event.payload.payment.entity;

    if (
        event.account_id !== trustedAccount.data
    ) {
        throw new WebhookValidationError();
    }

    const expectedStatus =
        event.event === "payment.captured"
            ? "captured"
            : event.event === "payment.authorized"
                ? "authorized"
                : "failed";

    if (
        payment.status !== expectedStatus ||
        payment.captured !==
            (expectedStatus === "captured")
    ) {
        throw new WebhookValidationError();
    }

    if (payment.created_at > event.created_at) {
        throw new WebhookValidationError();
    }

    const payloadHash = createHash("sha256")
    .update(signedBody)
    .digest("hex");

    const verifiedEvent: VerifiedPaymentEvent =
    Object.freeze({

        provider: "razorpay",

        environment: "test",

        providerEventId: eventId.data,

        providerAccountId: event.account_id,

        providerOrderId: payment.order_id,

        providerPaymentId: payment.id,

        eventType: event.event,

        paymentStatus: payment.status,

        amountMinor: String(payment.amount),

        currency: payment.currency,

        captured: payment.captured,

        providerEventCreatedAt: event.created_at,

        providerPaymentCreatedAt: payment.created_at,

        payloadHash,

        signatureVerified: true,

        paymentVerified: false,

        settlementVerified: false,

        creditAllocationAuthorized: false,
    });
    verifiedEventRegistry.add(verifiedEvent);

return verifiedEvent;
}