import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import path from "node:path";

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

const {
  requireAuthenticatedUser,
  requireWorkspacePermission,
  requirePlatformAdmin,
  AuthorizationError
} = await import(
  "../../src/server/auth/authorization.ts"
);

const workspaceId = randomUUID();
const token = "a".repeat(64);

let passed = 0;

function request(headers = {}) {
  return new Request(
    "http://localhost:3000/api/v1/protected",
    { headers }
  );
}

function cookie(value) {
  return {
    cookie: `gruman_session_dev=${value}`
  };
}

async function denied(operation, status) {
  await assert.rejects(
    operation,
    error =>
      error instanceof AuthorizationError &&
      error.status === status
  );
}

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

await test("01 Missing session rejected", async () => {
  await denied(
    requireAuthenticatedUser(request()),
    401
  );
});

await test("02 Malformed session rejected", async () => {
  await denied(
    requireAuthenticatedUser(
      request(cookie("invalid"))
    ),
    401
  );
});

await test("03 Duplicate session cookies rejected", async () => {
  await denied(
    requireAuthenticatedUser(
      request({
        cookie:
          `gruman_session_dev=${token}; ` +
          `gruman_session_dev=${token}`
      })
    ),
    401
  );
});

await test("04 Oversized cookie rejected", async () => {
  await denied(
    requireAuthenticatedUser(
      request(cookie("a".repeat(9000)))
    ),
    401
  );
});

await test("05 Forged identity headers rejected", async () => {
  await denied(
    requireAuthenticatedUser(
      request({
        "x-user-id": randomUUID(),
        "x-role": "owner",
        "x-admin": "true"
      })
    ),
    401
  );
});

await test("06 Workspace requires session", async () => {
  await denied(
    requireWorkspacePermission(
      request(),
      workspaceId,
      "workspace:read"
    ),
    401
  );
});

await test("07 Invalid workspace rejected", async () => {
  await denied(
    requireWorkspacePermission(
      request(cookie(token)),
      "invalid-workspace",
      "workspace:read"
    ),
    403
  );
});

await test("08 Unknown permission rejected", async () => {
  await denied(
    requireWorkspacePermission(
      request(cookie(token)),
      workspaceId,
      "platform:admin"
    ),
    403
  );
});

await test("09 Wildcard permission rejected", async () => {
  await denied(
    requireWorkspacePermission(
      request(cookie(token)),
      workspaceId,
      "*"
    ),
    403
  );
});

await test("10 Anonymous admin access blocked", async () => {
  await denied(
    requirePlatformAdmin(request()),
    503
  );
});

await test("11 Forged admin headers blocked", async () => {
  await denied(
    requirePlatformAdmin(
      request({
        ...cookie(token),
        "x-role": "superadmin",
        "x-admin": "true",
        "x-mfa-verified": "true"
      })
    ),
    503
  );
});

await test("12 Production user guard blocked", async () => {
  process.env.NODE_ENV = "production";

  try {
    await denied(
      requireAuthenticatedUser(request()),
      503
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

await test("13 Production workspace guard blocked", async () => {
  process.env.NODE_ENV = "production";

  try {
    await denied(
      requireWorkspacePermission(
        request(),
        workspaceId,
        "workspace:read"
      ),
      503
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

await test("14 Production admin guard blocked", async () => {
  process.env.NODE_ENV = "production";

  try {
    await denied(
      requirePlatformAdmin(request()),
      503
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

await test("15 Development authorization blocked", async () => {
  process.env.NODE_ENV = "development";

  try {
    await denied(
      requireAuthenticatedUser(request()),
      503
    );

    await denied(
      requireWorkspacePermission(
        request(),
        workspaceId,
        "workspace:read"
      ),
      503
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

assert.equal(passed, 15);

console.log(
  `REQUEST GUARD SECURITY: ${passed}/15 PASS`
);
