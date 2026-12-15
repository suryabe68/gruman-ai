
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith(".") &&
      !/\.(ts|js|mjs|json)$/.test(specifier) &&
      context.parentURL?.includes("/src/server/")
    ) {
      const candidate = new URL(
        `${specifier}.ts`,
        context.parentURL,
      );

      if (existsSync(candidate)) {
        return nextResolve(candidate.href, context);
      }
    }

    return nextResolve(specifier, context);
  },
});

Object.assign(process.env, {
  NODE_ENV: "test",
  EMAIL_DELIVERY_MODE: "mock",
  EMAIL_AUTH_PROVIDER: "ses",
  EMAIL_NOTIFICATION_PROVIDER: "brevo",
  EMAIL_PAID_FALLBACK_ENABLED: "false",
  AWS_SES_REGION: "ap-south-1",
});

const { sendMockEmail } = await import(
  "../../src/server/services/email/gateway.ts"
);

const { resolveEmailProvider } = await import(
  "../../src/server/services/email/policy.ts"
);

const { createSesEmailProvider } = await import(
  "../../src/server/providers/email/ses.ts"
);

const { createBrevoEmailProvider } = await import(
  "../../src/server/providers/email/brevo.ts"
);

const routes = Object.freeze({
  registration_otp: "ses",
  password_reset: "ses",
  payment_confirmation: "ses",
  security_alert: "ses",
  welcome: "brevo",
  low_credit: "brevo",
  product_update: "brevo",
  marketing: "brevo",
});

const message = Object.freeze({
  purpose: "registration_otp",
  to: "test@example.invalid",
  subject: "Security test",
  text: "Synthetic test content",
});

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;

  console.log(
    `${String(passed).padStart(2, "0")} ${name}: PASS`,
  );
}

// 01–08: Provider routing policy.

for (const [purpose, provider] of Object.entries(routes)) {
  await test(`Provider routing: ${purpose}`, async () => {
    assert.equal(
      resolveEmailProvider(purpose),
      provider,
    );
  });
}

// 09: Authorized mock delivery.

await test("Registration OTP mock delivery", async () => {
  const result = await sendMockEmail(message);

  assert.equal(result.provider, "ses");
  assert.equal(result.status, "mock");
  assert.ok(result.messageId);
  assert.ok(Object.isFrozen(result));
});

// 10–16: Unauthorized notification delivery.

for (const purpose of Object.keys(routes)) {
  if (purpose === "registration_otp") continue;

  await test(`Eligibility gate: ${purpose}`, async () => {
    await assert.rejects(
      sendMockEmail({
        ...message,
        purpose,
      }),
      /EMAIL_ELIGIBILITY_VERIFICATION_REQUIRED/,
    );
  });
}

// 17–23: Message and routing validation.

await test("Invalid recipient rejected", async () => {
  await assert.rejects(
    sendMockEmail({
      ...message,
      to: "invalid-email",
    }),
    /EMAIL_MESSAGE_INVALID/,
  );
});

await test("Header injection rejected", async () => {
  await assert.rejects(
    sendMockEmail({
      ...message,
      subject: "Test\r\nBcc: other@example.invalid",
    }),
    /EMAIL_MESSAGE_INVALID/,
  );
});

await test("Subject control character rejected", async () => {
  await assert.rejects(
    sendMockEmail({
      ...message,
      subject: "Test\u0001",
    }),
    /EMAIL_MESSAGE_INVALID/,
  );
});

await test("Unknown message purpose rejected", async () => {
  await assert.rejects(
    sendMockEmail({
      ...message,
      purpose: "__proto__",
    }),
    /EMAIL_MESSAGE_INVALID/,
  );
});

await test("Unknown routing purpose rejected", async () => {
  assert.throws(
    () => resolveEmailProvider("__proto__"),
    /EMAIL_PURPOSE_INVALID/,
  );
});

await test("Oversized message rejected", async () => {
  await assert.rejects(
    sendMockEmail({
      ...message,
      text: "a".repeat(20001),
    }),
    /EMAIL_MESSAGE_INVALID/,
  );
});

await test("Eligibility field injection rejected", async () => {
  await assert.rejects(
    sendMockEmail({
      ...message,
      isPayingCustomer: true,
      paymentVerified: true,
    }),
    /EMAIL_MESSAGE_INVALID/,
  );
});

// 24–28: Live provider restrictions.

await test("SES live delivery blocked", async () => {
  await assert.rejects(
    createSesEmailProvider().send(message),
    /SES_LIVE_DELIVERY_NOT_APPROVED/,
  );
});

await test("SES marketing rejected", async () => {
  await assert.rejects(
    createSesEmailProvider().send({
      ...message,
      purpose: "marketing",
    }),
    /SES_PURPOSE_NOT_ALLOWED/,
  );
});

await test("Brevo live delivery blocked", async () => {
  await assert.rejects(
    createBrevoEmailProvider().send({
      ...message,
      purpose: "welcome",
    }),
    /BREVO_LIVE_DELIVERY_NOT_APPROVED/,
  );
});

await test("Brevo OTP rejected", async () => {
  await assert.rejects(
    createBrevoEmailProvider().send(message),
    /BREVO_PURPOSE_NOT_ALLOWED/,
  );
});

await test("Brevo marketing blocked", async () => {
  await assert.rejects(
    createBrevoEmailProvider().send({
      ...message,
      purpose: "marketing",
    }),
    /BREVO_PURPOSE_NOT_ALLOWED/,
  );
});

// 29–32: Environment and configuration gates.

await test("Paid fallback configuration rejected", async () => {
  process.env.EMAIL_PAID_FALLBACK_ENABLED = "true";

  try {
    await assert.rejects(
      sendMockEmail(message),
      /EMAIL_CONFIGURATION_INVALID/,
    );
  } finally {
    process.env.EMAIL_PAID_FALLBACK_ENABLED = "false";
  }
});

await test("Live environment override rejected", async () => {
  process.env.EMAIL_DELIVERY_MODE = "live";

  try {
    await assert.rejects(
      sendMockEmail(message),
      /EMAIL_CONFIGURATION_INVALID/,
    );
  } finally {
    process.env.EMAIL_DELIVERY_MODE = "mock";
  }
});

await test("Production mock delivery rejected", async () => {
  process.env.NODE_ENV = "production";

  try {
    await assert.rejects(
      sendMockEmail(message),
      /EMAIL_GATEWAY_NOT_ENABLED/,
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

await test("Development mock delivery rejected", async () => {
  process.env.NODE_ENV = "development";

  try {
    await assert.rejects(
      sendMockEmail(message),
      /EMAIL_GATEWAY_NOT_ENABLED/,
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

assert.equal(passed, 32);

console.log("");
console.log(`EMAIL SECURITY TESTS: ${passed}/32 PASS`);
console.log("Provider routing policy: VERIFIED");
console.log("Unauthorized notification delivery: BLOCKED");
console.log("Live provider activation: BLOCKED");
console.log("External email requests: NOT EXECUTED");
console.log("EMAIL REGRESSION CORRECTION: PASS");
