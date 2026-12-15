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

process.env.NEXT_PUBLIC_APP_URL =
  "http://localhost:3000";

process.env.GOOGLE_OAUTH_CLIENT_ID =
  "synthetic-test.apps.googleusercontent.com";

const {
  createOAuthTransaction,
  createPkceChallenge,
  hashOAuthToken,
} = await import(
  "../../src/server/security/oauth.ts"
);

const {
  getOAuthCookieName,
  createOAuthBrowserBinding,
  readOAuthBrowserBinding,
  clearOAuthBrowserBinding,
} = await import(
  "../../src/server/security/oauth-cookie.ts"
);

const {
  createGoogleAuthorizationUrl,
  getGoogleRedirectUri,
} = await import(
  "../../src/server/providers/oauth/google.ts"
);

let passed = 0;

function test(name, operation) {
  operation();
  passed++;
  console.log(`${name}: PASS`);
}

function request(cookie) {
  return new Request(
    "http://localhost:3000/api/v1/auth/google/callback",
    {
      headers: cookie ? { cookie } : {}
    }
  );
}

const binding = createOAuthBrowserBinding();
const transaction = createOAuthTransaction();
const cookiePair = binding.cookie.split(";")[0];

test("01 Browser binding integrity", () => {
  assert.equal(
    binding.tokenHash,
    hashOAuthToken(binding.token)
  );
});

test("02 Cookie security attributes", () => {
  assert.match(binding.cookie, /HttpOnly/);
  assert.match(binding.cookie, /SameSite=Lax/);
  assert.match(binding.cookie, /Path=\//);
  assert.match(binding.cookie, /Max-Age=600/);
  assert.doesNotMatch(binding.cookie, /Domain=/i);
});

test("03 Browser cookie round trip", () => {
  assert.equal(
    readOAuthBrowserBinding(request(cookiePair)),
    binding.token
  );
});

test("04 Missing cookie rejected", () => {
  assert.equal(
    readOAuthBrowserBinding(request()),
    null
  );
});

test("05 Invalid cookie rejected", () => {
  assert.equal(
    readOAuthBrowserBinding(
      request(`${getOAuthCookieName()}=invalid`)
    ),
    null
  );
});

test("06 Duplicate cookie rejected", () => {
  assert.equal(
    readOAuthBrowserBinding(
      request(`${cookiePair}; ${cookiePair}`)
    ),
    null
  );
});

test("07 Oversized cookie rejected", () => {
  assert.equal(
    readOAuthBrowserBinding(
      request(`${cookiePair}; extra=${"a".repeat(8192)}`)
    ),
    null
  );
});

test("08 Cookie clearing", () => {
  const cookie = clearOAuthBrowserBinding();

  assert.match(cookie, /Max-Age=0/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
});

test("09 Production cookie security", () => {
  process.env.NODE_ENV = "production";

  try {
    const productionBinding =
      createOAuthBrowserBinding();

    assert.match(
      productionBinding.cookie,
      /^__Host-gruman_oauth=/
    );

    assert.match(
      productionBinding.cookie,
      /; Secure/
    );

    assert.doesNotMatch(
      productionBinding.cookie,
      /Domain=/i
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

const url = new URL(
  createGoogleAuthorizationUrl(transaction)
);

test("10 Fixed Google authorization endpoint", () => {
  assert.equal(
    url.origin,
    "https://accounts.google.com"
  );

  assert.equal(
    url.pathname,
    "/o/oauth2/v2/auth"
  );
});

test("11 Authorization code flow", () => {
  assert.equal(
    url.searchParams.get("response_type"),
    "code"
  );

  assert.equal(
    url.searchParams.get("access_type"),
    "online"
  );
});

test("12 Identity scopes", () => {
  assert.equal(
    url.searchParams.get("scope"),
    "openid email profile"
  );
});

test("13 State and nonce integrity", () => {
  assert.equal(
    url.searchParams.get("state"),
    transaction.state
  );

  assert.equal(
    url.searchParams.get("nonce"),
    transaction.nonce
  );
});

test("14 PKCE S256 enforcement", () => {
  assert.equal(
    url.searchParams.get("code_challenge_method"),
    "S256"
  );

  assert.equal(
    url.searchParams.get("code_challenge"),
    createPkceChallenge(transaction.verifier)
  );
});

test("15 Verifier not exposed in URL", () => {
  assert.ok(
    !url.href.includes(transaction.verifier)
  );

  assert.equal(
    url.searchParams.has("client_secret"),
    false
  );
});

test("16 Fixed callback path", () => {
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "http://localhost:3000/api/v1/auth/google/callback"
  );
});

test("17 Invalid origin rejected", () => {
  const original =
    process.env.NEXT_PUBLIC_APP_URL;

  try {
    for (const invalid of [
      "http://example.invalid",
      "https://example.invalid/path",
      "https://user@example.invalid",
      "https://example.invalid/?redirect=bad"
    ]) {
      process.env.NEXT_PUBLIC_APP_URL = invalid;

      assert.throws(
        () => getGoogleRedirectUri()
      );
    }
  } finally {
    process.env.NEXT_PUBLIC_APP_URL = original;
  }
});

test("18 Missing client ID rejected", () => {
  const original =
    process.env.GOOGLE_OAUTH_CLIENT_ID;

  try {
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;

    assert.throws(
      () => createGoogleAuthorizationUrl(transaction)
    );
  } finally {
    process.env.GOOGLE_OAUTH_CLIENT_ID = original;
  }
});

test("19 Invalid OAuth state rejected", () => {
  assert.throws(
    () => createGoogleAuthorizationUrl({
      ...transaction,
      state: "invalid"
    })
  );
});

test("20 Production OAuth remains disabled", () => {
  process.env.NODE_ENV = "production";

  try {
    assert.throws(
      () => createGoogleAuthorizationUrl(transaction),
      /GOOGLE_OAUTH_NOT_ENABLED/
    );

    assert.throws(
      () => getGoogleRedirectUri()
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

assert.equal(passed, 20);

console.log(
  `OAUTH PROVIDER SECURITY: ${passed}/20 PASS`
);
