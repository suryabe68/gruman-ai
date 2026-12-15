import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";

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
  authorizeWorkspace,
  validateWorkspaceIdentity,
  isValidWorkspaceId
} = await import(
  "../../src/server/repositories/workspace-authorization.ts"
);

const workspaceId = randomUUID();

const identity = {
  authenticated_user_id: randomUUID(),
  authenticated_session_id: randomUUID(),
  authenticated_workspace_id: workspaceId,
  authenticated_workspace_role: "owner"
};

let passed = 0;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

await test("01 Valid workspace UUID", () => {
  assert.equal(
    isValidWorkspaceId(workspaceId),
    true
  );
});

await test("02 Invalid workspace IDs rejected", () => {
  for (const value of [
    null,
    undefined,
    "",
    "invalid",
    {},
    [],
    123,
    "' OR 1=1 --"
  ]) {
    assert.equal(
      isValidWorkspaceId(value),
      false
    );
  }
});

await test("03 Owner permission accepted", () => {
  const result = validateWorkspaceIdentity(
    identity,
    workspaceId,
    "billing:manage"
  );

  assert.equal(result?.role, "owner");
  assert.equal(result?.workspaceId, workspaceId);
});

await test("04 Editor permission accepted", () => {
  const result = validateWorkspaceIdentity(
    {
      ...identity,
      authenticated_workspace_role: "editor"
    },
    workspaceId,
    "project:update"
  );

  assert.equal(result?.role, "editor");
});

await test("05 Editor billing access denied", () => {
  assert.equal(
    validateWorkspaceIdentity(
      {
        ...identity,
        authenticated_workspace_role: "editor"
      },
      workspaceId,
      "billing:manage"
    ),
    null
  );
});

await test("06 Viewer read permission accepted", () => {
  const result = validateWorkspaceIdentity(
    {
      ...identity,
      authenticated_workspace_role: "viewer"
    },
    workspaceId,
    "asset:read"
  );

  assert.equal(result?.role, "viewer");
});

await test("07 Viewer generation denied", () => {
  assert.equal(
    validateWorkspaceIdentity(
      {
        ...identity,
        authenticated_workspace_role: "viewer"
      },
      workspaceId,
      "generation:create"
    ),
    null
  );
});

await test("08 Mismatched workspace identity rejected", () => {
  assert.equal(
    validateWorkspaceIdentity(
      identity,
      randomUUID(),
      "workspace:read"
    ),
    null
  );
});

await test("09 Unknown role rejected", () => {
  assert.equal(
    validateWorkspaceIdentity(
      {
        ...identity,
        authenticated_workspace_role: "admin"
      },
      workspaceId,
      "workspace:read"
    ),
    null
  );
});

await test("10 Invalid user identity rejected", () => {
  assert.equal(
    validateWorkspaceIdentity(
      {
        ...identity,
        authenticated_user_id: "invalid"
      },
      workspaceId,
      "workspace:read"
    ),
    null
  );
});

await test("11 Invalid session identity rejected", () => {
  assert.equal(
    validateWorkspaceIdentity(
      {
        ...identity,
        authenticated_session_id: "invalid"
      },
      workspaceId,
      "workspace:read"
    ),
    null
  );
});

await test("12 Authorization result immutable", () => {
  const result = validateWorkspaceIdentity(
    identity,
    workspaceId,
    "workspace:read"
  );

  assert.ok(result);
  assert.ok(Object.isFrozen(result));

  assert.throws(() => {
    result.role = "admin";
  }, TypeError);
});

await test("13 Invalid session rejected before database", async () => {
  assert.equal(
    await authorizeWorkspace(
      "invalid",
      workspaceId,
      "workspace:read"
    ),
    null
  );
});

await test("14 Invalid workspace rejected before database", async () => {
  assert.equal(
    await authorizeWorkspace(
      "a".repeat(64),
      "invalid",
      "workspace:read"
    ),
    null
  );
});

await test("15 Unknown permission rejected before database", async () => {
  assert.equal(
    await authorizeWorkspace(
      "a".repeat(64),
      workspaceId,
      "platform:admin"
    ),
    null
  );
});

await test("16 Production authorization remains blocked", async () => {
  process.env.NODE_ENV = "production";

  try {
    await assert.rejects(
      authorizeWorkspace(
        "a".repeat(64),
        workspaceId,
        "workspace:read"
      ),
      /WORKSPACE_AUTHORIZATION_NOT_ENABLED/
    );
  } finally {
    process.env.NODE_ENV = "test";
  }
});

assert.equal(passed, 16);

console.log(
  `WORKSPACE AUTHORIZATION SOURCE: ${passed}/16 PASS`
);
