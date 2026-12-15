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

const { generateSessionToken } = await import(
  "../../src/server/security/session-token.ts"
);

const {
  createSessionCookie,
  clearSessionCookie,
  readSessionCookie,
  getSessionCookieName
} = await import(
  "../../src/server/security/session-cookie.ts"
);

let passed = 0;

function test(name, operation) {
  operation();
  passed++;
  console.log(`${name}: PASS`);
}

const token = generateSessionToken();
const expiry = new Date(Date.now() + 86400000);

process.env.NODE_ENV = "production";

const cookie = createSessionCookie(token, expiry);
const name = getSessionCookieName();

function request(value) {
  return new Request("https://example.com", {
    headers: { cookie: value }
  });
}

test("Production host-prefixed cookie", () => {
  assert.equal(name, "__Host-gruman_session");
});

test("HttpOnly cookie", () => {
  assert.match(cookie, /; HttpOnly(?:;|$)/);
});

test("Production Secure cookie", () => {
  assert.match(cookie, /; Secure(?:;|$)/);
});

test("SameSite protection", () => {
  assert.match(cookie, /SameSite=Lax/);
});

test("Root cookie path", () => {
  assert.match(cookie, /Path=\//);
});

test("No Domain attribute", () => {
  assert.doesNotMatch(cookie, /;\s*Domain=/i);
});

test("Cookie expiry bounded", () => {
  const longCookie = createSessionCookie(
    token,
    new Date(Date.now() + 90 * 86400000)
  );

  assert.match(longCookie, /Max-Age=604800/);
});

test("Expired cookie rejected", () => {
  assert.throws(() =>
    createSessionCookie(
      token,
      new Date(Date.now() - 10000)
    )
  );
});

test("Invalid cookie timestamp rejected", () => {
  assert.throws(() =>
    createSessionCookie(token, new Date(NaN))
  );
});

test("Cookie injection rejected", () => {
  assert.throws(() =>
    createSessionCookie(
      "invalid; Domain=example.com",
      expiry
    )
  );
});

test("Valid session cookie extraction", () => {
  assert.equal(
    readSessionCookie(request(`${name}=${token}`)),
    token
  );
});

test("Duplicate session cookie rejected", () => {
  assert.equal(
    readSessionCookie(
      request(`${name}=${token}; ${name}=${token}`)
    ),
    null
  );
});

test("Malformed session cookie rejected", () => {
  assert.equal(
    readSessionCookie(request(`${name}=invalid`)),
    null
  );
});

test("Missing session cookie rejected", () => {
  assert.equal(
    readSessionCookie(request("other=value")),
    null
  );
});

test("Oversized cookie header rejected", () => {
  assert.equal(
    readSessionCookie(
      request(`other=${"a".repeat(9000)}`)
    ),
    null
  );
});

test("Logout cookie expiration", () => {
  const cleared = clearSessionCookie();

  assert.match(cleared, /Max-Age=0/);
  assert.match(cleared, /HttpOnly/);
  assert.match(cleared, /Secure/);
});

test("Development cookie isolation", () => {
  process.env.NODE_ENV = "development";

  assert.equal(
    getSessionCookieName(),
    "gruman_session_dev"
  );

  assert.doesNotMatch(
    createSessionCookie(token, expiry),
    /;\s*Secure(?:;|$)/
  );
});

console.log(`SESSION COOKIE SECURITY: ${passed}/17 PASS`);
console.log("Live session cookies issued: NONE");
