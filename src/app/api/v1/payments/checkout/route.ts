import {
    authError,
    assertSameOrigin,
} from "@/server/auth/http";

import {
    assertCheckoutRuntimeEnabled,
} from "@/server/security/checkout-policy";

export async function POST(
    request: Request
): Promise<Response> {

    try {
        assertSameOrigin(request);
    } catch {
        return authError(
            "FORBIDDEN",
            "Request not allowed.",
            403
        );
    }

    try {
        assertCheckoutRuntimeEnabled();
    } catch {
        return authError(
            "CHECKOUT_UNAVAILABLE",
            "Checkout is temporarily unavailable.",
            503
        );
    }
}