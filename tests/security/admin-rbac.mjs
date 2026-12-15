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

    return nextResolve(specifier, context);
  }
});

const {
  PLATFORM_ADMIN_ROLES,
  PLATFORM_ADMIN_PERMISSIONS,
  hasPlatformAdminPermission,
  isPlatformAdminRole,
} = await import(
  "../../src/server/security/admin-rbac.ts"
);

const expected = {
  superadmin: [...PLATFORM_ADMIN_PERMISSIONS],

  finance: [
    "platform:finance:read",
    "platform:finance:manage"
  ],

  support: [
    "platform:users:read",
    "platform:jobs:read"
  ],

  operations: [
    "platform:jobs:read",
    "platform:jobs:manage"
  ],

  analyst: [
    "platform:analytics:read"
  ]
};

let passed = 0;

for (const role of PLATFORM_ADMIN_ROLES) {
  for (const permission of PLATFORM_ADMIN_PERMISSIONS) {

    assert.equal(
      hasPlatformAdminPermission(role, permission),
      expected[role].includes(permission)
    );

    passed++;
  }
}

for (const role of [
  "owner",
  "editor",
  "viewer",
  "admin",
  "__proto__",
  "constructor",
  null,
  undefined
]) {

  assert.equal(isPlatformAdminRole(role), false);

  for (const permission of PLATFORM_ADMIN_PERMISSIONS) {
    assert.equal(
      hasPlatformAdminPermission(role, permission),
      false
    );
  }

  passed++;
}

for (const role of PLATFORM_ADMIN_ROLES) {
  for (const permission of [
    "*",
    "workspace:delete",
    "members:manage",
    "__proto__",
    null,
    undefined
  ]) {
    assert.equal(
      hasPlatformAdminPermission(role, permission),
      false
    );
  }

  passed++;
}

assert.ok(Object.isFrozen(PLATFORM_ADMIN_ROLES));
assert.ok(Object.isFrozen(PLATFORM_ADMIN_PERMISSIONS));

passed++;

assert.equal(passed, 69);

console.log(
  `PLATFORM ADMIN POLICY: ${passed}/69 PASS`
);
