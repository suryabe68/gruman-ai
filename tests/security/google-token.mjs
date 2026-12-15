import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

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

process.env.NODE_ENV = "test";

const {
  createOAuthTransaction,
} = await import(
  "../../src/server/security/oauth.ts"
);

const {
  validateGoogleIdentityClaims,
  exchangeGoogleAuthorizationCode,
  verifyGoogleIdToken,
} = await import(
  "../../src/server/providers/oauth/google-token.ts"
);

const transaction = createOAuthTransaction();

const clientId =
  "synthetic-test.apps.googleusercontent.com";

const now = Math.floor(Date.now() / 1000);

const claims = {
  iss: "https://accounts.google.com",
  aud: clientId,
  azp: clientId,
  sub: "123456789012345678901",
  email: "Synthetic@Example.invalid",
  email_verified: true,
  nonce: transaction.nonce,
  name: "Synthetic User",
  iat: now,
  exp: now + 3600,
};

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

function validate(overrides = {}) {
  return validateGoogleIdentityClaims(
    { ...claims, ...overrides },
    transaction.nonceHash,
    clientId
  );
}

await test("01 Valid identity claims", () => {
  const identity = validate();

  assert.equal(identity.provider, "google");
  assert.equal(identity.subject, claims.sub);
  assert.equal(
    identity.email,
    "synthetic@example.invalid"
  );
});

const rejectedClaims = [
  ["02 Wrong issuer", {
    iss: "https://example.invalid"
  }],
  ["03 Wrong audience", {
    aud: "another-client"
  }],
  ["04 Multiple audiences rejected", {
    aud: [clientId, "another-client"]
  }],
  ["05 Wrong authorized party", {
    azp: "another-client"
  }],
  ["06 Expired token", {
    exp: now - 1
  }],
  ["07 Future issued-at time", {
    iat: now + 300
  }],
  ["08 Stale issued-at time", {
    iat: now - 900
  }],
  ["09 Missing subject", {
    sub: undefined
  }],
  ["10 Invalid subject", {
    sub: "invalid subject"
  }],
  ["11 Unverified email", {
    email_verified: false
  }],
  ["12 Invalid verification type", {
    email_verified: "true"
  }],
  ["13 Invalid email", {
    email: "invalid"
  }],
  ["14 Missing nonce", {
    nonce: undefined
  }],
  ["15 Wrong nonce", {
    nonce: createOAuthTransaction().nonce
  }],
];

for (const [name, overrides] of rejectedClaims) {
  await test(name, () => {
    assert.throws(
      () => validate(overrides),
      /GOOGLE_IDENTITY_REJECTED/
    );
  });
}

await test("16 Unsafe display name fallback", () => {
  assert.equal(
    validate({
      name: "Invalid\u0000Name"
    }).fullName,
    "Google User"
  );
});

await test("17 Verified identity immutable", () => {
  assert.equal(
    Object.isFrozen(validate()),
    true
  );
});

let networkCalls = 0;

const originalFetch = globalThis.fetch;

globalThis.fetch = async () => {
  networkCalls++;
  throw new Error("UNEXPECTED_NETWORK_CALL");
};

try {
  await test("18 Invalid authorization code rejected", async () => {
    await assert.rejects(
      exchangeGoogleAuthorizationCode(
        "",
        transaction.verifier
      ),
      /INVALID_GOOGLE_AUTHORIZATION/
    );
  });

  await test("19 Live token exchange blocked", async () => {
    await assert.rejects(
      exchangeGoogleAuthorizationCode(
        "synthetic-code",
        transaction.verifier
      ),
      /GOOGLE_LIVE_EXCHANGE_NOT_ENABLED/
    );
  });

  await test("20 Malformed ID token rejected", async () => {
    await assert.rejects(
      verifyGoogleIdToken(
        "invalid",
        transaction.nonceHash
      ),
      /INVALID_GOOGLE_ID_TOKEN/
    );
  });

  await test("21 Live signature verification blocked", async () => {
    await assert.rejects(
      verifyGoogleIdToken(
        "aaa.bbb.ccc",
        transaction.nonceHash
      ),
      /GOOGLE_LIVE_EXCHANGE_NOT_ENABLED/
    );
  });

  await test("22 External network calls prevented", () => {
    assert.equal(networkCalls, 0);
  });

} finally {
  globalThis.fetch = originalFetch;
}

assert.equal(passed, 22);

console.log(
  `GOOGLE TOKEN SECURITY: ${passed}/22 PASS`
);
