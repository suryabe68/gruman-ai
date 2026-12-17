import "server-only";

import { z } from "zod";

const uuidSchema = z.string().regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
);

const idempotencyKeySchema = z.string()
    .min(16)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/);

const checkoutRequestSchema = z.strictObject({
    workspaceId: uuidSchema,
    creditPackId: uuidSchema,
    idempotencyKey: idempotencyKeySchema,
});

export type CheckoutRequest = Readonly<
    z.infer<typeof checkoutRequestSchema>
>;

export class CheckoutValidationError extends Error {
    readonly code = "CHECKOUT_INPUT_INVALID";

    constructor() {
        super("Invalid checkout request");
        this.name = "CheckoutValidationError";
    }
}

export function validateCheckoutRequest(
    input: unknown
): CheckoutRequest {
    const result = checkoutRequestSchema.safeParse(input);

    if (!result.success) {
        throw new CheckoutValidationError();
    }

    return Object.freeze(result.data);
}