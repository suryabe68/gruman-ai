import "server-only";

import {
  withTransaction,
} from "../db/transaction";

import {
  assertPricingRuntimeEnabled,
} from "../security/pricing-policy";

import {
  validatePricingPolicy,
  validatePricingRule,
} from "../services/pricing/validation";

import {
  PricingError,
  type PricingPolicy,
  type PricingRule,
  type GenerationPricingInput,
} from "../services/pricing/types";

import { z } from "zod";

const modelCodeSchema = z.string().regex(
  /^[a-z0-9_-]{1,100}$/
);

const uuidSchema = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
);

type PricingRow = {
  model_id: string;
  pricing_version_id: string;
  pricing_rule_id: string;
  pricing_policy_id: string;
  policy: unknown;
  rule: unknown;
};

export type TrustedPricingConfiguration =
  Readonly<{
    modelId: string;
    pricingVersionId: string;
    pricingRuleId: string;
    pricingPolicyId: string;
    policy: PricingPolicy;
    rule: PricingRule;
  }>;

const SELECT_PRICING_SQL = `
  SELECT
    m.id AS model_id,
    v.id AS pricing_version_id,
    r.id AS pricing_rule_id,
    p.id AS pricing_policy_id,

    jsonb_build_object(
      'minimumCreditValueMinor',
        p.minimum_credit_value_minor::text,

      'minimumMarginBps',
        p.minimum_margin_bps,

      'costBufferBps',
        p.cost_buffer_bps,

      'maxProviderCostMinor',
        LEAST(
          p.max_provider_cost_minor,
          m.max_provider_cost_minor
        )::text,

      'maxGenerationCredits',
        p.max_generation_credits::text,

      'quoteTtlSeconds',
        p.quote_ttl_seconds
    ) AS policy,

    jsonb_build_object(
      'resolutionCode',
        r.resolution_code,

      'qualityCode',
        r.quality_code,

      'durationSeconds',
        r.duration_seconds,

      'maxQuantity',
        r.max_quantity,

      'providerCostMinorPerOutput',
        r.provider_cost_minor_per_output::text,

      'variableCostMinorPerOutput',
        r.variable_cost_minor_per_output::text,

      'minimumCreditsPerOutput',
        r.minimum_credits_per_output::text
    ) AS rule

  FROM public.model_registry AS m

  INNER JOIN public.model_pricing_versions AS v
    ON v.model_id = m.id
    AND v.id = m.current_pricing_version_id

  INNER JOIN public.pricing_policies AS p
    ON p.id = v.pricing_policy_id

  INNER JOIN public.model_pricing_rules AS r
    ON r.pricing_version_id = v.id

  WHERE m.model_code = $1::text

    AND m.is_enabled = true

    AND m.cost_currency = 'INR'

    AND p.currency = 'INR'

    AND v.provider_code_snapshot =
        m.provider_code

    AND v.provider_model_id_snapshot =
        m.provider_model_id

    AND r.resolution_code = $2::text

    AND r.quality_code = $3::text

    AND r.duration_seconds = $4::integer

    AND r.max_quantity >= $5::integer

  LIMIT 2
`;

export async function getTrustedModelPricing(
  modelCode: string,
  configuration: GenerationPricingInput
): Promise<TrustedPricingConfiguration> {

  // Intentional safety gate.
  // No database query executes while disabled.

  assertPricingRuntimeEnabled();

  const parsedModel =
    modelCodeSchema.safeParse(modelCode);

  if (!parsedModel.success) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  return withTransaction(
    "app",
    async (tx) => {

      const result =
        await tx.query<PricingRow>(
          SELECT_PRICING_SQL,
          [
            parsedModel.data,
            configuration.resolutionCode,
            configuration.qualityCode,
            configuration.durationSeconds,
            configuration.quantity,
          ]
        );

      if (result.rows.length !== 1) {
        throw new PricingError(
          "UNSUPPORTED_CONFIGURATION"
        );
      }

      const row = result.rows[0];

      const ids = [
        row.model_id,
        row.pricing_version_id,
        row.pricing_rule_id,
        row.pricing_policy_id,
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

      return Object.freeze({
        modelId: row.model_id,

        pricingVersionId:
          row.pricing_version_id,

        pricingRuleId:
          row.pricing_rule_id,

        pricingPolicyId:
          row.pricing_policy_id,

        policy:
          validatePricingPolicy(row.policy),

        rule:
          validatePricingRule(row.rule),
      });
    },
    {
      readOnly: true,
      isolationLevel: "read committed",
    }
  );
}