import "server-only";

import { z } from "zod";

import {
  PricingError,
  type PricingPolicy,
  type PricingRule,
  type GenerationPricingInput,
} from "./types";

const maxBigint =
  BigInt("9223372036854775807");

const amountSchema = z.string()
  .max(19)
  .regex(/^(0|[1-9][0-9]*)$/)
  .refine(
    (value) =>
      /^(0|[1-9][0-9]{0,18})$/.test(value) &&
      BigInt(value) <= maxBigint
  );

const positiveAmountSchema =
  amountSchema.refine(
    (value) => value !== "0"
  );

const configurationCodeSchema =
  z.string().regex(
    /^[a-z0-9_-]{1,40}$/
  );

const policySchema = z.object({
  minimumCreditValueMinor:
    positiveAmountSchema,

  minimumMarginBps:
    z.number().int().min(0).max(9999),

  costBufferBps:
    z.number().int().min(0).max(10000),

  maxProviderCostMinor:
    positiveAmountSchema,

  maxGenerationCredits:
    positiveAmountSchema,

  quoteTtlSeconds:
    z.number().int().min(30).max(900),
}).strict();

const ruleSchema = z.object({
  resolutionCode:
    configurationCodeSchema,

  qualityCode:
    configurationCodeSchema,

  durationSeconds:
    z.number().int().min(0).max(3600),

  maxQuantity:
    z.number().int().min(1).max(100),

  providerCostMinorPerOutput:
    positiveAmountSchema,

  variableCostMinorPerOutput:
    amountSchema,

  minimumCreditsPerOutput:
    positiveAmountSchema,
}).strict();

const generationInputSchema = z.object({
  resolutionCode:
    configurationCodeSchema,

  qualityCode:
    configurationCodeSchema,

  durationSeconds:
    z.number().int().min(0).max(3600),

  quantity:
    z.number().int().min(1).max(100),
}).strict();

export function validatePricingPolicy(
  input: unknown
): PricingPolicy {

  const result =
    policySchema.safeParse(input);

  if (!result.success) {
    throw new PricingError(
      "INVALID_PRICING_CONFIGURATION"
    );
  }

  return Object.freeze(result.data);
}

export function validatePricingRule(
  input: unknown
): PricingRule {

  const result =
    ruleSchema.safeParse(input);

  if (!result.success) {
    throw new PricingError(
      "INVALID_PRICING_CONFIGURATION"
    );
  }

  return Object.freeze(result.data);
}

export function validateGenerationPricingInput(
  input: unknown
): GenerationPricingInput {

  const result =
    generationInputSchema.safeParse(input);

  if (!result.success) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  return Object.freeze(result.data);
}