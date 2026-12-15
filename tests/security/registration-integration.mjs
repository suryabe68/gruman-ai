import assert from "node:assert/strict";
import fs from "node:fs";
import { parseEnv } from "node:util";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

Object.assign(
  process.env,
  parseEnv(fs.readFileSync(".env.local", "utf8"))
);

process.env.NODE_ENV = "test";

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
      context.parentURL?.startsWith("file:")
    ) {
      const candidate = new URL(
        specifier + ".ts",
        context.parentURL
      );

      if (fs.existsSync(fileURLToPath(candidate))) {
        return {
          url: candidate.href,
          shortCircuit: true
        };
      }
    }

    return nextResolve(specifier, context);
  }
});

const { readBoundedJson } = await import(
  "../../src/server/security/request-body.ts"
);

const { resolveTrustedClientIp } = await import(
  "../../src/server/security/trusted-client-ip.ts"
);

const {
  registrationOtpRequestSchema,
  registrationCompleteSchema
} = await import(
  "../../src/server/validators/registration.ts"
);

const { assertSameOrigin, authJson } = await import(
  "../../src/server/auth/http.ts"
);

const { withTransaction } = await import(
  "../../src/server/db/transaction.ts"
);

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

function request(body, headers = {}) {
  return new Request("http://localhost:3000/test", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers
    },
    body
  });
}

try {
  await test("Valid JSON request", async () => {
    assert.deepEqual(
      await readBoundedJson(request('{"email":"test@example.com"}')),
      { email: "test@example.com" }
    );
  });

  await test("Malformed JSON rejected", async () => {
    await assert.rejects(
      readBoundedJson(request("{invalid")),
      /INVALID_JSON_BODY/
    );
  });

  await test("Unsupported content type rejected", async () => {
    await assert.rejects(
      readBoundedJson(request("hello", {
        "content-type": "text/plain"
      })),
      /UNSUPPORTED_CONTENT_TYPE/
    );
  });

  await test("Compressed request rejected", async () => {
    await assert.rejects(
      readBoundedJson(request("{}", {
        "content-encoding": "gzip"
      })),
      /UNSUPPORTED_CONTENT_ENCODING/
    );
  });

  await test("Oversized declared body rejected", async () => {
    await assert.rejects(
      readBoundedJson(request("{}", {
        "content-length": "9000"
      })),
      /REQUEST_BODY_TOO_LARGE/
    );
  });

  await test("Oversized actual body rejected", async () => {
    await assert.rejects(
      readBoundedJson(request("x".repeat(8193))),
      /REQUEST_BODY_TOO_LARGE/
    );
  });

  await test("Slow request timeout", async () => {
    const stream = new ReadableStream({
      start() {}
    });

    const slowRequest = new Request(
      "http://localhost:3000/test",
      {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: stream,
        duplex: "half"
      }
    );

    await assert.rejects(
      readBoundedJson(slowRequest),
      /REQUEST_BODY_TIMEOUT/
    );
  });

  await test("Email normalization", () => {
    const result = registrationOtpRequestSchema.parse({
      email: " TEST@EXAMPLE.COM "
    });

    assert.equal(result.email, "test@example.com");
  });

  await test("Unexpected fields rejected", () => {
    assert.equal(
      registrationOtpRequestSchema.safeParse({
        email: "test@example.com",
        role: "admin"
      }).success,
      false
    );
  });

  const validRegistration = {
    email: "test@example.com",
    fullName: "Synthetic Test",
    password: "synthetic-test-password",
    challengeId: "12345678-1234-1234-1234-123456789abc",
    otp: "123456"
  };

  await test("Valid registration payload", () => {
    assert.equal(
      registrationCompleteSchema.safeParse(
        validRegistration
      ).success,
      true
    );
  });

  await test("Short password rejected", () => {
    assert.equal(
      registrationCompleteSchema.safeParse({
        ...validRegistration,
        password: "short"
      }).success,
      false
    );
  });

  await test("Invalid OTP rejected", () => {
    assert.equal(
      registrationCompleteSchema.safeParse({
        ...validRegistration,
        otp: "12345"
      }).success,
      false
    );
  });

  await test("Invalid challenge ID rejected", () => {
    assert.equal(
      registrationCompleteSchema.safeParse({
        ...validRegistration,
        challengeId: "invalid"
      }).success,
      false
    );
  });

  await test("Same-origin request accepted", () => {
    const origin = new URL(
      process.env.NEXT_PUBLIC_APP_URL
    ).origin;

    assertSameOrigin(request("{}", {
      origin,
      "sec-fetch-site": "same-origin"
    }));
  });

  await test("Cross-origin request rejected", () => {
    assert.throws(
      () => assertSameOrigin(request("{}", {
        origin: "https://untrusted.example"
      })),
      /AUTH_ORIGIN_REJECTED/
    );
  });

  await test("Missing origin rejected", () => {
    assert.throws(
      () => assertSameOrigin(request("{}")),
      /AUTH_ORIGIN_REJECTED/
    );
  });

  await test("Spoofed client IP rejected", () => {
    assert.throws(
      () => resolveTrustedClientIp(request("{}", {
        "x-forwarded-for": "8.8.8.8",
        "x-real-ip": "8.8.8.8"
      })),
      /TRUSTED_CLIENT_IP_UNAVAILABLE/
    );
  });

  await test("Authentication response cache disabled", () => {
    const response = authJson({ ok: true }, 200);

    assert.match(
      response.headers.get("cache-control"),
      /no-store/
    );
  });

  await test("Actual application authentication pool", async () => {
    const result = await withTransaction(
      "auth",
      async tx => tx.query(
        "SELECT current_user AS username"
      ),
      { readOnly: true }
    );

    assert.equal(
      result.rows[0].username,
      "gruman_auth_user"
    );
  });

  await test("Cancellation migration and execute permission", async () => {
    const result = await withTransaction(
      "auth",
      async tx => tx.query(`
        SELECT
          to_regprocedure(
            'gruman_security.cancel_registration_otp(uuid,text)'
          ) IS NOT NULL AS installed,
          has_function_privilege(
            current_user,
            to_regprocedure(
              'gruman_security.cancel_registration_otp(uuid,text)'
            ),
            'EXECUTE'
          ) AS allowed
      `),
      { readOnly: true }
    );

    assert.equal(result.rows[0].installed, true);
    assert.equal(result.rows[0].allowed, true);
  });

  console.log(`REGISTRATION INTEGRATION: ${passed}/20 PASS`);
  console.log("Customer records created: NONE");
  console.log("Live email delivery: NONE");
  process.exit(0);

} catch {
  console.error(
    `REGISTRATION INTEGRATION FAILED after ${passed}/20 tests`
  );
  process.exit(1);
}
