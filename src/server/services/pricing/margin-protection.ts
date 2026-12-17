import "server-only";

import {
  BASIS_POINTS,
  ZERO,
  ceilDivide,
  checkedAmount,
} from "./arithmetic";

import { PricingError } from "./types";

export function calculateMinimumSellingValue(
  totalCostMinor: bigint,
  minimumMarginBps: number
): bigint {

  checkedAmount(totalCostMinor);

  if (
    totalCostMinor <= ZERO ||
    !Number.isInteger(minimumMarginBps) ||
    minimumMarginBps < 0 ||
    minimumMarginBps >= 10000
  ) {
    throw new PricingError(
      "INVALID_PRICING_CONFIGURATION"
    );
  }

  const margin =
    BigInt(minimumMarginBps);

  return checkedAmount(
    ceilDivide(
      totalCostMinor * BASIS_POINTS,
      BASIS_POINTS - margin
    )
  );
}

export function assertContributionMargin(
  revenueMinor: bigint,
  totalCostMinor: bigint,
  minimumMarginBps: number
): void {

  checkedAmount(revenueMinor);

  const minimumRevenue =
    calculateMinimumSellingValue(
      totalCostMinor,
      minimumMarginBps
    );

  if (revenueMinor < minimumRevenue) {
    throw new PricingError(
      "INVALID_PRICING_CONFIGURATION"
    );
  }
}