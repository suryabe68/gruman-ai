import "server-only";

export type CheckoutErrorCode =
    | "CHECKOUT_INPUT_INVALID"
    | "CHECKOUT_ACCESS_DENIED"
    | "CHECKOUT_RUNTIME_DISABLED"
    | "CHECKOUT_PACK_UNAVAILABLE"
    | "CHECKOUT_MERCHANT_UNAVAILABLE"
    | "CHECKOUT_IDEMPOTENCY_CONFLICT"
    | "CHECKOUT_OUTCOME_UNKNOWN"
    | "CHECKOUT_RESULT_INVALID"
    | "CHECKOUT_UNAVAILABLE";

export class CheckoutError extends Error {
    constructor(
        public readonly code: CheckoutErrorCode
    ) {
        super("Checkout operation failed");
        this.name = "CheckoutError";
    }
}

export type CheckoutOrderSnapshot = Readonly<{
    orderId: string;
    workspaceId: string;
    userId: string;

    creditPackId: string;
    creditPackVersionId: string;

    merchantAccountId: string;

    provider: "razorpay";

    amountMinor: string;
    creditsToGrant: string;

    currency: "INR";

    idempotencyKey: string;

    status: "pending";
}>;

export type CheckoutOrderResult = Readonly<{
    order: CheckoutOrderSnapshot;
    replayed: boolean;

    paymentVerified: false;
    settlementVerified: false;
    creditAllocationAuthorized: false;
    hostedCheckoutEnabled: false;
}>;