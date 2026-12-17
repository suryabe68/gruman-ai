import "server-only";

import {
  createHash,
} from "node:crypto";

import { z } from "zod";

import {
  PricingError,
  type PricingCalculation,
  type GenerationPricingInput,
} from "./types";

import {
  validateGenerationPricingInput,
  validatePricingPolicy,
  validatePricingRule,
} from "./validation";

import {
  calculateGenerationPricing,
} from "./pricing-engine";

import {
  getTrustedModelPricing,
  type TrustedPricingConfiguration,
} from "../../repositories/pricing";

import {
  assertPricingRuntimeEnabled,
} from "../../security/pricing-policy";

const uuidSchema = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
);

const requestSchema = z.object({
  workspaceId: uuidSchema,

  generationReferenceId: uuidSchema,

  modelCode: z.string().regex(
    /^[a-z0-9_-]{1,100}$/
  ),

  resolutionCode: z.string().regex(
    /^[a-z0-9_-]{1,40}$/
  ),

  qualityCode: z.string().regex(
    /^[a-z0-9_-]{1,40}$/
  ),

  durationSeconds:
    z.number().int().min(0).max(3600),

  quantity:
    z.number().int().min(1).max(100),

  idempotencyKey: z.string().regex(
    /^[A-Za-z0-9_-]{16,128}$/
  ),
}).strict();

export type QuoteRequest =
  Readonly<z.infer<typeof requestSchema>>;

export type QuotePreview = Readonly<{
  kind: "pricing_preview";
  spendAuthorized: false;

  workspaceId: string;
  generationReferenceId: string;

  modelId: string;
  modelCode: string;

  pricingVersionId: string;
  pricingRuleId: string;
  pricingPolicyId: string;

  requestHash: string;

  configuration: GenerationPricingInput;

  calculation: PricingCalculation;

  createdAt: string;
  expiresAt: string;
}>;

export function validateQuoteRequest(
  input: unknown
): QuoteRequest {

  const result =
    requestSchema.safeParse(input);

  if (!result.success) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  return Object.freeze(result.data);
}

export function getQuoteConfiguration(
  request: QuoteRequest
): GenerationPricingInput {

  return validateGenerationPricingInput({
    resolutionCode:
      request.resolutionCode,

    qualityCode:
      request.qualityCode,

    durationSeconds:
      request.durationSeconds,

    quantity:
      request.quantity,
  });
}

export function createPricingRequestHash(
  input: unknown
): string {

  const request =
    validateQuoteRequest(input);

  const canonicalPayload =
    JSON.stringify([
      "gruman-pricing-request-v1",
      request.workspaceId,
      request.generationReferenceId,
      request.modelCode,
      request.resolutionCode,
      request.qualityCode,
      request.durationSeconds,
      request.quantity,
      request.idempotencyKey,
    ]);

  return createHash("sha256")
    .update(canonicalPayload, "utf8")
    .digest("hex");
}

export function buildQuotePreview(
  input: unknown,
  trustedPricing: TrustedPricingConfiguration,
  nowMs: number = Date.now()
): QuotePreview {

  const request =
    validateQuoteRequest(input);

  const configuration =
    getQuoteConfiguration(request);

  const policy =
    validatePricingPolicy(
      trustedPricing.policy
    );

  const rule =
    validatePricingRule(
      trustedPricing.rule
    );

  const ids = [
    trustedPricing.modelId,
    trustedPricing.pricingVersionId,
    trustedPricing.pricingRuleId,
    trustedPricing.pricingPolicyId,
  ];

  if (
    ids.some(
      (id) =>
        !uuidSchema.safeParse(id).success
    )
  ) {
    throw new PricingError(
      "INVALID_PRICING_CONFIGURATION"
    );
  }

  if (
    !Number.isSafeInteger(nowMs) ||
    nowMs < 0 ||
    nowMs > 8640000000000000 - 900000
  ) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  const calculation =
    calculateGenerationPricing(
      policy,
      rule,
      configuration
    );

  const expiresAtMs =
    nowMs + policy.quoteTtlSeconds * 1000;

  return Object.freeze({
    kind: "pricing_preview",

    spendAuthorized: false,

    workspaceId:
      request.workspaceId,

    generationReferenceId:
      request.generationReferenceId,

    modelId:
      trustedPricing.modelId,

    modelCode:
      request.modelCode,

    pricingVersionId:
      trustedPricing.pricingVersionId,

    pricingRuleId:
      trustedPricing.pricingRuleId,

    pricingPolicyId:
      trustedPricing.pricingPolicyId,

    requestHash:
      createPricingRequestHash(request),

    configuration,

    calculation,

    createdAt:
      new Date(nowMs).toISOString(),

    expiresAt:
      new Date(expiresAtMs).toISOString(),
  });
}

export function assertQuoteNotExpired(
  expiresAt: unknown,
  nowMs: number = Date.now()
): void {

  if (
    typeof expiresAt !== "string" ||
    expiresAt.length > 64 ||
    !Number.isSafeInteger(nowMs) ||
    nowMs < 0
  ) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  const expiryMs =
    Date.parse(expiresAt);

  if (!Number.isFinite(expiryMs)) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  if (
    new Date(expiryMs).toISOString()
      !== expiresAt
  ) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  if (nowMs >= expiryMs) {
    throw new PricingError(
      "PRICE_QUOTE_EXPIRED"
    );
  }
}

export async function previewGenerationPricing(
  input: unknown
): Promise<QuotePreview> {

  assertPricingRuntimeEnabled();

  const request =
    validateQuoteRequest(input);

  const configuration =
    getQuoteConfiguration(request);

  const trustedPricing =
    await getTrustedModelPricing(
      request.modelCode,
      configuration
    );

  return buildQuotePreview(
    request,
    trustedPricing
  );
}