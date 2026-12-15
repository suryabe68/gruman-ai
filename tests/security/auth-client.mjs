import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  AuthClientError,
  parseServerSession,
  safeAuthRedirect,
  getServerSession,
  loginWithEmail,
  requestRegistrationCode,
  startGoogleSignIn,
  logoutServerSession,
} from "../../src/lib/auth/auth-client.ts";

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

const userId = randomUUID();

const validSession = {
  status: "authenticated",
  userId,
  expiresAt: new Date(
    Date.now() + 60000
  ).toISOString(),
};

const originalFetch = globalThis.fetch;

function mockResponse(body, status = 200) {
  globalThis.fetch = async () =>
    Response.json(body, { status });
}

try {

  await test("01 Valid server session", () => {
    const result = parseServerSession(validSession);

    assert.equal(result.userId, userId);
    assert.ok(Object.isFrozen(result));
  });

  await test("02 Invalid user identity rejected", () => {
    assert.throws(
      () => parseServerSession({
        ...validSession,
        userId: "invalid"
      }),
      AuthClientError
    );
  });

  await test("03 Expired session rejected", () => {
    assert.throws(
      () => parseServerSession({
        ...validSession,
        expiresAt: "2000-01-01T00:00:00.000Z"
      }),
      AuthClientError
    );
  });

  await test("04 Invalid session status rejected", () => {
    assert.throws(
      () => parseServerSession({
        ...validSession,
        status: "signed_out"
      }),
      AuthClientError
    );
  });

  await test("05 Internal redirects allowed", () => {
    for (const route of [
      "/workspace",
      "/studio",
      "/assets"
    ]) {
      assert.equal(safeAuthRedirect(route), route);
    }
  });

  await test("06 External redirects rejected", () => {
    for (const route of [
      "https://example.invalid",
      "//example.invalid",
      "javascript:alert(1)",
      "/admin",
      "/studio?redirect=external",
      null
    ]) {
      assert.equal(
        safeAuthRedirect(route),
        "/workspace"
      );
    }
  });

  await test("07 Anonymous session handled", async () => {
    mockResponse({ ok: false }, 401);

    assert.equal(
      await getServerSession(),
      null
    );
  });

  await test("08 Backend unavailable fails closed", async () => {
    mockResponse({ ok: false }, 503);

    await assert.rejects(
      getServerSession(),
      error =>
        error instanceof AuthClientError &&
        error.code === "SERVICE_UNAVAILABLE"
    );
  });

  await test("09 Invalid OTP challenge rejected", async () => {
    mockResponse({
      challengeId: "invalid"
    }, 202);

    await assert.rejects(
      requestRegistrationCode("test@example.invalid"),
      AuthClientError
    );
  });

  await test("10 Forged Google URL rejected", async () => {
    mockResponse({
      authorizationUrl:
        "https://accounts.google.com.example.invalid/o/oauth2/v2/auth"
    });

    await assert.rejects(
      startGoogleSignIn("/workspace"),
      AuthClientError
    );
  });

  await test("11 Google redirect allowlist", async () => {
    mockResponse({
      authorizationUrl:
        "https://accounts.google.com/o/oauth2/v2/auth?state=synthetic"
    });

    assert.equal(
      await startGoogleSignIn("/workspace"),
      "https://accounts.google.com/o/oauth2/v2/auth?state=synthetic"
    );
  });

  await test("12 Login requires verified session", async () => {
    let calls = 0;

    globalThis.fetch = async () => {
      calls++;

      return calls === 1
        ? Response.json({
            status: "authenticated",
            userId
          })
        : Response.json(
            { ok: false },
            { status: 401 }
          );
    };

    await assert.rejects(
      loginWithEmail(
        "test@example.invalid",
        "synthetic-password"
      ),
      AuthClientError
    );

    assert.equal(calls, 2);
  });

  await test("13 Secure request configuration", async () => {
    globalThis.fetch = async (url, options) => {
      assert.equal(
        url,
        "/api/v1/auth/session"
      );

      assert.equal(
        options.credentials,
        "same-origin"
      );

      assert.equal(options.mode, "same-origin");
      assert.equal(options.cache, "no-store");
      assert.equal(options.redirect, "error");

      return Response.json(validSession);
    };

    assert.equal(
      (await getServerSession()).userId,
      userId
    );
  });

  await test("14 Logout confirmation required", async () => {
    mockResponse({ status: "unknown" });

    await assert.rejects(
      logoutServerSession(),
      AuthClientError
    );
  });

  await test("15 Confirmed logout accepted", async () => {
    mockResponse({ status: "signed_out" });

    await logoutServerSession();
  });

} finally {
  globalThis.fetch = originalFetch;
}

assert.equal(passed, 15);

console.log(
  `FRONTEND AUTH CLIENT SECURITY: ${passed}/15 PASS`
);
