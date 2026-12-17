import "server-only";

import {
    createHmac,
    timingSafeEqual,
} from "node:crypto";

import {
    getPaymentConfig,
} from "../../config/payment-env";

export class PaymentSignatureError extends Error {
    readonly code = "PAYMENT_SIGNATURE_INVALID";

    constructor() {
        super("Payment signature verification failed");
        this.name = "PaymentSignatureError";
    }
}

const SIGNATURE_PATTERN =
    /^[a-f0-9]{64}(?![\s\S])/;

const ORDER_PATTERN =
    /^order_[A-Za-z0-9]{1,128}(?![\s\S])/;

const PAYMENT_PATTERN =
    /^pay_[A-Za-z0-9]{1,128}(?![\s\S])/;

const SECRET_PATTERN =
    /^[!-~]{16,256}(?![\s\S])/;
export const MAX_WEBHOOK_BYTES = 256 * 1024;

function verifyHmac(
    payload: Buffer,
    signature: unknown,
    secret: unknown
): boolean {

    if (
        typeof signature !== "string" ||
        !SIGNATURE_PATTERN.test(signature) ||
        typeof secret !== "string" ||
        !SECRET_PATTERN.test(secret)
    ) {
        return false;
    }

    const expected = createHmac("sha256", secret)
        .update(payload)
        .digest();

    const received = Buffer.from(signature, "hex");

    return (
        expected.length === received.length &&
        timingSafeEqual(expected, received)
    );
}

export function verifyCheckoutSignature(
    trustedProviderOrderId: unknown,
    providerPaymentId: unknown,
    signature: unknown
): void {

    if (
        typeof trustedProviderOrderId !== "string" ||
        !ORDER_PATTERN.test(trustedProviderOrderId) ||
        typeof providerPaymentId !== "string" ||
        !PAYMENT_PATTERN.test(providerPaymentId)
    ) {
        throw new PaymentSignatureError();
    }

    const config = getPaymentConfig();

    if (
        process.env.NODE_ENV !== "test" ||
        config.mode !== "test"
    ) {
        throw new PaymentSignatureError();
    }

    const payload = Buffer.from(
        `${trustedProviderOrderId}|${providerPaymentId}`,
        "utf8"
    );

    if (!verifyHmac(
        payload,
        signature,
        config.keySecret
    )) {
        throw new PaymentSignatureError();
    }
}

export function verifyWebhookSignature(
    rawBody: unknown,
    signature: unknown
): void {

    if (
        !Buffer.isBuffer(rawBody) ||
        rawBody.length === 0 ||
        rawBody.length > MAX_WEBHOOK_BYTES
    ) {
        throw new PaymentSignatureError();
    }

    const config = getPaymentConfig();

    if (
        process.env.NODE_ENV !== "test" ||
        config.mode !== "test" ||
        config.webhookSecret === undefined
    ) {
        throw new PaymentSignatureError();
    }

    if (!verifyHmac(
        rawBody,
        signature,
        config.webhookSecret
    )) {
        throw new PaymentSignatureError();
    }
}