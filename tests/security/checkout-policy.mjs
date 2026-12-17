import assert from "node:assert/strict";

import {
    validateCheckoutRequest,
} from "../../src/server/services/payment/checkout-validation.ts";

import {
    validateCheckoutSnapshot,
} from "../../src/server/services/payment/checkout-snapshot.ts";

import {
    getCheckoutRecoveryDecision,
} from "../../src/server/services/payment/checkout-recovery.ts";

import {
    assertCheckoutOwner,
    assertCheckoutRuntimeEnabled,
    getCheckoutRuntimeStatus,
} from "../../src/server/security/checkout-policy.ts";

import {
    validateCheckoutRepositoryResult,
    createCheckoutOrder,
} from "../../src/server/repositories/checkout.ts";

import {
    simulateCheckout,
} from "../../src/server/services/payment/checkout.ts";

import {
    createMockPaymentOrder,
} from "../../src/server/providers/payment/mock.ts";


const workspaceId =
    "10000000-0000-4000-8000-000000000001";

const userId =
    "20000000-0000-4000-8000-000000000001";

const packId =
    "30000000-0000-4000-8000-000000000001";

const versionId =
    "40000000-0000-4000-8000-000000000001";

const merchantId =
    "50000000-0000-4000-8000-000000000001";

const orderId =
    "60000000-0000-4000-8000-000000000001";

const otherId =
    "70000000-0000-4000-8000-000000000001";

const request = {
    workspaceId,
    creditPackId: packId,
    idempotencyKey: "checkout_test_key_001",
};

const snapshot = {
    orderId,
    workspaceId,
    userId,

    creditPackId: packId,
    creditPackVersionId: versionId,

    merchantAccountId: merchantId,

    provider: "razorpay",
    amountMinor: "99900",
    creditsToGrant: "300",
    currency: "INR",

    idempotencyKey: request.idempotencyKey,

    status: "pending",
};

const result = {
    order: snapshot,
    replayed: false,

    paymentVerified: false,
    settlementVerified: false,
    creditAllocationAuthorized: false,
    hostedCheckoutEnabled: false,
};

const env = {
    NODE_ENV: "test",
    PAYMENT_PROVIDER: "razorpay",
    PAYMENT_MODE: "mock",
    PAYMENT_LIVE_ENABLED: "false",
    RAZORPAY_KEY_ID: "",
    RAZORPAY_KEY_SECRET: "",
    RAZORPAY_WEBHOOK_SECRET: "",
};

const originalEnv = Object.fromEntries(
    Object.keys(env).map(
        key => [key, process.env[key]]
    )
);

Object.assign(process.env, env);

let passed = 0;
let failed = 0;

async function test(name, fn) {
    try {
        await fn();
        passed++;
        console.log(`PASS: ${name}`);
    } catch {
        failed++;
        console.error(`FAIL: ${name}`);
    }
}

try {

    await test("Valid checkout request", () => {
        assert.deepEqual(
            validateCheckoutRequest(request),
            request
        );
    });

    await test("Request is immutable", () => {
        assert.ok(
            Object.isFrozen(
                validateCheckoutRequest(request)
            )
        );
    });

    for (const [key, value] of Object.entries({
        amountMinor: "1",
        creditsToGrant: "999999",
        currency: "USD",
        discount: 100,
        merchantAccountId: merchantId,
        providerOrderId: "fake_order",
        status: "paid",
        paymentVerified: true,
        userId: otherId,
    })) {
        await test(`Reject client field: ${key}`, () => {
            assert.throws(() =>
                validateCheckoutRequest({
                    ...request,
                    [key]: value,
                })
            );
        });
    }

    await test("Invalid workspace rejected", () => {
        assert.throws(() =>
            validateCheckoutRequest({
                ...request,
                workspaceId: "invalid",
            })
        );
    });

    await test("Invalid pack rejected", () => {
        assert.throws(() =>
            validateCheckoutRequest({
                ...request,
                creditPackId: "invalid",
            })
        );
    });

    await test("Short idempotency key rejected", () => {
        assert.throws(() =>
            validateCheckoutRequest({
                ...request,
                idempotencyKey: "short",
            })
        );
    });

    await test("Owner accepted", () => {
        assert.doesNotThrow(() =>
            assertCheckoutOwner("owner")
        );
    });

    for (const role of [
        "editor",
        "viewer",
        "admin",
        null,
        undefined,
    ]) {
        await test(`Reject role: ${role}`, () => {
            assert.throws(() =>
                assertCheckoutOwner(role)
            );
        });
    }

    await test("Checkout runtime blocked", () => {
        assert.throws(
            assertCheckoutRuntimeEnabled
        );
    });

    await test("All checkout gates disabled", () => {
        assert.ok(
            Object.values(
                getCheckoutRuntimeStatus()
            ).every(value => value === false)
        );
    });

    await test("Valid snapshot", () => {
        assert.deepEqual(
            validateCheckoutSnapshot(
                snapshot,
                request,
                userId
            ),
            snapshot
        );
    });

    for (const [key, value] of Object.entries({
        workspaceId: otherId,
        userId: otherId,
        creditPackId: otherId,
        idempotencyKey: "different_checkout_key",
        amountMinor: "0",
        creditsToGrant: "-1",
        currency: "USD",
        status: "paid",
        provider: "stripe",
    })) {
        await test(`Reject snapshot: ${key}`, () => {
            assert.throws(() =>
                validateCheckoutSnapshot(
                    {
                        ...snapshot,
                        [key]: value,
                    },
                    request,
                    userId
                )
            );
        });
    }

    await test("Unsafe SDK amount rejected", () => {
        assert.throws(() =>
            validateCheckoutSnapshot(
                {
                    ...snapshot,
                    amountMinor: "9007199254740992",
                },
                request,
                userId
            )
        );
    });

const malformedFinancialValues = [
    "invalid",
    "",
    " ",
    "0",
    "-1",
    "1.50",
    "1e5",
    "+100",
    "00100",
    "0xFF",
    "9223372036854775808",
    "999999999999999999999999999999",
    100,
    null,
    undefined,
];

for (const field of [
    "amountMinor",
    "creditsToGrant",
]) {
    for (const value of malformedFinancialValues) {
        await test(
            `Reject malformed ${field}: ${String(value)}`,
            () => {
                assert.throws(
                    () =>
                        validateCheckoutSnapshot(
                            {
                                ...snapshot,
                                [field]: value,
                            },
                            request,
                            userId
                        ),
                    {
                        name: "CheckoutError",
                        code: "CHECKOUT_RESULT_INVALID",
                    }
                );
            }
        );
    }
}

    await test("Valid repository result", () => {
        assert.deepEqual(
            validateCheckoutRepositoryResult(
                result,
                request,
                userId
            ),
            result
        );
    });

    for (const key of [
        "paymentVerified",
        "settlementVerified",
        "creditAllocationAuthorized",
        "hostedCheckoutEnabled",
    ]) {
        await test(`Reject enabled flag: ${key}`, () => {
            assert.throws(() =>
                validateCheckoutRepositoryResult(
                    {
                        ...result,
                        [key]: true,
                    },
                    request,
                    userId
                )
            );
        });
    }

    await test("Runtime repository remains blocked", async () => {
        await assert.rejects(() =>
            createCheckoutOrder(
                "a".repeat(64),
                userId,
                request
            )
        );
    });

    for (const reason of [
        "DATABASE_COMMIT_OUTCOME_UNKNOWN",
        "PROVIDER_REQUEST_TIMEOUT",
        "PROVIDER_RESPONSE_INVALID",
        "PROVIDER_OUTCOME_UNKNOWN",
    ]) {
        await test(`Safe recovery: ${reason}`, () => {

            const decision =
                getCheckoutRecoveryDecision(reason);

            assert.equal(
                decision.preserveIdempotencyKey,
                true
            );

            assert.equal(
                decision.automaticProviderRetryAllowed,
                false
            );

            assert.equal(
                decision.newOrderAllowed,
                false
            );

            assert.equal(
                decision.creditAllocationAllowed,
                false
            );

            assert.equal(
                decision.action,
                reason === "DATABASE_COMMIT_OUTCOME_UNKNOWN"
                    ? "RECONCILE_INTERNAL_ORDER"
                    : "RECONCILE_PROVIDER_ORDER"
            );
        });
    }

    await test("Mock checkout orchestration", () => {

        const simulation =
            simulateCheckout(
                request,
                result,
                userId
            );

        assert.equal(simulation.mode, "mock");

        assert.equal(
            simulation.mockOrder.amountMinor,
            snapshot.amountMinor
        );

        assert.equal(
            simulation.mockOrder.internalOrderId,
            orderId
        );

        assert.equal(
            simulation.creditAllocationAuthorized,
            false
        );
    });

    await test("Mock checkout deterministic identity", () => {

        const first =
            simulateCheckout(
                request,
                result,
                userId
            );

        const second =
            simulateCheckout(
                request,
                {
                    ...result,
                    replayed: true,
                },
                userId
            );

        assert.equal(
            first.mockOrder.providerOrderId,
            second.mockOrder.providerOrderId
        );
    });

    await test("Direct mock rejects live flag", () => {

        process.env.PAYMENT_LIVE_ENABLED = "true";

        try {
            assert.throws(() =>
                createMockPaymentOrder({
                    internalOrderId: orderId,
                    amountMinor: "99900",
                    currency: "INR",
                })
            );
        } finally {
            process.env.PAYMENT_LIVE_ENABLED = "false";
        }
    });

    await test("Direct mock rejects credentials", () => {

        process.env.RAZORPAY_KEY_SECRET =
            "synthetic_secret_only_for_test";

        try {
            assert.throws(() =>
                createMockPaymentOrder({
                    internalOrderId: orderId,
                    amountMinor: "99900",
                    currency: "INR",
                })
            );
        } finally {
            process.env.RAZORPAY_KEY_SECRET = "";
        }
    });

    await test("Mock checkout blocked outside test", () => {

        process.env.NODE_ENV = "development";

        try {
            assert.throws(() =>
                simulateCheckout(
                    request,
                    result,
                    userId
                )
            );
        } finally {
            process.env.NODE_ENV = "test";
        }
    });

} finally {

    for (const [key, value] of Object.entries(originalEnv)) {

        if (value === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = value;
        }
    }
}

console.log("==============================");
console.log(`CHECKOUT TESTS PASSED: ${passed}`);
console.log(`CHECKOUT TESTS FAILED: ${failed}`);
console.log(`TOTAL: ${passed + failed}`);
console.log("==============================");

if (failed > 0) {
    process.exitCode = 1;
}