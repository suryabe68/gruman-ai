import "server-only";

import {
    withTransaction,
    DatabaseTransactionError,
} from "../db/transaction";

import {
    assertCheckoutRuntimeEnabled,
} from "../security/checkout-policy";

import {
    isValidSessionToken,
} from "../security/session-token";

import {
    validateCheckoutRequest,
} from "../services/payment/checkout-validation";

import {
    validateCheckoutSnapshot,
} from "../services/payment/checkout-snapshot";

import {
    CheckoutError,
    type CheckoutOrderResult,
} from "../services/payment/checkout-types";

import { z } from "zod";

function handleCheckoutTransactionError(
    error: unknown
): never {

    if (
        error instanceof DatabaseTransactionError &&
        error.code === "COMMIT_OUTCOME_UNKNOWN"
    ) {
        throw new CheckoutError(
            "CHECKOUT_OUTCOME_UNKNOWN"
        );
    }

    throw new CheckoutError(
        "CHECKOUT_UNAVAILABLE"
    );
}

const resultSchema = z.strictObject({
    order: z.unknown(),

    replayed: z.boolean(),

    paymentVerified: z.literal(false),
    settlementVerified: z.literal(false),
    creditAllocationAuthorized: z.literal(false),
    hostedCheckoutEnabled: z.literal(false),
});

export function validateCheckoutRepositoryResult(
    input: unknown,
    requestInput: unknown,
    authenticatedUserId: string
): CheckoutOrderResult {

    const request =
        validateCheckoutRequest(requestInput);

    const parsed = resultSchema.safeParse(input);

    if (!parsed.success) {
        throw new CheckoutError(
            "CHECKOUT_RESULT_INVALID"
        );
    }

    const order = validateCheckoutSnapshot(
        parsed.data.order,
        request,
        authenticatedUserId
    );

    return Object.freeze({
        order,
        replayed: parsed.data.replayed,

        paymentVerified: false,
        settlementVerified: false,
        creditAllocationAuthorized: false,
        hostedCheckoutEnabled: false,
    });
}

export async function createCheckoutOrder(
    sessionToken: unknown,
    authenticatedUserId: string,
    input: unknown
): Promise<CheckoutOrderResult> {

    // Permanent activation gate for this batch.

    assertCheckoutRuntimeEnabled();

    if (!isValidSessionToken(sessionToken)) {
        throw new CheckoutError(
            "CHECKOUT_ACCESS_DENIED"
        );
    }

    const request =
        validateCheckoutRequest(input);

    try {

        return await withTransaction(
            "app",

            async (tx) => {

                const result = await tx.query<{
                    checkout_result: unknown;
                }>(
                    `SELECT
                        gruman_security.create_checkout_order(
                            $1::text,
                            $2::uuid,
                            $3::uuid,
                            $4::text
                        ) AS checkout_result`,

                    [
                        sessionToken,
                        request.workspaceId,
                        request.creditPackId,
                        request.idempotencyKey,
                    ]
                );

                if (result.rows.length !== 1) {
                    throw new CheckoutError(
                        "CHECKOUT_RESULT_INVALID"
                    );
                }

                return validateCheckoutRepositoryResult(
                    result.rows[0].checkout_result,
                    request,
                    authenticatedUserId
                );
            },

            { readOnly: false }
        );

} catch (error: unknown) {
    return handleCheckoutTransactionError(error);
}
}