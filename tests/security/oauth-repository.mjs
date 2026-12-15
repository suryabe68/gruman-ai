import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";

Object.assign(
  process.env,
  parseEnv(readFileSync(".env.local", "utf8"))
);

process.env.NODE_ENV = "test";

process.env.AUTH_OAUTH_ENCRYPTION_KEY =
  randomBytes(32).toString("hex");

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

    if (context.parentURL?.startsWith(srcRoot)) {
      if (specifier.startsWith("@/")) {
        return nextResolve(
          new URL(
            specifier.slice(2) + ".ts",
            srcRoot
          ).href,
          context
        );
      }

      if (
        specifier.startsWith(".") &&
        !/\.[a-z]+$/i.test(specifier)
      ) {
        return nextResolve(
          specifier + ".ts",
          context
        );
      }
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
  createOAuthBrowserBinding
} = await import(
  "../../src/server/security/oauth-cookie.ts"
);

const {
  encryptOAuthVerifier,
  decryptOAuthVerifier
} = await import(
  "../../src/server/security/oauth-encryption.ts"
);

const {
  createStoredOAuthTransaction,
  consumeStoredOAuthTransaction
} = await import(
  "../../src/server/repositories/oauth.ts"
);

const transaction = createOAuthTransaction();
const browser = createOAuthBrowserBinding();

const encrypted = encryptOAuthVerifier(
  transaction.verifier,
  transaction.stateHash
);

const input = {
  stateHash: transaction.stateHash,
  nonceHash: transaction.nonceHash,
  browserHash: browser.tokenHash,
  verifierCiphertext: encrypted,
  redirectPath: "/workspace"
};

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

function adminSql(sql) {
  return execFileSync(
    "docker",
    [
      "exec", "-i", "gruman-postgres",
      "sh", "-c",
      'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -w -h 127.0.0.1 -U gruman_local_admin -d gruman_ai -v ON_ERROR_STOP=1 -Atq'
    ],
    {
      input: sql,
      encoding: "utf8"
    }
  ).trim();
}

let transactionId;

try {
  await test("01 Runtime OAuth creation", async () => {
    transactionId =
      await createStoredOAuthTransaction(input);

    assert.match(
      transactionId || "",
      /^[0-9a-f-]{36}$/
    );
  });

  await test("02 Duplicate state rejected", async () => {
    assert.equal(
      await createStoredOAuthTransaction(input),
      null
    );
  });

  await test("03 Wrong browser rejected", async () => {
    assert.equal(
      await consumeStoredOAuthTransaction(
        transaction.stateHash,
        randomBytes(32).toString("hex")
      ),
      null
    );
  });

  let winner;

  await test("04 Concurrent consumption", async () => {
    const results = await Promise.all([
      consumeStoredOAuthTransaction(
        transaction.stateHash,
        browser.tokenHash
      ),
      consumeStoredOAuthTransaction(
        transaction.stateHash,
        browser.tokenHash
      )
    ]);

    const accepted = results.filter(Boolean);

    assert.equal(accepted.length, 1);
    assert.equal(
      results.filter(value => value === null).length,
      1
    );

    winner = accepted[0];
  });

  await test("05 Transaction identity integrity", async () => {
    assert.equal(
      winner.transactionId,
      transactionId
    );

    assert.equal(
      winner.nonceHash,
      transaction.nonceHash
    );

    assert.equal(
      winner.redirectPath,
      "/workspace"
    );
  });

  await test("06 Stored verifier decryption", async () => {
    assert.equal(
      decryptOAuthVerifier(
        winner.verifierCiphertext,
        transaction.stateHash
      ),
      transaction.verifier
    );
  });

  await test("07 Committed replay rejected", async () => {
    assert.equal(
      await consumeStoredOAuthTransaction(
        transaction.stateHash,
        browser.tokenHash
      ),
      null
    );
  });

  await test("08 Unknown transaction rejected", async () => {
    assert.equal(
      await consumeStoredOAuthTransaction(
        randomBytes(32).toString("hex"),
        browser.tokenHash
      ),
      null
    );
  });

  await test("09 Invalid redirect rejected", async () => {
    assert.equal(
      await createStoredOAuthTransaction({
        ...input,
        stateHash: randomBytes(32).toString("hex"),
        redirectPath: "https://example.invalid"
      }),
      null
    );
  });

  await test("10 Consumption persisted", async () => {
    assert.match(
      transaction.stateHash,
      /^[0-9a-f]{64}$/
    );

    const count = adminSql(`
      SELECT count(*)
      FROM gruman_security.oauth_transactions
      WHERE state_hash = '${transaction.stateHash}'
        AND consumed_at IS NOT NULL;
    `);

    assert.equal(count, "1");
  });

} finally {
  assert.match(
    transaction.stateHash,
    /^[0-9a-f]{64}$/
  );

  adminSql(`
    DELETE FROM gruman_security.oauth_transactions
    WHERE state_hash = '${transaction.stateHash}';
  `);

  const remaining = adminSql(`
    SELECT count(*)
    FROM gruman_security.oauth_transactions
    WHERE state_hash = '${transaction.stateHash}';
  `);

  assert.equal(remaining, "0");

  console.log("Synthetic OAuth transaction cleanup: PASS");
}

assert.equal(passed, 10);

console.log(
  `OAUTH REPOSITORY INTEGRATION: ${passed}/10 PASS`
);

process.exit(0);
