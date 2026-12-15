import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

process.env.NODE_ENV = "test";

const srcRoot = pathToFileURL(
  path.resolve("src") + path.sep
).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return {
        url: "data:text/javascript,export{}",
        shortCircuit: true
      };
    }

    if (
      context.parentURL?.startsWith(srcRoot) &&
      specifier.startsWith(".") &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      return nextResolve(
        specifier + ".ts",
        context
      );
    }

    return nextResolve(specifier, context);
  }
});

const {
  createOAuthTransaction
} = await import(
  "../../src/server/security/oauth.ts"
);

const {
  validateGoogleIdentityClaims
} = await import(
  "../../src/server/providers/oauth/google-token.ts"
);

const transaction = createOAuthTransaction();

const clientId =
  "synthetic-test.apps.googleusercontent.com";

const now = Math.floor(Date.now() / 1000);

const base = {
  iss: "https://accounts.google.com",
  aud: clientId,
  azp: clientId,
  sub: "123456789012345678901",
  email_verified: true,
  nonce: transaction.nonce,
  name: "Synthetic User",
  iat: now,
  exp: now + 3600
};

const cases = [
  ["Gmail identity", {
    email: "synthetic@gmail.com"
  }, true],

  ["Normalized Gmail identity", {
    email: "Synthetic@GMAIL.COM"
  }, true],

  ["Matching hosted domain", {
    email: "synthetic@example.invalid",
    hd: "example.invalid"
  }, true],

  ["External email without hosted domain", {
    email: "synthetic@example.invalid"
  }, false],

  ["Mismatched hosted domain", {
    email: "synthetic@example.invalid",
    hd: "different.invalid"
  }, false],

  ["Gmail suffix impersonation", {
    email: "synthetic@gmail.com.example.invalid"
  }, false],

  ["Invalid hosted domain type", {
    email: "synthetic@example.invalid",
    hd: true
  }, false],

  ["Empty hosted domain", {
    email: "synthetic@example.invalid",
    hd: ""
  }, false]
];

let passed = 0;

for (const [name, overrides, expected] of cases) {
  const identity = validateGoogleIdentityClaims(
    { ...base, ...overrides },
    transaction.nonceHash,
    clientId
  );

  assert.equal(
    identity.emailAuthoritative,
    expected
  );

  passed++;
  console.log(`${name}: PASS`);
}

assert.equal(passed, 8);

console.log(
  `GOOGLE EMAIL AUTHORITY: ${passed}/8 PASS`
);
