import "server-only";

import { createHash } from "node:crypto";

import {
    getPaymentConfig,
} from "../../config/payment-env";

import {
    assertMockPaymentAllowed,
} from "../../security/payment-policy";

import {
    validatePaymentOrderInput,
    toSafeSdkAmount,
} from "../../services/payment/validation";

import {
    PaymentError,
    type MockPaymentOrder,
} from "../../services/payment/types";

export function createMockPaymentOrder(
    input: unknown
): MockPaymentOrder {

    assertMockPaymentAllowed(
        process.env.NODE_ENV,
        process.env.PAYMENT_MODE
    );

    const config = getPaymentConfig();

    if (config.mode !== "mock") {
        throw new PaymentError(
            "PAYMENT_MOCK_DISABLED"
        );
    }

    const order = validatePaymentOrderInput(input);

    toSafeSdkAmount(order.amountMinor);

    const canonicalPayload = JSON.stringify([
        "gruman-mock-payment-v1",
        order.internalOrderId,
        order.amountMinor,
        order.currency,
    ]);

    const digest = createHash("sha256")
        .update(canonicalPayload, "utf8")
        .digest("hex");

    return Object.freeze({
        mode: "mock",
        provider: "mock",

        providerOrderId:
            `mock_order_${digest.slice(0, 32)}`,

        internalOrderId:
            order.internalOrderId,

        amountMinor:
            order.amountMinor,

        currency:
            order.currency,

        status: "created",

        paymentVerified: false,

        settlementVerified: false,

        creditAllocationAuthorized: false,
    });
}