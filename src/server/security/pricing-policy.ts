import "server-only";

import {
  PricingError,
} from "../services/pricing/types";

export function assertPricingRuntimeEnabled(): never {
  throw new PricingError(
    "PRICING_RUNTIME_DISABLED"
  );
}

export function getPricingRuntimeStatus() {
  return Object.freeze({
    runtimeEnabled: false,
    quoteIssuanceEnabled: false,
    creditPackPurchaseEnabled: false,
    pricingPublicationEnabled: false,
    creditReservationIntegrationEnabled: false,
    providerSpendingEnabled: false,
  });
}