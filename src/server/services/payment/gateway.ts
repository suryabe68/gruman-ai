import "server-only";

import {
  getPaymentConfig,
  getPaymentConfigStatus,
} from "../../config/payment-env";

import {
  createMockPaymentOrder,
} from "../../providers/payment/mock";

import {
  assertPaymentRuntimeEnabled,
  getPaymentRuntimeStatus,
} from "../../security/payment-policy";

import {
  PaymentError,
  type MockPaymentOrder,
} from "./types";

export function simulatePaymentOrder(
  input: unknown
): MockPaymentOrder {

  const config = getPaymentConfig();

  if (config.mode !== "mock") {
    throw new PaymentError(
      "PAYMENT_MOCK_DISABLED"
    );
  }

  return createMockPaymentOrder(input);
}

export async function createPaymentOrder(
  _input: unknown
): Promise<never> {

  assertPaymentRuntimeEnabled();
}

export function getPaymentGatewayStatus() {

  return Object.freeze({
    configuration:
      getPaymentConfigStatus(),

    runtime:
      getPaymentRuntimeStatus(),
  });
}