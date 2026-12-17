import "server-only";

import {
  BASIS_POINTS,
  parseMinorAmount,
  checkedAmount,
  ceilDivide,
  maxAmount,
} from "./arithmetic";

import {
  validatePricingPolicy,
  validatePricingRule,
  validateGenerationPricingInput,
} from "./validation";

import {
  calculateMinimumSellingValue,
  assertContributionMargin,
} from "./margin-protection";

import {
  PricingError,
  type PricingCalculation,
} from "./types";

export function calculateGenerationPricing(
  policyInput: unknown,
  ruleInput: unknown,
  generationInput: unknown
): PricingCalculation {

  const policy =
    validatePricingPolicy(policyInput);

  const rule =
    validatePricingRule(ruleInput);

  const request =
    validateGenerationPricingInput(
      generationInput
    );

  if (
    request.resolutionCode !==
      rule.resolutionCode ||

    request.qualityCode !==
      rule.qualityCode ||

    request.durationSeconds !==
      rule.durationSeconds ||

    request.quantity > rule.maxQuantity
  ) {
    throw new PricingError(
      "UNSUPPORTED_CONFIGURATION"
    );
  }

  const quantity =
    BigInt(request.quantity);

  const providerCostPerOutput =
    parseMinorAmount(
      rule.providerCostMinorPerOutput
    );

  const variableCostPerOutput =
    parseMinorAmount(
      rule.variableCostMinorPerOutput,
      true
    );

  const creditValue =
    parseMinorAmount(
      policy.minimumCreditValueMinor
    );

  const providerCost =
    checkedAmount(
      providerCostPerOutput * quantity
    );

  const bufferedProviderCost =
    checkedAmount(
      ceilDivide(
        providerCost *
          (
            BASIS_POINTS +
            BigInt(policy.costBufferBps)
          ),
        BASIS_POINTS
      )
    );

  const maximumProviderCost =
    parseMinorAmount(
      policy.maxProviderCostMinor
    );

  if (
    bufferedProviderCost >
    maximumProviderCost
  ) {
    throw new PricingError(
      "PROVIDER_COST_LIMIT_EXCEEDED"
    );
  }

  const variableCost =
    checkedAmount(
      variableCostPerOutput * quantity
    );

  const totalCost =
    checkedAmount(
      bufferedProviderCost +
      variableCost
    );

  const minimumSellingValue =
    calculateMinimumSellingValue(
      totalCost,
      policy.minimumMarginBps
    );

  const marginBasedCredits =
    ceilDivide(
      minimumSellingValue,
      creditValue
    );

  const configuredMinimumCredits =
    checkedAmount(
      parseMinorAmount(
        rule.minimumCreditsPerOutput
      ) * quantity
    );

  const requiredCredits =
    checkedAmount(
      maxAmount(
        marginBasedCredits,
        configuredMinimumCredits
      )
    );

  const maximumCredits =
    parseMinorAmount(
      policy.maxGenerationCredits
    );

  if (requiredCredits > maximumCredits) {
    throw new PricingError(
      "CREDIT_LIMIT_EXCEEDED"
    );
  }

  const estimatedRevenue =
    checkedAmount(
      requiredCredits * creditValue
    );

  assertContributionMargin(
    estimatedRevenue,
    totalCost,
    policy.minimumMarginBps
  );

  const estimatedContribution =
    checkedAmount(
      estimatedRevenue - totalCost
    );

  return Object.freeze({
    currency: "INR",
    quantity: request.quantity,

    estimatedProviderCostMinor:
      providerCost.toString(),

    bufferedProviderCostMinor:
      bufferedProviderCost.toString(),

    variableCostMinor:
      variableCost.toString(),

    totalEstimatedCostMinor:
      totalCost.toString(),

    minimumSellingValueMinor:
      minimumSellingValue.toString(),

    requiredCredits:
      requiredCredits.toString(),

    estimatedRevenueMinor:
      estimatedRevenue.toString(),

    estimatedContributionMinor:
      estimatedContribution.toString(),
  });
}