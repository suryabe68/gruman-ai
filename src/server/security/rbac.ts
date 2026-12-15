import "server-only";

export const WORKSPACE_ROLES = Object.freeze([
  "owner",
  "editor",
  "viewer",
] as const);

export type WorkspaceRole =
  (typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_PERMISSIONS = Object.freeze([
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
] as const);

export type WorkspacePermission =
  (typeof WORKSPACE_PERMISSIONS)[number];

const VIEWER_PERMISSIONS:
  readonly WorkspacePermission[] = Object.freeze([
    "workspace:read",
    "project:read",
    "asset:read",
    "asset:download",
  ]);

const EDITOR_PERMISSIONS:
  readonly WorkspacePermission[] = Object.freeze([
    ...VIEWER_PERMISSIONS,
    "project:create",
    "project:update",
    "asset:upload",
    "generation:create",
    "credits:read",
  ]);

const ROLE_PERMISSIONS: Readonly<
  Record<WorkspaceRole, readonly WorkspacePermission[]>
> = Object.freeze({
  owner: WORKSPACE_PERMISSIONS,
  editor: EDITOR_PERMISSIONS,
  viewer: VIEWER_PERMISSIONS,
});

export function isWorkspaceRole(
  value: unknown
): value is WorkspaceRole {
  return (
    value === "owner" ||
    value === "editor" ||
    value === "viewer"
  );
}

export function isWorkspacePermission(
  value: unknown
): value is WorkspacePermission {
  return (
    typeof value === "string" &&
    WORKSPACE_PERMISSIONS.some(
      permission => permission === value
    )
  );
}

export function hasWorkspacePermission(
  role: unknown,
  permission: unknown
): boolean {
  if (
    !isWorkspaceRole(role) ||
    !isWorkspacePermission(permission)
  ) {
    return false;
  }

  return ROLE_PERMISSIONS[role].includes(
    permission
  );
}

export function assertWorkspacePermission(
  role: unknown,
  permission: unknown
): void {
  if (!hasWorkspacePermission(role, permission)) {
    throw new Error("WORKSPACE_ACCESS_DENIED");
  }
}

export function getWorkspacePermissions(
  role: unknown
): readonly WorkspacePermission[] {
  if (!isWorkspaceRole(role)) {
    return Object.freeze([]);
  }

  return ROLE_PERMISSIONS[role];
}

export function canAssignWorkspaceRole(
  actorRole: unknown,
  targetRole: unknown
): boolean {
  return (
    actorRole === "owner" &&
    (
      targetRole === "editor" ||
      targetRole === "viewer"
    )
  );
}
