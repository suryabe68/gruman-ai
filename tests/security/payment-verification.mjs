import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";

import {
    verifyCheckoutSignature,
    verifyWebhookSignature,
    MAX_WEBHOOK_BYTES,
} from "../../src/server/services/payment/payment-signature.ts";

import {
    validateSignedPaymentWebhook,
} from "../../src/server/services/payment/webhook-validation.ts";

import {
    evaluateSyntheticPaymentVerification,
} from "../../src/server/services/payment/payment-verification.ts";

import {
    assertWebhookRuntimeEnabled,
    getWebhookRuntimeStatus,
} from "../../src/server/security/webhook-policy.ts";

import {
    recordPaymentEvent,
    getPaymentEventRecoveryPolicy,
} from "../../src/server/repositories/payment-events.ts";

// Synthetic test credentials only.
// Never load actual Razorpay credentials.

process.env.NODE_ENV = "test";
process.env.PAYMENT_PROVIDER = "razorpay";
process.env.PAYMENT_MODE = "test";
process.env.PAYMENT_LIVE_ENABLED = "false";

process.env.RAZORPAY_KEY_ID = [
    "rzp",
    "test",
    "SyntheticFixture01",
].join("_");

process.env.RAZORPAY_KEY_SECRET =
    "synthetic_checkout_secret_123456";

process.env.RAZORPAY_WEBHOOK_SECRET =
    "synthetic_webhook_secret_987654";

const checkoutSecret =
    process.env.RAZORPAY_KEY_SECRET;

const webhookSecret =
    process.env.RAZORPAY_WEBHOOK_SECRET;

const accountId = "acc_SyntheticMerchant123";
const orderId = "order_SyntheticOrder123";
const paymentId = "pay_SyntheticPayment123";
const eventId = "evt_synthetic_123";

function sign(payload, secret = webhookSecret) {

    return createHmac("sha256", secret)
        .update(payload)
        .digest("hex");
}

function makePayload() {

    return {

        entity: "event",

        account_id: accountId,

        event: "payment.captured",

        created_at: 1800000001,

        payload: {

            payment: {

                entity: {

                    id: paymentId,

                    entity: "payment",

                    order_id: orderId,

                    amount: 99900,

                    currency: "INR",

                    status: "captured",

                    captured: true,

                    created_at: 1800000000,
                },
            },
        },
    };
}

function verifyPayload(payload = makePayload()) {

    const body = Buffer.from(
        JSON.stringify(payload),
        "utf8"
    );

    return validateSignedPaymentWebhook(
        body,
        sign(body),
        eventId,
        accountId
    );
}

function makeOrder() {

    return {

        orderId:
            "11111111-1111-4111-8111-111111111111",

        merchantAccountId:
            "22222222-2222-4222-8222-222222222222",

        providerAccountId: accountId,

        providerOrderId: orderId,

        providerPaymentId: null,

        provider: "razorpay",

        environment: "test",

        amountMinor: "99900",

        currency: "INR",

        status: "pending",
    };
}

function makeEvidence() {

    return {

        source: "synthetic-test",

        providerAccountId: accountId,

        providerOrderId: orderId,

        providerPaymentId: paymentId,

        amountMinor: "99900",

        currency: "INR",

        status: "captured",

        captured: true,
    };
}

function assertFinancialGates(result) {

    assert.equal(result.paymentVerified, false);

    assert.equal(result.settlementVerified, false);

    assert.equal(
        result.creditAllocationAuthorized,
        false
    );

    assert.equal(
        result.providerSpendingAuthorized,
        false
    );

    assert.equal(
        result.paymentStateMutationAuthorized,
        false
    );
}

// ==========================================
// GROUP 1: CHECKOUT SIGNATURE SECURITY
// ==========================================

test("Valid checkout signature accepted", () => {

    const signature = sign(
        `${orderId}|${paymentId}`,
        checkoutSecret
    );

    assert.doesNotThrow(() =>
        verifyCheckoutSignature(
            orderId,
            paymentId,
            signature
        )
    );
});

test("Incorrect checkout signature rejected", () => {

    assert.throws(() =>
        verifyCheckoutSignature(
            orderId,
            paymentId,
            "0".repeat(64)
        )
    );
});

test("Webhook secret cannot verify checkout", () => {

    const signature = sign(
        `${orderId}|${paymentId}`,
        webhookSecret
    );

    assert.throws(() =>
        verifyCheckoutSignature(
            orderId,
            paymentId,
            signature
        )
    );
});

test("Tampered checkout order rejected", () => {

    const signature = sign(
        `${orderId}|${paymentId}`,
        checkoutSecret
    );

    assert.throws(() =>
        verifyCheckoutSignature(
            "order_DifferentOrder",
            paymentId,
            signature
        )
    );
});

test("Tampered checkout payment rejected", () => {

    const signature = sign(
        `${orderId}|${paymentId}`,
        checkoutSecret
    );

    assert.throws(() =>
        verifyCheckoutSignature(
            orderId,
            "pay_DifferentPayment",
            signature
        )
    );
});

test("Checkout signature newline rejected", () => {

    const signature = sign(
        `${orderId}|${paymentId}`,
        checkoutSecret
    );

    assert.throws(() =>
        verifyCheckoutSignature(
            orderId,
            paymentId,
            signature + "\n"
        )
    );
});

test("Checkout identifier newline rejected", () => {

    const malformedOrder = orderId + "\n";

    const signature = sign(
        `${malformedOrder}|${paymentId}`,
        checkoutSecret
    );

    assert.throws(() =>
        verifyCheckoutSignature(
            malformedOrder,
            paymentId,
            signature
        )
    );
});

// ==========================================
// GROUP 2: RAW WEBHOOK SIGNATURE SECURITY
// ==========================================

test("Valid raw webhook signature accepted", () => {

    const body = Buffer.from(
        JSON.stringify(makePayload())
    );

    assert.doesNotThrow(() =>
        verifyWebhookSignature(body, sign(body))
    );
});

test("Modified webhook body rejected", () => {

    const body = Buffer.from(
        JSON.stringify(makePayload())
    );

    const modified = Buffer.concat([
        body,
        Buffer.from(" "),
    ]);

    assert.throws(() =>
        verifyWebhookSignature(
            modified,
            sign(body)
        )
    );
});

test("Checkout secret cannot verify webhook", () => {

    const body = Buffer.from("{}");

    assert.throws(() =>
        verifyWebhookSignature(
            body,
            sign(body, checkoutSecret)
        )
    );
});

test("Webhook signature newline rejected", () => {

    const body = Buffer.from("{}");

    assert.throws(() =>
        verifyWebhookSignature(
            body,
            sign(body) + "\n"
        )
    );
});

test("Malformed webhook signatures rejected", () => {

    const body = Buffer.from("{}");

    for (const signature of [
        null,
        undefined,
        123,
        "",
        "a".repeat(63),
        "a".repeat(65),
        "g".repeat(64),
        {},
        [],
    ]) {

        assert.throws(() =>
            verifyWebhookSignature(body, signature)
        );
    }
});

test("Empty webhook body rejected", () => {

    const body = Buffer.alloc(0);

    assert.throws(() =>
        verifyWebhookSignature(body, sign(body))
    );
});

test("Oversized webhook body rejected", () => {

    const body = Buffer.alloc(
        MAX_WEBHOOK_BYTES + 1,
        65
    );

    assert.throws(() =>
        verifyWebhookSignature(body, sign(body))
    );
});

// ==========================================
// GROUP 3: SIGNED EVENT VALIDATION
// ==========================================

test("Valid captured event normalized", () => {

    const event = verifyPayload();

    assert.equal(event.amountMinor, "99900");

    assert.equal(event.providerOrderId, orderId);

    assert.equal(event.providerPaymentId, paymentId);

    assert.equal(event.signatureVerified, true);

    assert.equal(event.paymentVerified, false);

    assert.equal(event.settlementVerified, false);

    assert.equal(
        event.creditAllocationAuthorized,
        false
    );

    assert.equal(Object.isFrozen(event), true);
});

test("Wrong merchant account rejected", () => {

    const payload = makePayload();

    payload.account_id = "acc_DifferentMerchant";

    assert.throws(() => verifyPayload(payload));
});

test("Incorrect currency rejected", () => {

    const payload = makePayload();

    payload.payload.payment.entity.currency = "USD";

    assert.throws(() => verifyPayload(payload));
});

test("Invalid payment amounts rejected", () => {

    for (const amount of [
        0,
        -1,
        1.5,
        "99900",
        null,
        Number.MAX_SAFE_INTEGER + 1,
    ]) {

        const payload = makePayload();

        payload.payload.payment.entity.amount =
            amount;

        assert.throws(() => verifyPayload(payload));
    }
});

test("Capture flag mismatch rejected", () => {

    const payload = makePayload();

    payload.payload.payment.entity.captured =
        false;

    assert.throws(() => verifyPayload(payload));
});

test("Payment status mismatch rejected", () => {

    const payload = makePayload();

    payload.payload.payment.entity.status =
        "authorized";

    assert.throws(() => verifyPayload(payload));
});

test("Unsupported event type rejected", () => {

    const payload = makePayload();

    payload.event = "refund.processed";

    assert.throws(() => verifyPayload(payload));
});

test("Invalid timestamp ordering rejected", () => {

    const payload = makePayload();

    payload.payload.payment.entity.created_at =
        payload.created_at + 1;

    assert.throws(() => verifyPayload(payload));
});

test("Malformed signed JSON rejected", () => {

    const body = Buffer.from('{"invalid":');

    assert.throws(() =>
        validateSignedPaymentWebhook(
            body,
            sign(body),
            eventId,
            accountId
        )
    );
});

test("Invalid signed UTF-8 rejected", () => {

    const body = Buffer.from([0xff, 0xfe]);

    assert.throws(() =>
        validateSignedPaymentWebhook(
            body,
            sign(body),
            eventId,
            accountId
        )
    );
});

test("Event ID newline rejected", () => {

    const body = Buffer.from(
        JSON.stringify(makePayload())
    );

    assert.throws(() =>
        validateSignedPaymentWebhook(
            body,
            sign(body),
            eventId + "\n",
            accountId
        )
    );
});

// ==========================================
// GROUP 4: PAYMENT VERIFICATION DECISIONS
// ==========================================

test("Synthetic capture matches without authorization", () => {

    const result =
        evaluateSyntheticPaymentVerification(
            verifyPayload(),
            makeOrder(),
            makeEvidence()
        );

    assert.equal(
        result.decision,
        "SYNTHETIC_CAPTURE_MATCH"
    );

    assertFinancialGates(result);
});

test("Missing provider evidence holds payment", () => {

    const result =
        evaluateSyntheticPaymentVerification(
            verifyPayload(),
            makeOrder(),
            null
        );

    assert.equal(
        result.decision,
        "HOLD_FOR_RECONCILIATION"
    );

    assertFinancialGates(result);
});

test("Incorrect internal purchase amount rejected", () => {

    const order = makeOrder();

    order.amountMinor = "100";

    assert.throws(() =>
        evaluateSyntheticPaymentVerification(
            verifyPayload(),
            order,
            makeEvidence()
        )
    );
});

test("Incorrect provider evidence amount rejected", () => {

    const evidence = makeEvidence();

    evidence.amountMinor = "100";

    assert.throws(() =>
        evaluateSyntheticPaymentVerification(
            verifyPayload(),
            makeOrder(),
            evidence
        )
    );
});

test("Incorrect provider payment identity rejected", () => {

    const evidence = makeEvidence();

    evidence.providerPaymentId =
        "pay_DifferentPayment";

    assert.throws(() =>
        evaluateSyntheticPaymentVerification(
            verifyPayload(),
            makeOrder(),
            evidence
        )
    );
});

test("Incorrect internal merchant rejected", () => {

    const order = makeOrder();

    order.providerAccountId =
        "acc_DifferentMerchant";

    assert.throws(() =>
        evaluateSyntheticPaymentVerification(
            verifyPayload(),
            order,
            makeEvidence()
        )
    );
});

test("Malformed internal amounts fail safely", () => {

    for (const amount of [
        "",
        "abc",
        "-1",
        "0",
        "01",
        "1.5",
        "1e5",
        "99900\n",
        "9007199254740992",
        "9".repeat(1000),
    ]) {

        const order = makeOrder();

        order.amountMinor = amount;

        assert.throws(
            () =>
                evaluateSyntheticPaymentVerification(
                    verifyPayload(),
                    order,
                    makeEvidence()
                ),
            {
                code: "PAYMENT_VERIFICATION_INVALID",
            }
        );
    }
});

test("Authorized payment remains unverified", () => {

    const payload = makePayload();

    payload.event = "payment.authorized";

    payload.payload.payment.entity.status =
        "authorized";

    payload.payload.payment.entity.captured =
        false;

    const result =
        evaluateSyntheticPaymentVerification(
            verifyPayload(payload),
            makeOrder(),
            null
        );

    assert.equal(
        result.decision,
        "RECORD_AUTHORIZATION"
    );

    assertFinancialGates(result);
});

test("Failed attempt does not authorize mutation", () => {

    const payload = makePayload();

    payload.event = "payment.failed";

    payload.payload.payment.entity.status =
        "failed";

    payload.payload.payment.entity.captured =
        false;

    const result =
        evaluateSyntheticPaymentVerification(
            verifyPayload(payload),
            makeOrder(),
            null
        );

    assert.equal(
        result.decision,
        "RECORD_FAILED_ATTEMPT"
    );

    assertFinancialGates(result);
});

test("Already paid order cannot be downgraded", () => {

    const payload = makePayload();

    payload.event = "payment.failed";

    payload.payload.payment.entity.status =
        "failed";

    payload.payload.payment.entity.captured =
        false;

    const order = makeOrder();

    order.status = "paid";

    order.providerPaymentId = paymentId;

    const result =
        evaluateSyntheticPaymentVerification(
            verifyPayload(payload),
            order,
            null
        );

    assert.equal(
        result.decision,
        "NO_STATE_CHANGE"
    );

    assertFinancialGates(result);
});

test("Conflicting payment identity requires reconciliation", () => {

    const order = makeOrder();

    order.providerPaymentId =
        "pay_PreviousPayment";

    const result =
        evaluateSyntheticPaymentVerification(
            verifyPayload(),
            order,
            makeEvidence()
        );

    assert.equal(
        result.decision,
        "HOLD_FOR_RECONCILIATION"
    );

    assertFinancialGates(result);
});

// ==========================================
// GROUP 5: RUNTIME AND RECOVERY GATES
// ==========================================

test("All webhook runtime flags remain disabled", () => {

    const status = getWebhookRuntimeStatus();

    assert.equal(Object.isFrozen(status), true);

    for (const value of Object.values(status)) {

        assert.equal(value, false);
    }

    assert.throws(
        () => assertWebhookRuntimeEnabled(),
        {
            code: "WEBHOOK_RUNTIME_DISABLED",
        }
    );
});

test("Repository cannot record live payment events", async () => {

    await assert.rejects(
        () => recordPaymentEvent({}),
        {
            code: "WEBHOOK_RUNTIME_DISABLED",
        }
    );
});

test("Unknown commit outcome requires reconciliation", () => {

    const policy = getPaymentEventRecoveryPolicy(
        "DATABASE_COMMIT_OUTCOME_UNKNOWN"
    );

    assert.equal(
        policy.action,
        "RECONCILE_EXISTING_EVENT"
    );

    assert.equal(policy.preserveEventIdentity, true);

    assert.equal(policy.preservePayloadHash, true);

    assert.equal(
        policy.automaticPaymentRetryAllowed,
        false
    );

    assert.equal(policy.newPaymentAllowed, false);

    assert.equal(policy.creditAllocationAllowed, false);

    assert.equal(policy.providerSpendingAllowed, false);
});

test("Unknown recovery reason rejected", () => {

    assert.throws(
        () => getPaymentEventRecoveryPolicy(
            "UNRECOGNIZED_REASON"
        ),
        {
            code: "PAYMENT_EVENT_UNAVAILABLE",
        }
    );
});
// ==========================================
// GROUP 6: FINAL SECURITY HARDENING
// ==========================================

import {
    parseStrictWebhookJson,
} from "../../src/server/services/payment/strict-webhook-json.ts";

import {
    readWebhookBody,
} from "../../src/server/services/payment/webhook-body.ts";

import {
    isVerifiedPaymentEvent,
} from "../../src/server/services/payment/webhook-validation.ts";

test("Strict parser accepts valid JSON", () => {

    const value = parseStrictWebhookJson(
        '{"amount":99900,"captured":true}'
    );

    assert.equal(value.amount, 99900);
    assert.equal(value.captured, true);
});

test("Duplicate JSON keys rejected", () => {

    assert.throws(
        () => parseStrictWebhookJson(
            '{"amount":100,"amount":99900}'
        ),
        { code: "WEBHOOK_JSON_INVALID" }
    );
});

test("Escaped duplicate keys rejected", () => {

    assert.throws(
        () => parseStrictWebhookJson(
            '{"amount":100,"\\u0061mount":99900}'
        ),
        { code: "WEBHOOK_JSON_INVALID" }
    );
});

test("Nested duplicate keys rejected", () => {

    assert.throws(
        () => parseStrictWebhookJson(
            '{"payment":{"id":"a","id":"b"}}'
        ),
        { code: "WEBHOOK_JSON_INVALID" }
    );
});

test("Unsafe JSON integer rejected", () => {

    assert.throws(
        () => parseStrictWebhookJson(
            '{"amount":9007199254740993}'
        ),
        { code: "WEBHOOK_JSON_INVALID" }
    );
});

test("Rounded decimal representation rejected", () => {

    assert.throws(
        () => parseStrictWebhookJson(
            '{"amount":99900.000000000001}'
        ),
        { code: "WEBHOOK_JSON_INVALID" }
    );
});

test("Exponent representation rejected", () => {

    assert.throws(
        () => parseStrictWebhookJson(
            '{"amount":9.99e4}'
        ),
        { code: "WEBHOOK_JSON_INVALID" }
    );
});

test("Maximum safe integer preserved exactly", () => {

    const value = parseStrictWebhookJson(
        '{"amount":9007199254740991}'
    );

    assert.equal(
        value.amount,
        Number.MAX_SAFE_INTEGER
    );
});

test("Excessive nesting rejected", () => {

    const body =
        "[".repeat(40) +
        "0" +
        "]".repeat(40);

    assert.throws(
        () => parseStrictWebhookJson(body),
        { code: "WEBHOOK_JSON_INVALID" }
    );
});

test("Prototype pollution keys rejected", () => {

    for (const key of [
        "__proto__",
        "constructor",
        "prototype",
    ]) {

        assert.throws(
            () => parseStrictWebhookJson(
                `{"${key}":{}}`
            ),
            { code: "WEBHOOK_JSON_INVALID" }
        );
    }
});

test("Malformed JSON rejected", () => {

    for (const body of [
        '{"amount":01}',
        '{"amount":1,}',
        '[1,]',
        '{"amount":}',
        '{"amount":1} garbage',
        '{"amount":-0}',
        '{"amount":NaN}',
    ]) {

        assert.throws(
            () => parseStrictWebhookJson(body),
            { code: "WEBHOOK_JSON_INVALID" }
        );
    }
});

test("Signed duplicate amount rejected", () => {

    const raw = JSON.stringify(makePayload())
        .replace(
            '"amount":99900',
            '"amount":100,"amount":99900'
        );

    const body = Buffer.from(raw);

    assert.throws(
        () => validateSignedPaymentWebhook(
            body,
            sign(body),
            eventId,
            accountId
        ),
        { code: "WEBHOOK_EVENT_INVALID" }
    );
});

test("Signed rounded amount rejected", () => {

    const raw = JSON.stringify(makePayload())
        .replace(
            '"amount":99900',
            '"amount":99900.000000000001'
        );

    const body = Buffer.from(raw);

    assert.throws(
        () => validateSignedPaymentWebhook(
            body,
            sign(body),
            eventId,
            accountId
        ),
        { code: "WEBHOOK_EVENT_INVALID" }
    );
});

test("Event ID newline rejected", () => {

    const body = Buffer.from(
        JSON.stringify(makePayload())
    );

    assert.throws(
        () => validateSignedPaymentWebhook(
            body,
            sign(body),
            eventId + "\n",
            accountId
        ),
        { code: "WEBHOOK_EVENT_INVALID" }
    );
});

test("Verified event provenance recognized", () => {

    const event = verifyPayload();

    assert.equal(
        isVerifiedPaymentEvent(event),
        true
    );
});

test("Copied verified event rejected", () => {

    const copied = {
        ...verifyPayload(),
    };

    assert.equal(
        isVerifiedPaymentEvent(copied),
        false
    );

    assert.throws(
        () => evaluateSyntheticPaymentVerification(
            copied,
            makeOrder(),
            makeEvidence()
        ),
        { code: "PAYMENT_VERIFICATION_INVALID" }
    );
});

test("Frozen forged event rejected", () => {

    const forged = Object.freeze({
        ...verifyPayload(),
    });

    assert.throws(
        () => evaluateSyntheticPaymentVerification(
            forged,
            makeOrder(),
            makeEvidence()
        ),
        { code: "PAYMENT_VERIFICATION_INVALID" }
    );
});

test("Null event safely rejected", () => {

    assert.throws(
        () => evaluateSyntheticPaymentVerification(
            null,
            makeOrder(),
            makeEvidence()
        ),
        { code: "PAYMENT_VERIFICATION_INVALID" }
    );
});

// ==========================================
// GROUP 7: WEBHOOK BODY SECURITY
// ==========================================

function makeWebhookRequest(
    body,
    headers = {},
    signal
) {

    return new Request(
        "http://localhost/webhook",
        {
            method: "POST",
            headers: {
                "content-type": "application/json",
                ...headers,
            },
            body,
            duplex: "half",
            signal,
        }
    );
}

test("Valid webhook body accepted", async () => {

    const raw = '{"amount":99900}';

    const request = makeWebhookRequest(raw);

    const result = await readWebhookBody(request);

    assert.equal(
        result.toString("utf8"),
        raw
    );
});

test("Empty webhook body rejected", async () => {

    await assert.rejects(
        () => readWebhookBody(
            makeWebhookRequest("")
        ),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Oversized webhook body rejected", async () => {

    const request = makeWebhookRequest(
        "x".repeat(MAX_WEBHOOK_BYTES + 1)
    );

    await assert.rejects(
        () => readWebhookBody(request),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Compressed webhook rejected", async () => {

    const request = makeWebhookRequest(
        "{}",
        { "content-encoding": "gzip" }
    );

    await assert.rejects(
        () => readWebhookBody(request),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Invalid content type rejected", async () => {

    const request = makeWebhookRequest(
        "{}",
        { "content-type": "text/plain" }
    );

    await assert.rejects(
        () => readWebhookBody(request),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Content length mismatch rejected", async () => {

    const request = makeWebhookRequest(
        "{}",
        { "content-length": "10" }
    );

    await assert.rejects(
        () => readWebhookBody(request),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Excessive stream chunks rejected", async () => {

    let count = 0;

    const stream = new ReadableStream({

        pull(controller) {

            if (count++ < 4097) {

                controller.enqueue(
                    new Uint8Array([65])
                );

            } else {

                controller.close();
            }
        },
    });

    await assert.rejects(
        () => readWebhookBody(
            makeWebhookRequest(stream)
        ),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Empty chunk flooding rejected", async () => {

    let count = 0;

    const stream = new ReadableStream({

        pull(controller) {

            if (count++ < 4097) {

                controller.enqueue(
                    new Uint8Array(0)
                );

            } else {

                controller.close();
            }
        },
    });

    await assert.rejects(
        () => readWebhookBody(
            makeWebhookRequest(stream)
        ),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Aborted webhook request rejected", async () => {

    const controller = new AbortController();

    controller.abort();

    const request = makeWebhookRequest(
        "{}",
        {},
        controller.signal
    );

    await assert.rejects(
        () => readWebhookBody(request),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});

test("Stalled stream times out", async () => {

    const stream = new ReadableStream({
        start() {},
    });

    await assert.rejects(
        () => readWebhookBody(
            makeWebhookRequest(stream)
        ),
        { code: "WEBHOOK_BODY_INVALID" }
    );
});