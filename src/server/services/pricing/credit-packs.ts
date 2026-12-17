import "server-only";

import { z } from "zod";

import {
  parseMinorAmount,
  checkedAmount,
} from "./arithmetic";

import { PricingError } from "./types";

const packSchema = z.object({
  credits: z.string().max(19),
  priceMinor: z.string().max(19),
  estimatedDeductionsMinor:
    z.string().max(19),
  currency: z.literal("INR"),
}).strict();

export function validateCreditPackEconomics(
  input: unknown,
  minimumCreditValueMinor: unknown
) {

  const result = packSchema.safeParse(input);

  if (!result.success) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  const pack = result.data;

  const credits =
    parseMinorAmount(pack.credits);

  const price =
    parseMinorAmount(pack.priceMinor);

  const deductions =
    parseMinorAmount(
      pack.estimatedDeductionsMinor,
      true
    );

  const minimumCreditValue =
    parseMinorAmount(
      minimumCreditValueMinor
    );

  if (deductions >= price) {
    throw new PricingError(
      "CREDIT_PACK_MARGIN_UNSAFE"
    );
  }

  const netRevenue =
    price - deductions;

  const requiredNetRevenue =
    checkedAmount(
      credits * minimumCreditValue
    );

  if (netRevenue < requiredNetRevenue) {
    throw new PricingError(
      "CREDIT_PACK_MARGIN_UNSAFE"
    );
  }

  return Object.freeze({
    currency: "INR",
    credits: credits.toString(),

    priceMinor: price.toString(),

    estimatedDeductionsMinor:
      deductions.toString(),

    estimatedNetRevenueMinor:
      netRevenue.toString(),

    minimumRequiredRevenueMinor:
      requiredNetRevenue.toString(),

    netValuePerCreditMinor:
      (netRevenue / credits).toString(),
  });
}