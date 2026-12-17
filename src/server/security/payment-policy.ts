import "server-only";

import {
  PaymentError,
} from "../services/payment/types";

export function assertPaymentRuntimeEnabled():
  never {

  throw new PaymentError(
    "PAYMENT_RUNTIME_DISABLED"
  );
}

export function assertRazorpayNetworkEnabled():
  never {

  throw new PaymentError(
    "PAYMENT_TEST_NETWORK_DISABLED"
  );
}

export function assertLivePaymentEnabled():
  never {

  throw new PaymentError(
    "PAYMENT_LIVE_DISABLED"
  );
}

export function assertMockPaymentAllowed(
  nodeEnvironment: unknown,
  paymentMode: unknown
): void {

  if (
    nodeEnvironment !== "test" ||
    paymentMode !== "mock"
  ) {
    throw new PaymentError(
      "PAYMENT_MOCK_DISABLED"
    );
  }
}

export function getPaymentRuntimeStatus() {

  return Object.freeze({
    paymentRuntimeEnabled: false,

    razorpayNetworkEnabled: false,

    livePaymentsEnabled: false,

    checkoutEnabled: false,

    paymentVerificationEnabled: false,

    webhookProcessingEnabled: false,

    settlementProcessingEnabled: false,

    creditAllocationEnabled: false,

    refundProcessingEnabled: false,

    providerSpendingEnabled: false,
  });
}