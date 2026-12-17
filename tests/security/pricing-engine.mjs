import assert from "node:assert/strict";

import {
  calculateGenerationPricing,
} from "../../src/server/services/pricing/pricing-engine.ts";

import {
  validateCreditPackEconomics,
} from "../../src/server/services/pricing/credit-packs.ts";

import {
  parseMinorAmount,
  ceilDivide,
} from "../../src/server/services/pricing/arithmetic.ts";

import {
  calculateMinimumSellingValue,
} from "../../src/server/services/pricing/margin-protection.ts";

import {
  getPricingRuntimeStatus,
  assertPricingRuntimeEnabled,
} from "../../src/server/security/pricing-policy.ts";

import {
  validateQuoteRequest,
  createPricingRequestHash,
  buildQuotePreview,
  assertQuoteNotExpired,
  previewGenerationPricing,
} from "../../src/server/services/pricing/quote-engine.ts";

let passed = 0;
let failed = 0;

async function test(name, operation) {
  try {
    await operation();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (error) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(error);
  }
}

function expectCode(operation, code) {
  assert.throws(
    operation,
    (error) => error?.code === code
  );
}

const policy = Object.freeze({
  minimumCreditValueMinor: "200",
  minimumMarginBps: 4000,
  costBufferBps: 1000,
  maxProviderCostMinor: "100000",
  maxGenerationCredits: "1000",
  quoteTtlSeconds: 300,
});

const rule = Object.freeze({
  resolutionCode: "1080p",
  qualityCode: "standard",
  durationSeconds: 5,
  maxQuantity: 4,
  providerCostMinorPerOutput: "2000",
  variableCostMinorPerOutput: "300",
  minimumCreditsPerOutput: "10",
});

const configuration = Object.freeze({
  resolutionCode: "1080p",
  qualityCode: "standard",
  durationSeconds: 5,
  quantity: 1,
});

const request = Object.freeze({
  workspaceId:
    "10000000-0000-4000-8000-000000000001",

  generationReferenceId:
    "10000000-0000-4000-8000-000000000002",

  modelCode: "synthetic-test-model",

  ...configuration,

  idempotencyKey:
    "synthetic_test_key_0001",
});

const trustedPricing = Object.freeze({
  modelId:
    "20000000-0000-4000-8000-000000000001",

  pricingVersionId:
    "20000000-0000-4000-8000-000000000002",

  pricingRuleId:
    "20000000-0000-4000-8000-000000000003",

  pricingPolicyId:
    "20000000-0000-4000-8000-000000000004",

  policy,
  rule,
});

const nowMs = 1800000000000;

await test("01 - Exact provider cost", () => {
  const result = calculateGenerationPricing(
    policy, rule, configuration
  );

  assert.equal(
    result.estimatedProviderCostMinor,
    "2000"
  );
});

await test("02 - Provider cost buffer", () => {
  const result = calculateGenerationPricing(
    policy, rule, configuration
  );

  assert.equal(
    result.bufferedProviderCostMinor,
    "2200"
  );
});

await test("03 - Total variable cost", () => {
  const result = calculateGenerationPricing(
    policy, rule, configuration
  );

  assert.equal(
    result.totalEstimatedCostMinor,
    "2500"
  );
});

await test("04 - Minimum selling value", () => {
  const result = calculateGenerationPricing(
    policy, rule, configuration
  );

  assert.equal(
    result.minimumSellingValueMinor,
    "4167"
  );
});

await test("05 - Required credits rounded up", () => {
  const result = calculateGenerationPricing(
    policy, rule, configuration
  );

  assert.equal(result.requiredCredits, "21");
});

await test("06 - Contribution profit", () => {
  const result = calculateGenerationPricing(
    policy, rule, configuration
  );

  assert.equal(
    result.estimatedContributionMinor,
    "1700"
  );
});

await test("07 - Multiple output pricing", () => {
  const result = calculateGenerationPricing(
    policy,
    rule,
    {
      ...configuration,
      quantity: 2,
    }
  );

  assert.equal(result.requiredCredits, "42");

  assert.equal(
    result.totalEstimatedCostMinor,
    "5000"
  );
});

await test("08 - Unsupported resolution", () => {
  expectCode(
    () => calculateGenerationPricing(
      policy,
      rule,
      {
        ...configuration,
        resolutionCode: "4k",
      }
    ),
    "UNSUPPORTED_CONFIGURATION"
  );
});

await test("09 - Unsupported duration", () => {
  expectCode(
    () => calculateGenerationPricing(
      policy,
      rule,
      {
        ...configuration,
        durationSeconds: 10,
      }
    ),
    "UNSUPPORTED_CONFIGURATION"
  );
});

await test("10 - Unsupported quality", () => {
  expectCode(
    () => calculateGenerationPricing(
      policy,
      rule,
      {
        ...configuration,
        qualityCode: "premium",
      }
    ),
    "UNSUPPORTED_CONFIGURATION"
  );
});

await test("11 - Quantity ceiling", () => {
  expectCode(
    () => calculateGenerationPricing(
      policy,
      rule,
      {
        ...configuration,
        quantity: 5,
      }
    ),
    "UNSUPPORTED_CONFIGURATION"
  );
});

await test("12 - Zero quantity rejected", () => {
  expectCode(
    () => calculateGenerationPricing(
      policy,
      rule,
      {
        ...configuration,
        quantity: 0,
      }
    ),
    "INVALID_PRICING_INPUT"
  );
});

await test("13 - Fractional quantity rejected", () => {
  expectCode(
    () => calculateGenerationPricing(
      policy,
      rule,
      {
        ...configuration,
        quantity: 1.5,
      }
    ),
    "INVALID_PRICING_INPUT"
  );
});

await test("14 - Client credit injection rejected", () => {
  expectCode(
    () => validateQuoteRequest({
      ...request,
      credits: "1",
    }),
    "INVALID_PRICING_INPUT"
  );
});

await test("15 - Client cost injection rejected", () => {
  expectCode(
    () => validateQuoteRequest({
      ...request,
      providerCostMinor: "1",
    }),
    "INVALID_PRICING_INPUT"
  );
});

await test("16 - Client margin injection rejected", () => {
  expectCode(
    () => validateQuoteRequest({
      ...request,
      minimumMarginBps: 0,
    }),
    "INVALID_PRICING_INPUT"
  );
});

await test("17 - Provider cost ceiling", () => {
  expectCode(
    () => calculateGenerationPricing(
      {
        ...policy,
        maxProviderCostMinor: "2199",
      },
      rule,
      configuration
    ),
    "PROVIDER_COST_LIMIT_EXCEEDED"
  );
});

await test("18 - Credit ceiling", () => {
  expectCode(
    () => calculateGenerationPricing(
      {
        ...policy,
        maxGenerationCredits: "20",
      },
      rule,
      configuration
    ),
    "CREDIT_LIMIT_EXCEEDED"
  );
});

await test("19 - Configured credit minimum", () => {
  const result = calculateGenerationPricing(
    policy,
    {
      ...rule,
      minimumCreditsPerOutput: "30",
    },
    configuration
  );

  assert.equal(result.requiredCredits, "30");
});

await test("20 - Invalid 100 percent margin", () => {
  expectCode(
    () => calculateMinimumSellingValue(
      BigInt(100),
      10000
    ),
    "INVALID_PRICING_CONFIGURATION"
  );
});

await test("21 - Negative financial amount", () => {
  expectCode(
    () => parseMinorAmount("-1"),
    "INVALID_PRICING_INPUT"
  );
});

await test("22 - Decimal financial amount", () => {
  expectCode(
    () => parseMinorAmount("1.5"),
    "INVALID_PRICING_INPUT"
  );
});

await test("23 - Numeric financial amount", () => {
  expectCode(
    () => parseMinorAmount(100),
    "INVALID_PRICING_INPUT"
  );
});

await test("24 - Bigint maximum accepted", () => {
  assert.equal(
    parseMinorAmount(
      "9223372036854775807"
    ).toString(),
    "9223372036854775807"
  );
});

await test("25 - Bigint overflow rejected", () => {
  expectCode(
    () => parseMinorAmount(
      "9223372036854775808"
    ),
    "INVALID_PRICING_INPUT"
  );
});

await test("26 - Arithmetic overflow rejected", () => {
  expectCode(
    () => calculateGenerationPricing(
      policy,
      {
        ...rule,
        providerCostMinorPerOutput:
          "9223372036854775807",
      },
      {
        ...configuration,
        quantity: 2,
      }
    ),
    "PRICING_ARITHMETIC_OVERFLOW"
  );
});

await test("27 - Exact ceiling division", () => {
  assert.equal(
    ceilDivide(
      BigInt(10),
      BigInt(3)
    ),
    BigInt(4)
  );
});

await test("28 - Safe credit pack", () => {
  const result =
    validateCreditPackEconomics(
      {
        credits: "100",
        priceMinor: "22000",
        estimatedDeductionsMinor: "2000",
        currency: "INR",
      },
      "200"
    );

  assert.equal(
    result.netValuePerCreditMinor,
    "200"
  );
});

await test("29 - Unsafe pack discount", () => {
  expectCode(
    () => validateCreditPackEconomics(
      {
        credits: "100",
        priceMinor: "21999",
        estimatedDeductionsMinor: "2000",
        currency: "INR",
      },
      "200"
    ),
    "CREDIT_PACK_MARGIN_UNSAFE"
  );
});

await test("30 - Deductions exceed revenue", () => {
  expectCode(
    () => validateCreditPackEconomics(
      {
        credits: "100",
        priceMinor: "10000",
        estimatedDeductionsMinor: "10001",
        currency: "INR",
      },
      "200"
    ),
    "CREDIT_PACK_MARGIN_UNSAFE"
  );
});

await test("31 - Unsupported currency", () => {
  expectCode(
    () => validateCreditPackEconomics(
      {
        credits: "100",
        priceMinor: "22000",
        estimatedDeductionsMinor: "2000",
        currency: "USD",
      },
      "200"
    ),
    "INVALID_PRICING_INPUT"
  );
});

await test("32 - Deterministic request hash", () => {
  assert.equal(
    createPricingRequestHash(request),
    createPricingRequestHash({
      ...request,
    })
  );
});

await test("33 - Configuration changes hash", () => {
  assert.notEqual(
    createPricingRequestHash(request),
    createPricingRequestHash({
      ...request,
      quantity: 2,
    })
  );
});

await test("34 - Workspace changes hash", () => {
  assert.notEqual(
    createPricingRequestHash(request),
    createPricingRequestHash({
      ...request,
      workspaceId:
        "30000000-0000-4000-8000-000000000001",
    })
  );
});

await test("35 - Invalid workspace rejected", () => {
  expectCode(
    () => validateQuoteRequest({
      ...request,
      workspaceId: "invalid",
    }),
    "INVALID_PRICING_INPUT"
  );
});

await test("36 - Preview credit calculation", () => {
  const quote = buildQuotePreview(
    request,
    trustedPricing,
    nowMs
  );

  assert.equal(
    quote.calculation.requiredCredits,
    "21"
  );

  assert.equal(
    quote.spendAuthorized,
    false
  );
});

await test("37 - Preview expiry duration", () => {
  const quote = buildQuotePreview(
    request,
    trustedPricing,
    nowMs
  );

  assert.equal(
    Date.parse(quote.expiresAt) -
      Date.parse(quote.createdAt),
    300000
  );
});

await test("38 - Valid unexpired quote", () => {
  const quote = buildQuotePreview(
    request,
    trustedPricing,
    nowMs
  );

  assert.doesNotThrow(
    () => assertQuoteNotExpired(
      quote.expiresAt,
      nowMs + 299999
    )
  );
});

await test("39 - Exact expiry rejected", () => {
  const quote = buildQuotePreview(
    request,
    trustedPricing,
    nowMs
  );

  expectCode(
    () => assertQuoteNotExpired(
      quote.expiresAt,
      nowMs + 300000
    ),
    "PRICE_QUOTE_EXPIRED"
  );
});

await test("40 - Invalid expiry rejected", () => {
  expectCode(
    () => assertQuoteNotExpired(
      "invalid-date",
      nowMs
    ),
    "INVALID_PRICING_INPUT"
  );
});

await test("41 - Pricing runtime disabled", () => {
  expectCode(
    assertPricingRuntimeEnabled,
    "PRICING_RUNTIME_DISABLED"
  );
});

await test("42 - All activation gates disabled", () => {
  const status =
    getPricingRuntimeStatus();

  assert.ok(
    Object.values(status).every(
      (value) => value === false
    )
  );
});

await test("43 - Runtime preview blocked", async () => {
  await assert.rejects(
    () => previewGenerationPricing(request),
    (error) =>
      error?.code === "PRICING_RUNTIME_DISABLED"
  );
});

console.log("");
console.log("==============================");
console.log(`PASSED: ${passed}`);
console.log(`FAILED: ${failed}`);
console.log(`TOTAL:  ${passed + failed}`);
console.log("==============================");

if (failed > 0) {
  process.exitCode = 1;
}