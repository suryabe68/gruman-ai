import "server-only";

export class SettlementRuntimeUnavailableError
    extends Error {
    readonly code = "SETTLEMENT_RUNTIME_UNAVAILABLE";

    constructor() {
        super("Settlement runtime is unavailable");
        this.name = "SettlementRuntimeUnavailableError";
    }
}

export function assertSettlementRuntimeEnabled(): never {
    throw new SettlementRuntimeUnavailableError();
}

export function assertCreditAllocationEnabled(): never {
    throw new SettlementRuntimeUnavailableError();
}

export function assertSyntheticSettlementTestMode(): void {
    if (
        process.env.NODE_ENV !== "test" ||
        process.env.PAYMENT_PROVIDER !== "razorpay" ||
        process.env.PAYMENT_MODE !== "test" ||
        process.env.PAYMENT_LIVE_ENABLED !== "false"
    ) {
        throw new SettlementRuntimeUnavailableError();
    }
}

export function getSettlementRuntimeStatus() {
    return Object.freeze({
        settlementRuntimeEnabled: false,
        providerNetworkEnabled: false,
        realSettlementVerificationEnabled: false,
        bankReconciliationEnabled: false,
        creditAllocationEnabled: false,
        providerFundingEnabled: false,
        providerSpendingEnabled: false,
        livePaymentEnabled: false,
    } as const);
}