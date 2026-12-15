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
  generateOAuthState,
  generateOAuthNonce,
  generatePkceVerifier,
  isValidOAuthToken,
  createPkceChallenge,
  hashOAuthToken,
  verifyOAuthToken,
  createOAuthTransaction,
} = await import(
  "../../src/server/security/oauth.ts"
);

let passed = 0;

function test(name, operation) {
  operation();
  passed++;
  console.log(`${name}: PASS`);
}

const state = generateOAuthState();
const nonce = generateOAuthNonce();
const verifier = generatePkceVerifier();

test("01 State format", () => {
  assert.equal(isValidOAuthToken(state), true);
});

test("02 Nonce format", () => {
  assert.equal(isValidOAuthToken(nonce), true);
});

test("03 PKCE verifier format", () => {
  assert.equal(isValidOAuthToken(verifier), true);
});

test("04 State uniqueness", () => {
  const values = new Set(
    Array.from(
      { length: 1000 },
      generateOAuthState
    )
  );

  assert.equal(values.size, 1000);
});

test("05 PKCE S256 reference vector", () => {
  assert.equal(
    createPkceChallenge(
      "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
    ),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
  );
});

test("06 Invalid verifier rejected", () => {
  assert.throws(
    () => createPkceChallenge("invalid")
  );
});

test("07 State hash format", () => {
  assert.match(
    hashOAuthToken(state),
    /^[0-9a-f]{64}$/
  );
});

test("08 Correct state verification", () => {
  assert.equal(
    verifyOAuthToken(state, hashOAuthToken(state)),
    true
  );
});

test("09 Incorrect state rejected", () => {
  assert.equal(
    verifyOAuthToken(
      generateOAuthState(),
      hashOAuthToken(state)
    ),
    false
  );
});

test("10 Malformed hash rejected", () => {
  assert.equal(
    verifyOAuthToken(state, "invalid"),
    false
  );
});

test("11 Malformed token rejected", () => {
  for (const value of [
    null,
    undefined,
    123,
    "",
    "invalid",
    state + "=",
    state + "\n"
  ]) {
    assert.equal(
      isValidOAuthToken(value),
      false
    );
  }
});

test("12 Transaction field integrity", () => {
  const transaction = createOAuthTransaction();

  assert.equal(
    transaction.stateHash,
    hashOAuthToken(transaction.state)
  );

  assert.equal(
    transaction.nonceHash,
    hashOAuthToken(transaction.nonce)
  );

  assert.equal(
    transaction.challenge,
    createPkceChallenge(transaction.verifier)
  );

  assert.equal(
    new Set([
      transaction.state,
      transaction.nonce,
      transaction.verifier
    ]).size,
    3
  );
});

test("13 Transaction expiry", () => {
  const transaction = createOAuthTransaction();

  const remaining =
    transaction.expiresAt.getTime() - Date.now();

  assert.ok(
    remaining > 590000 &&
    remaining <= 600000
  );
});

test("14 Transaction object frozen", () => {
  assert.equal(
    Object.isFrozen(createOAuthTransaction()),
    true
  );
});

assert.equal(passed, 14);

console.log(
  `OAUTH SECURITY UTILITIES: ${passed}/14 PASS`
);
