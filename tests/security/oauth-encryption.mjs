import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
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

process.env.AUTH_OAUTH_ENCRYPTION_KEY =
  randomBytes(32).toString("hex");

const {
  createOAuthTransaction
} = await import(
  "../../src/server/security/oauth.ts"
);

const {
  encryptOAuthVerifier,
  decryptOAuthVerifier
} = await import(
  "../../src/server/security/oauth-encryption.ts"
);

const transaction = createOAuthTransaction();

const { verifier, stateHash } = transaction;

const encrypted = encryptOAuthVerifier(
  verifier,
  stateHash
);

let passed = 0;

function test(name, operation) {
  operation();
  passed++;
  console.log(`${name}: PASS`);
}

test("01 Encryption round trip", () => {
  assert.equal(
    decryptOAuthVerifier(
      encrypted,
      stateHash
    ),
    verifier
  );
});

test("02 Plaintext not exposed", () => {
  assert.ok(!encrypted.includes(verifier));
});

test("03 Random IV uniqueness", () => {
  assert.notEqual(
    encryptOAuthVerifier(
      verifier,
      stateHash
    ),
    encrypted
  );
});

test("04 Wrong state binding rejected", () => {
  assert.throws(
    () => decryptOAuthVerifier(
      encrypted,
      createOAuthTransaction().stateHash
    )
  );
});

test("05 Ciphertext tampering rejected", () => {
  const last = encrypted.at(-1);

  const tampered =
    encrypted.slice(0, -1) +
    (last === "0" ? "1" : "0");

  assert.throws(
    () => decryptOAuthVerifier(
      tampered,
      stateHash
    )
  );
});

test("06 Authentication tag tampering rejected", () => {
  const parts = encrypted.split(".");

  parts[2] =
    (parts[2][0] === "0" ? "1" : "0") +
    parts[2].slice(1);

  assert.throws(
    () => decryptOAuthVerifier(
      parts.join("."),
      stateHash
    )
  );
});

test("07 Wrong encryption key rejected", () => {
  const original =
    process.env.AUTH_OAUTH_ENCRYPTION_KEY;

  try {
    process.env.AUTH_OAUTH_ENCRYPTION_KEY =
      randomBytes(32).toString("hex");

    assert.throws(
      () => decryptOAuthVerifier(
        encrypted,
        stateHash
      )
    );
  } finally {
    process.env.AUTH_OAUTH_ENCRYPTION_KEY =
      original;
  }
});

test("08 Malformed ciphertext rejected", () => {
  for (const value of [
    "",
    "invalid",
    encrypted + ".extra",
    encrypted.slice(0, -2)
  ]) {
    assert.throws(
      () => decryptOAuthVerifier(
        value,
        stateHash
      )
    );
  }
});

test("09 Invalid verifier rejected", () => {
  assert.throws(
    () => encryptOAuthVerifier(
      "invalid",
      stateHash
    )
  );
});

test("10 Missing encryption key fails closed", () => {
  const original =
    process.env.AUTH_OAUTH_ENCRYPTION_KEY;

  try {
    delete process.env.AUTH_OAUTH_ENCRYPTION_KEY;

    assert.throws(
      () => encryptOAuthVerifier(
        verifier,
        stateHash
      )
    );

    assert.throws(
      () => decryptOAuthVerifier(
        encrypted,
        stateHash
      )
    );
  } finally {
    process.env.AUTH_OAUTH_ENCRYPTION_KEY =
      original;
  }
});

assert.equal(passed, 10);

console.log(
  `OAUTH VERIFIER ENCRYPTION: ${passed}/10 PASS`
);
