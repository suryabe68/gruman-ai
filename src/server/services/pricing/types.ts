export type PricingErrorCode =
  | "INVALID_PRICING_INPUT"
  | "INVALID_PRICING_CONFIGURATION"
  | "UNSUPPORTED_CONFIGURATION"
  | "PROVIDER_COST_LIMIT_EXCEEDED"
  | "CREDIT_LIMIT_EXCEEDED"
  | "PRICING_ARITHMETIC_OVERFLOW"
  | "CREDIT_PACK_MARGIN_UNSAFE"
  | "PRICING_RUNTIME_DISABLED"
  | "PRICE_QUOTE_EXPIRED";

export class PricingError extends Error {
  constructor(
    public readonly code: PricingErrorCode
  ) {
    super(code);
    this.name = "PricingError";
  }
}

export type PricingPolicy = Readonly<{
  minimumCreditValueMinor: string;
  minimumMarginBps: number;
  costBufferBps: number;
  maxProviderCostMinor: string;
  maxGenerationCredits: string;
  quoteTtlSeconds: number;
}>;

export type PricingRule = Readonly<{
  resolutionCode: string;
  qualityCode: string;
  durationSeconds: number;
  maxQuantity: number;
  providerCostMinorPerOutput: string;
  variableCostMinorPerOutput: string;
  minimumCreditsPerOutput: string;
}>;

export type GenerationPricingInput = Readonly<{
  resolutionCode: string;
  qualityCode: string;
  durationSeconds: number;
  quantity: number;
}>;

export type PricingCalculation = Readonly<{
  currency: "INR";
  quantity: number;
  estimatedProviderCostMinor: string;
  bufferedProviderCostMinor: string;
  variableCostMinor: string;
  totalEstimatedCostMinor: string;
  minimumSellingValueMinor: string;
  requiredCredits: string;
  estimatedRevenueMinor: string;
  estimatedContributionMinor: string;
}>;