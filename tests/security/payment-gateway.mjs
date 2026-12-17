import assert from "node:assert/strict";

import {
  validatePaymentEnvironment,
  getPaymentConfigStatus,
} from "../../src/server/config/payment-env.ts";

import {
  assertPaymentRuntimeEnabled,
  assertRazorpayNetworkEnabled,
  assertLivePaymentEnabled,
  assertMockPaymentAllowed,
  getPaymentRuntimeStatus,
} from "../../src/server/security/payment-policy.ts";

import {
  validatePaymentOrderInput,
  toSafeSdkAmount,
} from "../../src/server/services/payment/validation.ts";

import {
  validateDisabledTestMerchant,
} from "../../src/server/services/payment/merchant.ts";

import {
  getRazorpayClient,
} from "../../src/server/providers/payment/razorpay.ts";

import {
  createMockPaymentOrder,
} from "../../src/server/providers/payment/mock.ts";

import {
  simulatePaymentOrder,
  createPaymentOrder,
  getPaymentGatewayStatus,
} from "../../src/server/services/payment/gateway.ts";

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

// Synthetic credentials only.
// These are not real Razorpay credentials.

const mockEnv = Object.freeze({
  NODE_ENV: "test",

  PAYMENT_PROVIDER: "razorpay",

  PAYMENT_MODE: "mock",

  PAYMENT_LIVE_ENABLED: "false",

  RAZORPAY_KEY_ID: "",

  RAZORPAY_KEY_SECRET: "",

  RAZORPAY_WEBHOOK_SECRET: "",
});

const testEnv = Object.freeze({
  ...mockEnv,

  PAYMENT_MODE: "test",

  RAZORPAY_KEY_ID:
    "rzp_test_SYNTHETIC123",

  RAZORPAY_KEY_SECRET:
    "synthetic_api_secret_123456",

  RAZORPAY_WEBHOOK_SECRET:
    "synthetic_webhook_secret_123456",
});

const order = Object.freeze({
  internalOrderId:
    "10000000-0000-4000-8000-000000000001",

  amountMinor: "99900",

  currency: "INR",
});

const merchant = Object.freeze({
  id:
    "20000000-0000-4000-8000-000000000001",

  provider: "razorpay",

  accountCode:
    "razorpay-individual-test",

  environment: "test",

  businessType: "individual",

  status: "disabled",

  providerAccountId: null,
});

const originalEnv = new Map(
  Object.keys(mockEnv).map(
    (key) => [key, process.env[key]]
  )
);

try {

  Object.assign(process.env, mockEnv);

  await test("01 - Valid mock configuration", () => {

    const config =
      validatePaymentEnvironment(mockEnv);

    assert.equal(config.mode, "mock");

    assert.equal(config.networkEnabled, false);
  });

  await test("02 - Valid synthetic test credentials", () => {

    const config =
      validatePaymentEnvironment(testEnv);

    assert.equal(config.mode, "test");

    assert.equal(config.networkEnabled, false);
  });

  await test("03 - Live mode rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        PAYMENT_MODE: "live",
      }),
      "PAYMENT_LIVE_DISABLED"
    );
  });

  await test("04 - Live activation flag rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...mockEnv,
        PAYMENT_LIVE_ENABLED: "true",
      }),
      "PAYMENT_LIVE_DISABLED"
    );
  });

  await test("05 - Production mock rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...mockEnv,
        NODE_ENV: "production",
      }),
      "PAYMENT_PRODUCTION_DISABLED"
    );
  });

  await test("06 - Production test mode rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        NODE_ENV: "production",
      }),
      "PAYMENT_PRODUCTION_DISABLED"
    );
  });

  await test("07 - Unsupported provider rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...mockEnv,
        PAYMENT_PROVIDER: "unknown",
      }),
      "PAYMENT_CONFIGURATION_INVALID"
    );
  });

  await test("08 - Missing payment mode rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...mockEnv,
        PAYMENT_MODE: undefined,
      }),
      "PAYMENT_CONFIGURATION_INVALID"
    );
  });

  await test("09 - Invalid boolean rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...mockEnv,
        PAYMENT_LIVE_ENABLED: "yes",
      }),
      "PAYMENT_CONFIGURATION_INVALID"
    );
  });

  await test("10 - Live key in test mode rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        RAZORPAY_KEY_ID:
          "rzp_live_SYNTHETIC123",
      }),
      "PAYMENT_CREDENTIALS_INVALID"
    );
  });

  await test("11 - Missing test key rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        RAZORPAY_KEY_ID: "",
      }),
      "PAYMENT_CREDENTIALS_INVALID"
    );
  });

  await test("12 - Missing API secret rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        RAZORPAY_KEY_SECRET: "",
      }),
      "PAYMENT_CREDENTIALS_INVALID"
    );
  });

  await test("13 - Short API secret rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        RAZORPAY_KEY_SECRET: "short",
      }),
      "PAYMENT_CREDENTIALS_INVALID"
    );
  });

  await test("14 - Whitespace in secret rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        RAZORPAY_KEY_SECRET:
          "synthetic secret with spaces",
      }),
      "PAYMENT_CREDENTIALS_INVALID"
    );
  });

  await test("15 - Mock mode credentials rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        PAYMENT_MODE: "mock",
      }),
      "PAYMENT_CREDENTIALS_NOT_ALLOWED"
    );
  });

  await test("16 - Shared webhook and API secret rejected", () => {

    expectCode(
      () => validatePaymentEnvironment({
        ...testEnv,
        RAZORPAY_WEBHOOK_SECRET:
          testEnv.RAZORPAY_KEY_SECRET,
      }),
      "PAYMENT_CREDENTIALS_INVALID"
    );
  });

  await test("17 - Webhook secret optional while disabled", () => {

    const config =
      validatePaymentEnvironment({
        ...testEnv,
        RAZORPAY_WEBHOOK_SECRET: "",
      });

    assert.equal(
      config.webhookSecret,
      undefined
    );
  });

  await test("18 - Configuration errors redact secrets", () => {

    const secret =
      "SENSITIVE_SYNTHETIC_SECRET";

    try {

      validatePaymentEnvironment({
        ...testEnv,

        PAYMENT_MODE: "invalid",

        RAZORPAY_KEY_SECRET: secret,
      });

      assert.fail("Expected error");

    } catch (error) {

      assert.equal(
        error.code,
        "PAYMENT_CONFIGURATION_INVALID"
      );

      assert.equal(
        String(error).includes(secret),
        false
      );
    }
  });

  await test("19 - Status excludes credentials", () => {

    Object.assign(process.env, testEnv);

    try {

      const status =
        getPaymentConfigStatus();

      const serialized =
        JSON.stringify(status);

      assert.equal(
        serialized.includes(
          testEnv.RAZORPAY_KEY_SECRET
        ),
        false
      );

      assert.equal(
        serialized.includes(
          testEnv.RAZORPAY_WEBHOOK_SECRET
        ),
        false
      );

      assert.equal(
        serialized.includes(
          testEnv.RAZORPAY_KEY_ID
        ),
        false
      );

    } finally {

      Object.assign(process.env, mockEnv);
    }
  });

  await test("20 - Valid integer payment amount", () => {

    assert.equal(
      validatePaymentOrderInput(order)
        .amountMinor,
      "99900"
    );
  });

  await test("21 - Zero payment rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        amountMinor: "0",
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("22 - Negative payment rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        amountMinor: "-100",
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("23 - Decimal payment rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        amountMinor: "99.99",
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("24 - Numeric payment rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        amountMinor: 99900,
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("25 - Unsupported currency rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        currency: "USD",
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("26 - Invalid order identity rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        internalOrderId: "invalid",
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("27 - Additional financial fields rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        creditsToGrant: "999999",
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("28 - Database bigint overflow rejected", () => {

    expectCode(
      () => validatePaymentOrderInput({
        ...order,
        amountMinor:
          "9223372036854775808",
      }),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("29 - Exact SDK amount conversion", () => {

    assert.equal(
      toSafeSdkAmount("99900"),
      99900
    );
  });

  await test("30 - Unsafe SDK integer rejected", () => {

    expectCode(
      () => toSafeSdkAmount(
        "9007199254740992"
      ),
      "PAYMENT_INPUT_INVALID"
    );
  });

  await test("31 - Valid disabled test merchant", () => {

    assert.equal(
      validateDisabledTestMerchant(
        merchant
      ).status,
      "disabled"
    );
  });

  await test("32 - Active merchant rejected", () => {

    expectCode(
      () => validateDisabledTestMerchant({
        ...merchant,
        status: "active",
      }),
      "PAYMENT_MERCHANT_INVALID"
    );
  });

  await test("33 - Live merchant rejected", () => {

    expectCode(
      () => validateDisabledTestMerchant({
        ...merchant,
        environment: "live",
      }),
      "PAYMENT_MERCHANT_INVALID"
    );
  });

  await test("34 - Different merchant account rejected", () => {

    expectCode(
      () => validateDisabledTestMerchant({
        ...merchant,
        accountCode: "unknown-account",
      }),
      "PAYMENT_MERCHANT_INVALID"
    );
  });

  await test("35 - Payment runtime blocked", () => {

    expectCode(
      assertPaymentRuntimeEnabled,
      "PAYMENT_RUNTIME_DISABLED"
    );
  });

  await test("36 - Razorpay network blocked", () => {

    expectCode(
      assertRazorpayNetworkEnabled,
      "PAYMENT_TEST_NETWORK_DISABLED"
    );
  });

  await test("37 - Live payment blocked", () => {

    expectCode(
      assertLivePaymentEnabled,
      "PAYMENT_LIVE_DISABLED"
    );
  });

  await test("38 - SDK client access blocked", () => {

    expectCode(
      getRazorpayClient,
      "PAYMENT_TEST_NETWORK_DISABLED"
    );
  });

  await test("39 - Mock production access blocked", () => {

    expectCode(
      () => assertMockPaymentAllowed(
        "production",
        "mock"
      ),
      "PAYMENT_MOCK_DISABLED"
    );
  });

  await test("40 - Mock development access blocked", () => {

    expectCode(
      () => assertMockPaymentAllowed(
        "development",
        "mock"
      ),
      "PAYMENT_MOCK_DISABLED"
    );
  });

  await test("41 - Mock order creation", () => {

    const result =
      createMockPaymentOrder(order);

    assert.equal(result.mode, "mock");

    assert.equal(result.provider, "mock");

    assert.equal(result.status, "created");

    assert.ok(
      result.providerOrderId.startsWith(
        "mock_order_"
      )
    );
  });

  await test("42 - Deterministic mock identity", () => {

    assert.equal(
      createMockPaymentOrder(order)
        .providerOrderId,

      createMockPaymentOrder(order)
        .providerOrderId
    );
  });

  await test("43 - Amount change changes mock identity", () => {

    assert.notEqual(
      createMockPaymentOrder(order)
        .providerOrderId,

      createMockPaymentOrder({
        ...order,
        amountMinor: "100000",
      }).providerOrderId
    );
  });

  await test("44 - Mock never verifies payment", () => {

    assert.equal(
      createMockPaymentOrder(order)
        .paymentVerified,
      false
    );
  });

  await test("45 - Mock never verifies settlement", () => {

    assert.equal(
      createMockPaymentOrder(order)
        .settlementVerified,
      false
    );
  });

  await test("46 - Mock never authorizes credits", () => {

    assert.equal(
      createMockPaymentOrder(order)
        .creditAllocationAuthorized,
      false
    );
  });

  await test("47 - All financial runtime gates disabled", () => {

    assert.ok(
      Object.values(
        getPaymentRuntimeStatus()
      ).every(
        (value) => value === false
      )
    );
  });

  await test("48 - Gateway mock simulation", () => {

    const result =
      simulatePaymentOrder(order);

    assert.equal(result.mode, "mock");
  });

  await test("49 - Actual order creation blocked", async () => {

    await assert.rejects(
      () => createPaymentOrder(order),

      (error) =>
        error?.code ===
        "PAYMENT_RUNTIME_DISABLED"
    );
  });

  await test("50 - Gateway status remains disabled", () => {

    const status =
      getPaymentGatewayStatus();

    assert.equal(
      status.configuration.mode,
      "mock"
    );

    assert.ok(
      Object.values(status.runtime)
        .every((value) => value === false)
    );
  });

} finally {

  for (const [key, value] of originalEnv) {

    if (value === undefined) {

      delete process.env[key];

    } else {

      process.env[key] = value;

    }
  }
}

console.log("");
console.log("==============================");
console.log(`PASSED: ${passed}`);
console.log(`FAILED: ${failed}`);
console.log(`TOTAL:  ${passed + failed}`);
console.log("==============================");

if (failed > 0) {

  process.exitCode = 1;
}