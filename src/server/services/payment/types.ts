import "server-only";

export type PaymentErrorCode =
  | "PAYMENT_CONFIGURATION_INVALID"
  | "PAYMENT_PRODUCTION_DISABLED"
  | "PAYMENT_LIVE_DISABLED"
  | "PAYMENT_RUNTIME_DISABLED"
  | "PAYMENT_TEST_NETWORK_DISABLED"
  | "PAYMENT_MOCK_DISABLED"
  | "PAYMENT_CREDENTIALS_INVALID"
  | "PAYMENT_CREDENTIALS_NOT_ALLOWED"
  | "PAYMENT_MERCHANT_INVALID"
  | "PAYMENT_INPUT_INVALID"
  | "PAYMENT_PROVIDER_UNAVAILABLE"
  | "PAYMENT_OUTCOME_UNKNOWN";

export class PaymentError extends Error {
  constructor(
    public readonly code: PaymentErrorCode
  ) {
    super(code);

    this.name = "PaymentError";
  }
}

export type PaymentMode =
  | "mock"
  | "test";

export type PaymentCurrency = "INR";

export type PaymentOrderInput = Readonly<{
  internalOrderId: string;
  amountMinor: string;
  currency: PaymentCurrency;
}>;

export type MockPaymentOrder = Readonly<{
  mode: "mock";
  provider: "mock";
  providerOrderId: string;
  internalOrderId: string;
  amountMinor: string;
  currency: PaymentCurrency;
  status: "created";
  paymentVerified: false;
  settlementVerified: false;
  creditAllocationAuthorized: false;
}>;