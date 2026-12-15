import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { pathToFileURL } from "node:url";
import path from "node:path";

Object.assign(
  process.env,
  parseEnv(readFileSync(".env.local", "utf8"))
);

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

const { POST: login } = await import(
  "../../src/app/api/v1/auth/login/route.ts"
);

const { POST: logout } = await import(
  "../../src/app/api/v1/auth/logout/route.ts"
);

const { GET: session } = await import(
  "../../src/app/api/v1/auth/session/route.ts"
);

const { POST: refresh } = await import(
  "../../src/app/api/v1/auth/session/refresh/route.ts"
);

const origin = new URL(
  process.env.NEXT_PUBLIC_APP_URL
).origin;

let passed = 0;

function request(
  endpoint,
  method = "POST",
  headers = {}
) {
  return new Request(
    `${origin}/api/v1/auth/${endpoint}`,
    { method, headers }
  );
}

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

await test("01 Cross-origin login blocked", async () => {
  const response = await login(
    request("login", "POST", {
      origin: "https://example.invalid"
    })
  );

  assert.equal(response.status, 403);
});

await test("02 Missing origin blocked", async () => {
  assert.equal(
    (await login(request("login"))).status,
    403
  );
});

await test("03 Cross-origin logout blocked", async () => {
  assert.equal(
    (await logout(
      request("logout", "POST", {
        origin: "https://example.invalid"
      })
    )).status,
    403
  );
});

await test("04 Cross-origin refresh blocked", async () => {
  assert.equal(
    (await refresh(
      request("session/refresh", "POST", {
        origin: "https://example.invalid"
      })
    )).status,
    403
  );
});

await test("05 Spoofed client IP blocked", async () => {
  const response = await login(
    request("login", "POST", {
      origin,
      "x-forwarded-for": "192.0.2.10",
      "x-real-ip": "192.0.2.10"
    })
  );

  assert.equal(response.status, 503);
  assert.equal(
    response.headers.has("set-cookie"),
    false
  );
});

await test("06 Missing session rejected", async () => {
  assert.equal(
    (await session(
      request("session", "GET")
    )).status,
    401
  );
});

await test("07 Invalid session rejected", async () => {
  assert.equal(
    (await session(
      request("session", "GET", {
        cookie: "gruman_session_dev=invalid"
      })
    )).status,
    401
  );
});

await test("08 Anonymous refresh rejected", async () => {
  assert.equal(
    (await refresh(
      request("session/refresh", "POST", {
        origin
      })
    )).status,
    401
  );
});

await test("09 Anonymous logout", async () => {
  const response = await logout(
    request("logout", "POST", { origin })
  );

  assert.equal(response.status, 200);

  assert.match(
    response.headers.get("set-cookie") || "",
    /Max-Age=0/
  );
});

await test("10 Response cache protection", async () => {
  const response = await session(
    request("session", "GET")
  );

  assert.match(
    response.headers.get("cache-control") || "",
    /no-store/
  );

  assert.equal(
    response.headers.get("x-content-type-options"),
    "nosniff"
  );
});

await test("11 Production login blocked", async () => {
  process.env.NODE_ENV = "production";

  try {
    assert.equal(
      (await login(
        request("login", "POST", { origin })
      )).status,
      503
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

await test("12 Production session APIs blocked", async () => {
  process.env.NODE_ENV = "production";

  try {
    const responses = await Promise.all([
      session(request("session", "GET")),
      logout(request("logout", "POST", { origin })),
      refresh(
        request("session/refresh", "POST", { origin })
      )
    ]);

    for (const response of responses) {
      assert.equal(response.status, 503);
    }
  } finally {
    process.env.NODE_ENV = "test";
  }
});

assert.equal(passed, 12);

console.log(`AUTH HTTP SECURITY: ${passed}/12 PASS`);
console.log("Public authentication: BLOCKED");
