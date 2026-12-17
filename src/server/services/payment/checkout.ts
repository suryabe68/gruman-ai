import "server-only";

import {
    assertCheckoutOwner,
    assertCheckoutRuntimeEnabled,
} from "../../security/checkout-policy";

import {
    requireWorkspacePermission,
} from "../../auth/authorization";

import {
    readSessionCookie,
} from "../../security/session-cookie";

import {
    createCheckoutOrder,
    validateCheckoutRepositoryResult,
} from "../../repositories/checkout";

import {
    simulatePaymentOrder,
} from "./gateway";

import {
    validateCheckoutRequest,
} from "./checkout-validation";

import {
    CheckoutError,
    type CheckoutOrderResult,
} from "./checkout-types";

export async function checkout(
    request: Request,
    input: unknown
): Promise<CheckoutOrderResult> {

    assertCheckoutRuntimeEnabled();

    const validated =
        validateCheckoutRequest(input);

    const authorization =
        await requireWorkspacePermission(
            request,
            validated.workspaceId,
            "credits:purchase"
        );

    assertCheckoutOwner(authorization.role);

    const token = readSessionCookie(request);

    if (!token) {
        throw new CheckoutError(
            "CHECKOUT_ACCESS_DENIED"
        );
    }

    return createCheckoutOrder(
        token,
        authorization.userId,
        validated
    );
}

export function simulateCheckout(
    input: unknown,
    syntheticOrderResult: unknown,
    syntheticUserId: string
) {

    // Synthetic testing only.
    // This function does not authenticate users
    // or persist financial orders.

    if (process.env.NODE_ENV !== "test") {
        throw new CheckoutError(
            "CHECKOUT_RUNTIME_DISABLED"
        );
    }

    const result =
        validateCheckoutRepositoryResult(
            syntheticOrderResult,
            input,
            syntheticUserId
        );

    const mockOrder = simulatePaymentOrder({
        internalOrderId: result.order.orderId,
        amountMinor: result.order.amountMinor,
        currency: result.order.currency,
    });

    return Object.freeze({
        mode: "mock" as const,

        order: result.order,
        replayed: result.replayed,

        mockOrder,

        paymentVerified: false as const,
        settlementVerified: false as const,
        creditAllocationAuthorized: false as const,
        hostedCheckoutEnabled: false as const,
    });
}