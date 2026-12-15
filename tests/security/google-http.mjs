import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

process.env.NODE_ENV = "test";
process.env.NEXT_PUBLIC_APP_URL =
  "http://localhost:3000";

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

const { POST } = await import(
  "../../src/app/api/v1/auth/google/start/route.ts"
);

const { GET } = await import(
  "../../src/app/api/v1/auth/google/callback/route.ts"
);

let passed = 0;
let networkCalls = 0;

globalThis.fetch = async () => {
  networkCalls++;
  throw new Error("NETWORK_NOT_ALLOWED");
};

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

function startRequest(origin) {
  return new Request(
    "http://localhost:3000/api/v1/auth/google/start",
    {
      method: "POST",
      headers: origin ? { origin } : {}
    }
  );
}

await test("01 Cross-origin start rejected", async () => {
  const response = await POST(
    startRequest("https://example.invalid")
  );

  assert.equal(response.status, 403);
});

await test("02 Missing origin rejected", async () => {
  const response = await POST(startRequest());

  assert.equal(response.status, 403);
});

await test("03 Same-origin start remains blocked", async () => {
  const response = await POST(
    startRequest("http://localhost:3000")
  );

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("set-cookie"), null);
});

await test("04 Callback remains blocked", async () => {
  const response = await GET();

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("location"), null);
});

await test("05 Callback clears OAuth cookie", async () => {
  const response = await GET();
  const cookie = response.headers.get("set-cookie");

  assert.ok(cookie?.includes("Max-Age=0"));
  assert.ok(cookie?.includes("HttpOnly"));
  assert.ok(!cookie?.includes("gruman_session"));
});

await test("06 Callback prevents referrer leakage", async () => {
  const response = await GET();

  assert.equal(
    response.headers.get("referrer-policy"),
    "no-referrer"
  );
});

await test("07 Authentication responses are not cached", async () => {
  const response = await GET();

  assert.ok(
    response.headers.get("cache-control")
      ?.includes("no-store")
  );
});

await test("08 Production endpoints remain blocked", async () => {
  process.env.NODE_ENV = "production";

  try {
    const start = await POST(
      startRequest("http://localhost:3000")
    );

    const callback = await GET();

    assert.equal(start.status, 503);
    assert.equal(callback.status, 503);

    assert.ok(
      callback.headers.get("set-cookie")
        ?.includes("__Host-gruman_oauth=")
    );

    assert.ok(
      callback.headers.get("set-cookie")
        ?.includes("Secure")
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

await test("09 External network calls blocked", async () => {
  assert.equal(networkCalls, 0);
});

assert.equal(passed, 9);

console.log(
  `GOOGLE HTTP SECURITY: ${passed}/9 PASS`
);
