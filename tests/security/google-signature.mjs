import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

import {
  generateKeyPair,
  SignJWT,
  exportJWK,
  createLocalJWKSet
} from "jose";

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
  verifySyntheticGoogleIdToken,
  verifyGoogleIdToken
} = await import(
  "../../src/server/providers/oauth/google-token.ts"
);

const transaction = createOAuthTransaction();

const trusted = await generateKeyPair("RS256", {
  modulusLength: 2048
});

const untrusted = await generateKeyPair("RS256", {
  modulusLength: 2048
});

const publicJwk = await exportJWK(
  trusted.publicKey
);

const keyResolver = createLocalJWKSet({
  keys: [{
    ...publicJwk,
    kid: "synthetic-key",
    alg: "RS256",
    use: "sig"
  }]
});

const clientId =
  "synthetic-test.apps.googleusercontent.com";

const now = Math.floor(Date.now() / 1000);

const claims = {
  iss: "https://accounts.google.com",
  aud: clientId,
  azp: clientId,
  sub: "123456789012345678901",
  email: "synthetic@example.invalid",
  email_verified: true,
  nonce: transaction.nonce,
  name: "Synthetic User",
  iat: now,
  exp: now + 3600
};

async function sign(
  overrides = {},
  key = trusted.privateKey,
  kid = "synthetic-key"
) {
  return new SignJWT({
    ...claims,
    ...overrides
  })
    .setProtectedHeader({
      alg: "RS256",
      kid
    })
    .sign(key);
}

async function verify(token) {
  return verifySyntheticGoogleIdToken(
    token,
    transaction.nonceHash,
    clientId,
    keyResolver
  );
}

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

const validToken = await sign();

await test("01 Valid RSA signature", async () => {
  const identity = await verify(validToken);

  assert.equal(identity.subject, claims.sub);
  assert.equal(identity.email, claims.email);
});

await test("02 Untrusted signing key rejected", async () => {
  const token = await sign(
    {},
    untrusted.privateKey
  );

  await assert.rejects(() => verify(token));
});

await test("03 Modified payload rejected", async () => {
  const [header, payload, signature] =
    validToken.split(".");

  const decoded = JSON.parse(
    Buffer.from(payload, "base64url")
      .toString("utf8")
  );

  decoded.email = "modified@example.invalid";

  const modified = Buffer.from(
    JSON.stringify(decoded)
  ).toString("base64url");

  await assert.rejects(
    () => verify(
      `${header}.${modified}.${signature}`
    )
  );
});

await test("04 Modified signature rejected", async () => {
  const [header, payload, signature] =
    validToken.split(".");

  const bytes = Buffer.from(
    signature,
    "base64url"
  );

  bytes[0] ^= 1;

  await assert.rejects(
    () => verify(
      `${header}.${payload}.${bytes.toString("base64url")}`
    )
  );
});

await test("05 Unknown key ID rejected", async () => {
  const token = await sign(
    {},
    trusted.privateKey,
    "unknown-key"
  );

  await assert.rejects(() => verify(token));
});

await test("06 Unsigned JWT rejected", async () => {
  const header = Buffer.from(
    JSON.stringify({ alg: "none" })
  ).toString("base64url");

  const payload = Buffer.from(
    JSON.stringify(claims)
  ).toString("base64url");

  await assert.rejects(
    () => verify(`${header}.${payload}.`)
  );
});

await test("07 HS256 algorithm rejected", async () => {
  const token = await new SignJWT(claims)
    .setProtectedHeader({
      alg: "HS256",
      kid: "synthetic-key"
    })
    .sign(new Uint8Array(32));

  await assert.rejects(() => verify(token));
});

const rejectedClaims = [
  ["08 Signed wrong issuer", {
    iss: "https://example.invalid"
  }],
  ["09 Signed wrong audience", {
    aud: "wrong-client"
  }],
  ["10 Signed expired token", {
    exp: now - 120
  }],
  ["11 Signed wrong nonce", {
    nonce: createOAuthTransaction().nonce
  }],
  ["12 Signed unverified email", {
    email_verified: false
  }],
  ["13 Signed stale token", {
    iat: now - 900
  }],
  ["14 Signed wrong authorized party", {
    azp: "wrong-client"
  }],
  ["15 Signed future token", {
    iat: now + 300
  }],
  ["16 Signed missing subject", {
    sub: undefined
  }]
];

for (const [name, overrides] of rejectedClaims) {
  await test(name, async () => {
    const token = await sign(overrides);

    await assert.rejects(
      () => verify(token)
    );
  });
}

await test("17 Synthetic verifier disabled in production", async () => {
  process.env.NODE_ENV = "production";

  try {
    await assert.rejects(
      () => verify(validToken),
      /SYNTHETIC_VERIFICATION_DISABLED/
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

await test("18 Live verifier remains blocked", async () => {
  await assert.rejects(
    () => verifyGoogleIdToken(
      validToken,
      transaction.nonceHash
    ),
    /GOOGLE_LIVE_EXCHANGE_NOT_ENABLED/
  );
});

assert.equal(passed, 18);

console.log(
  `GOOGLE JWT SIGNATURE SECURITY: ${passed}/18 PASS`
);
