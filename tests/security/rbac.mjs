import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return {
        url: "data:text/javascript,export{}",
        shortCircuit: true,
      };
    }

    return nextResolve(specifier, context);
  },
});

const {
  WORKSPACE_ROLES,
  WORKSPACE_PERMISSIONS,
  isWorkspaceRole,
  isWorkspacePermission,
  hasWorkspacePermission,
  assertWorkspacePermission,
  getWorkspacePermissions,
  canAssignWorkspaceRole,
} = await import(
  "../../src/server/security/rbac.ts"
);

let passed = 0;

function test(name, operation) {
  operation();
  passed++;
  console.log(`${name}: PASS`);
}

const expected = {
  owner: [
    "workspace:read",
    "workspace:update",
    "workspace:delete",
    "workspace:transfer",
    "project:read",
    "project:create",
    "project:update",
    "project:delete",
    "asset:read",
    "asset:upload",
    "asset:delete",
    "asset:download",
    "generation:create",
    "credits:read",
    "credits:purchase",
    "billing:manage",
    "members:manage",
  ],
  editor: [
    "workspace:read",
    "project:read",
    "project:create",
    "project:update",
    "asset:read",
    "asset:upload",
    "asset:download",
    "generation:create",
    "credits:read",
  ],
  viewer: [
    "workspace:read",
    "project:read",
    "asset:read",
    "asset:download",
  ],
};

test("01 Role catalog integrity", () => {
  assert.deepEqual(
    [...WORKSPACE_ROLES],
    ["owner", "editor", "viewer"]
  );
});

test("02 Permission catalog integrity", () => {
  assert.deepEqual(
    [...WORKSPACE_PERMISSIONS].sort(),
    [...expected.owner].sort()
  );
});

for (const role of WORKSPACE_ROLES) {
  for (const permission of WORKSPACE_PERMISSIONS) {
    test(`${role} / ${permission}`, () => {
      const allowed =
        expected[role].includes(permission);

      assert.equal(
        hasWorkspacePermission(role, permission),
        allowed
      );

      if (allowed) {
        assert.doesNotThrow(() =>
          assertWorkspacePermission(role, permission)
        );
      } else {
        assert.throws(
          () => assertWorkspacePermission(role, permission),
          /WORKSPACE_ACCESS_DENIED/
        );
      }
    });
  }
}

test("Unknown roles fail closed", () => {
  for (const role of [
    null,
    undefined,
    "",
    "admin",
    "superadmin",
    "OWNER",
    " owner ",
    "__proto__",
    "constructor",
    {},
    [],
    1,
  ]) {
    assert.equal(isWorkspaceRole(role), false);

    for (const permission of WORKSPACE_PERMISSIONS) {
      assert.equal(
        hasWorkspacePermission(role, permission),
        false
      );
    }

    assert.deepEqual(
      getWorkspacePermissions(role),
      []
    );
  }
});

test("Unknown permissions fail closed", () => {
  for (const permission of [
    null,
    undefined,
    "",
    "*",
    "admin:manage",
    "platform:manage",
    "__proto__",
    "constructor",
    {},
    [],
    1,
  ]) {
    assert.equal(
      isWorkspacePermission(permission),
      false
    );

    for (const role of WORKSPACE_ROLES) {
      assert.equal(
        hasWorkspacePermission(role, permission),
        false
      );
    }
  }
});

test("Permission catalog immutable", () => {
  assert.ok(Object.isFrozen(WORKSPACE_PERMISSIONS));
  assert.ok(Object.isFrozen(WORKSPACE_ROLES));

  assert.throws(
    () => WORKSPACE_PERMISSIONS.push("platform:admin"),
    TypeError
  );
});

test("Role permissions immutable", () => {
  for (const role of WORKSPACE_ROLES) {
    const permissions = getWorkspacePermissions(role);

    assert.ok(Object.isFrozen(permissions));

    assert.deepEqual(
      [...permissions].sort(),
      [...expected[role]].sort()
    );

    assert.throws(
      () => permissions.push("platform:admin"),
      TypeError
    );
  }
});

test("Owner can assign editor and viewer", () => {
  assert.equal(
    canAssignWorkspaceRole("owner", "editor"),
    true
  );

  assert.equal(
    canAssignWorkspaceRole("owner", "viewer"),
    true
  );
});

test("Direct owner assignment blocked", () => {
  for (const role of WORKSPACE_ROLES) {
    assert.equal(
      canAssignWorkspaceRole(role, "owner"),
      false
    );
  }
});

test("Editor privilege escalation blocked", () => {
  for (const role of WORKSPACE_ROLES) {
    assert.equal(
      canAssignWorkspaceRole("editor", role),
      false
    );
  }
});

test("Viewer privilege escalation blocked", () => {
  for (const role of WORKSPACE_ROLES) {
    assert.equal(
      canAssignWorkspaceRole("viewer", role),
      false
    );
  }
});

test("Platform admin role rejected", () => {
  assert.equal(
    canAssignWorkspaceRole("admin", "editor"),
    false
  );

  assert.equal(
    canAssignWorkspaceRole("owner", "admin"),
    false
  );
});

test("Invalid role assignment rejected", () => {
  assert.equal(
    canAssignWorkspaceRole(null, "editor"),
    false
  );

  assert.equal(
    canAssignWorkspaceRole("owner", null),
    false
  );
});

assert.equal(passed, 63);

console.log(`RBAC SECURITY: ${passed}/63 PASS`);
