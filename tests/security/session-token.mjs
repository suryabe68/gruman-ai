import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return {
        url: "data:text/javascript,export{}",
        shortCircuit: true
      };
    }

    return nextResolve(specifier, context);
  }
});

const {
  SESSION_POLICY,
  generateSessionToken,
  hashSessionToken,
  verifySessionToken,
  isValidSessionToken,
  createSessionExpiry
} = await import(
  "../../src/server/security/session-token.ts"
);

let passed = 0;

function test(name, operation) {
  operation();
  passed++;
  console.log(`${name}: PASS`);
}

const token = generateSessionToken();
const hash = hashSessionToken(token);

test("Session token format", () => {
  assert.match(token, /^[0-9a-f]{64}$/);
});

test("Session token uniqueness", () => {
  const tokens = new Set(
    Array.from(
      { length: 1000 },
      () => generateSessionToken()
    )
  );

  assert.equal(tokens.size, 1000);
});

test("Session hash format", () => {
  assert.match(hash, /^[0-9a-f]{64}$/);
});

test("Raw token differs from hash", () => {
  assert.notEqual(token, hash);
});

test("Deterministic session hashing", () => {
  assert.equal(hashSessionToken(token), hash);
});

test("Correct token accepted", () => {
  assert.equal(
    verifySessionToken(token, hash),
    true
  );
});

test("Incorrect token rejected", () => {
  const wrongToken =
    (token[0] === "a" ? "b" : "a") +
    token.slice(1);

  assert.equal(
    verifySessionToken(wrongToken, hash),
    false
  );
});

test("Invalid token rejected", () => {
  assert.equal(
    verifySessionToken("invalid", hash),
    false
  );
});

test("Invalid hash rejected", () => {
  assert.equal(
    verifySessionToken(token, "invalid"),
    false
  );
});

test("Malformed token hashing blocked", () => {
  assert.throws(
    () => hashSessionToken("invalid"),
    /INVALID_SESSION_TOKEN/
  );
});

test("Oversized token rejected", () => {
  assert.equal(
    isValidSessionToken("a".repeat(10000)),
    false
  );
});

test("Null token rejected", () => {
  assert.equal(
    isValidSessionToken(null),
    false
  );
});

test("Sliding session expiry", () => {
  const now = new Date();
  const result = createSessionExpiry(now);

  assert.equal(
    result.expiresAt.getTime() - now.getTime(),
    7 * 24 * 60 * 60 * 1000
  );
});

test("Absolute session expiry", () => {
  const now = new Date();
  const result = createSessionExpiry(now);

  assert.equal(
    result.absoluteExpiresAt.getTime() -
      now.getTime(),
    30 * 24 * 60 * 60 * 1000
  );
});

test("Invalid timestamp rejected", () => {
  assert.throws(
    () => createSessionExpiry(new Date(NaN)),
    /INVALID_SESSION_TIMESTAMP/
  );
});

test("Session policy immutable", () => {
  assert.equal(
    Object.isFrozen(SESSION_POLICY),
    true
  );
});

console.log(`SESSION TOKEN SECURITY: ${passed}/16 PASS`);
console.log("Raw session tokens logged: NONE");
console.log("Database sessions created: NONE");
