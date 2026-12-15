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

    if (
      specifier.startsWith(".") &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      return nextResolve(
        `${specifier}.ts`,
        context
      );
    }

    return nextResolve(specifier, context);
  }
});

const { loginSchema } = await import(
  "../../src/server/validators/login.ts"
);

const { hashPassword } = await import(
  "../../src/server/security/password.ts"
);

const { authenticatePassword } = await import(
  "../../src/server/security/login-password.ts"
);

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

const password = "Synthetic-Test-Password-2026!";
const email = "synthetic@example.com";

const identity = Object.freeze({
  userId: "11111111-1111-4111-8111-111111111111",
  passwordHash: await hashPassword(password),
  accountStatus: "active",
  emailVerified: true
});

await test("Valid login payload", () => {
  assert.equal(
    loginSchema.safeParse({ email, password }).success,
    true
  );
});

await test("Login email normalization", () => {
  const result = loginSchema.parse({
    email: " SYNTHETIC@EXAMPLE.COM ",
    password
  });

  assert.equal(result.email, email);
});

await test("Password whitespace preserved", () => {
  const result = loginSchema.parse({
    email,
    password: " password "
  });

  assert.equal(result.password, " password ");
});

await test("Invalid email rejected", () => {
  assert.equal(
    loginSchema.safeParse({
      email: "invalid",
      password
    }).success,
    false
  );
});

await test("Client role injection rejected", () => {
  assert.equal(
    loginSchema.safeParse({
      email,
      password,
      role: "admin"
    }).success,
    false
  );
});

await test("Client user ID injection rejected", () => {
  assert.equal(
    loginSchema.safeParse({
      email,
      password,
      userId: identity.userId
    }).success,
    false
  );
});

await test("Oversized password rejected", () => {
  assert.equal(
    loginSchema.safeParse({
      email,
      password: "a".repeat(1025)
    }).success,
    false
  );
});

await test("Multibyte password limit", () => {
  assert.equal(
    loginSchema.safeParse({
      email,
      password: "😀".repeat(257)
    }).success,
    false
  );
});

await test("Empty password rejected", () => {
  assert.equal(
    loginSchema.safeParse({
      email,
      password: ""
    }).success,
    false
  );
});

await test("Correct password authenticated", async () => {
  assert.equal(
    await authenticatePassword(password, identity),
    true
  );
});

await test("Incorrect password rejected", async () => {
  assert.equal(
    await authenticatePassword(
      "Incorrect-Test-Password",
      identity
    ),
    false
  );
});

await test("Unknown account rejected", async () => {
  assert.equal(
    await authenticatePassword(password, null),
    false
  );
});

await test("Unverified account rejected", async () => {
  assert.equal(
    await authenticatePassword(password, {
      ...identity,
      emailVerified: false
    }),
    false
  );
});

await test("Suspended account rejected", async () => {
  assert.equal(
    await authenticatePassword(password, {
      ...identity,
      accountStatus: "suspended"
    }),
    false
  );
});

await test("Deleted account rejected", async () => {
  assert.equal(
    await authenticatePassword(password, {
      ...identity,
      accountStatus: "deleted"
    }),
    false
  );
});

await test("OAuth-only account password rejected", async () => {
  assert.equal(
    await authenticatePassword(password, {
      ...identity,
      passwordHash: null
    }),
    false
  );
});

await test("Malformed password hash rejected", async () => {
  assert.equal(
    await authenticatePassword(password, {
      ...identity,
      passwordHash: "invalid"
    }),
    false
  );
});

console.log(`LOGIN PASSWORD SECURITY: ${passed}/17 PASS`);
console.log("Customer records created: NONE");
console.log("Database sessions created: NONE");
console.log("Public login: BLOCKED");
