import "server-only";

export class CheckoutPolicyError extends Error {
    constructor(
        readonly code:
            | "CHECKOUT_ACCESS_DENIED"
            | "CHECKOUT_RUNTIME_DISABLED"
    ) {
        super(code);
        this.name = "CheckoutPolicyError";
    }
}

export function assertCheckoutOwner(
    role: unknown
): asserts role is "owner" {

    if (role !== "owner") {
        throw new CheckoutPolicyError(
            "CHECKOUT_ACCESS_DENIED"
        );
    }
}

export function assertCheckoutRuntimeEnabled(): never {
    throw new CheckoutPolicyError(
        "CHECKOUT_RUNTIME_DISABLED"
    );
}

export function getCheckoutRuntimeStatus() {
    return Object.freeze({
        checkoutEnabled: false,
        orderCreationEnabled: false,
        externalPaymentEnabled: false,
        hostedCheckoutEnabled: false,
        paymentVerificationEnabled: false,
        settlementEnabled: false,
        creditAllocationEnabled: false,
        automaticProviderRetryEnabled: false,
    });
}