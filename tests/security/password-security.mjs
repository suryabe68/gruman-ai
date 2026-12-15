import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import {
  hashPassword,
  verifyPassword,
  validateNewPassword,
} from "../../src/server/security/password.ts";

const password = "GRUMAN-Test-Password-2026!";
let passed = 0;

function pass(name) {
  passed += 1;
  console.log(`${name}: PASS`);
}

const start = performance.now();
const hash = await hashPassword(password);
const elapsed = performance.now() - start;

assert.ok(hash.startsWith("$argon2id$"));
pass("Argon2id hash format");

assert.notEqual(hash, password);
pass("Plaintext password not returned");

assert.equal(await verifyPassword(password, hash), true);
pass("Correct password verification");

assert.equal(
  await verifyPassword("Incorrect-Password", hash),
  false,
);
pass("Incorrect password rejection");

const secondHash = await hashPassword(password);
assert.notEqual(hash, secondHash);
pass("Unique random salt");

assert.equal(validateNewPassword("short"), false);
pass("Minimum password length");

assert.equal(
  validateNewPassword("a".repeat(1025)),
  false,
);
pass("Maximum password size");

assert.equal(
  validateNewPassword("😀".repeat(257)),
  false,
);
pass("UTF-8 byte limit");

assert.equal(validateNewPassword(null), false);
assert.equal(validateNewPassword(123456), false);
assert.equal(validateNewPassword({}), false);
pass("Invalid input type rejection");

await assert.rejects(
  hashPassword("short"),
  { code: "INVALID_PASSWORD" },
);
pass("Invalid password hashing rejection");

assert.equal(
  await verifyPassword(password, "malformed-hash"),
  false,
);
pass("Malformed hash rejection");

const unsafeHash = hash.replace(
  "m=65536",
  "m=999999999",
);

assert.equal(
  await verifyPassword(password, unsafeHash),
  false,
);
pass("Unsafe hash parameter rejection");

const operations = await Promise.allSettled([
  hashPassword(password),
  hashPassword(password),
  hashPassword(password),
]);

assert.equal(
  operations.filter(
    (item) => item.status === "fulfilled",
  ).length,
  2,
);

const rejected = operations.find(
  (item) => item.status === "rejected",
);

assert.equal(
  rejected?.reason?.code,
  "PASSWORD_SERVICE_BUSY",
);

pass("Concurrent hashing limit");

const recoveryHash = await hashPassword(password);

assert.equal(
  await verifyPassword(password, recoveryHash),
  true,
);

pass("Concurrency slot recovery");

assert.equal(passed, 14);

console.log(
  `Password hash benchmark: ${elapsed.toFixed(2)} ms`,
);

console.log(`Password security tests: ${passed}/14 PASS`);
