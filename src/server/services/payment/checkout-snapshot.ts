import "server-only";

import { z } from "zod";

import {
    CheckoutError,
    type CheckoutOrderSnapshot,
} from "./checkout-types";

import {
    type CheckoutRequest,
} from "./checkout-validation";

import {
    toSafeSdkAmount,
} from "./validation";

const MAX_DATABASE_BIGINT =
    BigInt("9223372036854775807");

const uuidSchema = z.string().regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
);

const positiveIntegerSchema = z.string().refine(
    (value) => {
        if (!/^[1-9][0-9]{0,18}$/.test(value)) {
            return false;
        }

        return BigInt(value) <= MAX_DATABASE_BIGINT;
    },
    {
        message: "Invalid financial integer",
    }
);
const snapshotSchema = z.strictObject({
    orderId: uuidSchema,
    workspaceId: uuidSchema,
    userId: uuidSchema,

    creditPackId: uuidSchema,
    creditPackVersionId: uuidSchema,

    merchantAccountId: uuidSchema,

    provider: z.literal("razorpay"),

    amountMinor: positiveIntegerSchema,
    creditsToGrant: positiveIntegerSchema,

    currency: z.literal("INR"),

    idempotencyKey: z.string()
        .min(16)
        .max(128)
        .regex(/^[A-Za-z0-9_-]+$/),

    status: z.literal("pending"),
});

export function validateCheckoutSnapshot(
    input: unknown,
    request: CheckoutRequest,
    authenticatedUserId: string
): CheckoutOrderSnapshot {

    const result = snapshotSchema.safeParse(input);

    if (!result.success) {
        throw new CheckoutError(
            "CHECKOUT_RESULT_INVALID"
        );
    }

    const snapshot = result.data;

    if (
        snapshot.workspaceId !== request.workspaceId ||
        snapshot.userId !== authenticatedUserId ||
        snapshot.creditPackId !== request.creditPackId ||
        snapshot.idempotencyKey !== request.idempotencyKey
    ) {
        throw new CheckoutError(
            "CHECKOUT_RESULT_INVALID"
        );
    }

    try {
        toSafeSdkAmount(snapshot.amountMinor);
    } catch {
        throw new CheckoutError(
            "CHECKOUT_RESULT_INVALID"
        );
    }

    return Object.freeze(snapshot);
}