import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";

import {
  OTP_POLICY,
  generateOtp,
  hashOtp,
  verifyOtp,
} from "../../src/server/security/otp.ts";

process.env.AUTH_OTP_PEPPER =
  randomBytes(32).toString("hex");

const context = {
  challengeId: randomUUID(),
  email: "otp-test@example.invalid",
  purpose: "registration",
};

let passed = 0;

function pass(name) {
  passed += 1;
  console.log(`${passed}. ${name}: PASS`);
}

for (let i = 0; i < 1000; i += 1) {
  assert.match(generateOtp(), /^[0-9]{6}$/);
}
pass("OTP generation format");

const code = generateOtp();
const hash = hashOtp(code, context);

assert.match(hash, /^[a-f0-9]{64}$/);
pass("HMAC-SHA256 hash format");

assert.notEqual(hash, code);
pass("Plaintext OTP not returned as hash");

assert.equal(verifyOtp(code, hash, context), true);
pass("Correct OTP verification");

const wrongCode = code === "000000"
  ? "000001"
  : "000000";

assert.equal(
  verifyOtp(wrongCode, hash, context),
  false,
);
pass("Incorrect OTP rejection");

assert.equal(
  verifyOtp(code, hash, {
    ...context,
    challengeId: randomUUID(),
  }),
  false,
);
pass("Challenge isolation");

assert.equal(
  verifyOtp(code, hash, {
    ...context,
    email: "another@example.invalid",
  }),
  false,
);
pass("Email binding");

assert.equal(
  verifyOtp(code, hash, {
    ...context,
    purpose: "password_reset",
  }),
  false,
);
pass("Purpose isolation");

assert.equal(
  verifyOtp("12345", hash, context),
  false,
);
pass("Invalid OTP length rejection");

assert.equal(
  verifyOtp("abcdef", hash, context),
  false,
);
pass("Non-numeric OTP rejection");

assert.equal(
  verifyOtp(code, "invalid-hash", context),
  false,
);
pass("Malformed hash rejection");

assert.throws(
  () => hashOtp(code, {
    ...context,
    email: "INVALID-EMAIL",
  }),
  { message: "OTP_CONTEXT_INVALID" },
);
pass("Invalid context rejection");

assert.throws(
  () => hashOtp(code, {
    ...context,
    purpose: "unsupported",
  }),
  { message: "OTP_CONTEXT_INVALID" },
);
pass("Unsupported purpose rejection");

const originalPepper = process.env.AUTH_OTP_PEPPER;

process.env.AUTH_OTP_PEPPER =
  randomBytes(32).toString("hex");

assert.equal(
  verifyOtp(code, hash, context),
  false,
);
pass("Secret pepper isolation");

delete process.env.AUTH_OTP_PEPPER;

assert.throws(
  () => hashOtp(code, context),
  { message: "OTP_CONFIGURATION_INVALID" },
);
pass("Missing secret fail-closed");

process.env.AUTH_OTP_PEPPER = "invalid";

assert.throws(
  () => hashOtp(code, context),
  { message: "OTP_CONFIGURATION_INVALID" },
);
pass("Invalid secret fail-closed");

process.env.AUTH_OTP_PEPPER = originalPepper;

assert.equal(OTP_POLICY.length, 6);
assert.equal(OTP_POLICY.expirySeconds, 600);
assert.equal(OTP_POLICY.maxAttempts, 5);
assert.equal(OTP_POLICY.resendCooldownSeconds, 60);

pass("OTP security policy configuration");

assert.equal(passed, 17);

console.log(`OTP security tests: ${passed}/17 PASS`);
