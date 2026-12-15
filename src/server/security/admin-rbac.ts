import "server-only";

export const PLATFORM_ADMIN_ROLES = Object.freeze([
  "superadmin",
  "finance",
  "support",
  "operations",
  "analyst",
] as const);

export type PlatformAdminRole =
  (typeof PLATFORM_ADMIN_ROLES)[number];

export const PLATFORM_ADMIN_PERMISSIONS = Object.freeze([
  "platform:users:read",
  "platform:users:manage",
  "platform:finance:read",
  "platform:finance:manage",
  "platform:jobs:read",
  "platform:jobs:manage",
  "platform:analytics:read",
  "platform:audit:read",
  "platform:security:manage",
  "platform:admins:manage",
  "platform:settings:manage",
] as const);

export type PlatformAdminPermission =
  (typeof PLATFORM_ADMIN_PERMISSIONS)[number];

const ADMIN_POLICY: Readonly<
  Record<
    PlatformAdminRole,
    readonly PlatformAdminPermission[]
  >
> = Object.freeze({

  superadmin: PLATFORM_ADMIN_PERMISSIONS,

  finance: Object.freeze([
    "platform:finance:read",
    "platform:finance:manage",
  ] as const),

  support: Object.freeze([
    "platform:users:read",
    "platform:jobs:read",
  ] as const),

  operations: Object.freeze([
    "platform:jobs:read",
    "platform:jobs:manage",
  ] as const),

  analyst: Object.freeze([
    "platform:analytics:read",
  ] as const),

});

export function isPlatformAdminRole(
  value: unknown
): value is PlatformAdminRole {
  return (
    typeof value === "string" &&
    PLATFORM_ADMIN_ROLES.some(
      role => role === value
    )
  );
}

export function hasPlatformAdminPermission(
  role: unknown,
  permission: unknown
): boolean {

  if (
    !isPlatformAdminRole(role) ||
    typeof permission !== "string"
  ) {
    return false;
  }

  return ADMIN_POLICY[role].some(
    allowed => allowed === permission
  );
}
