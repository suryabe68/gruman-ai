import "server-only";

import { withTransaction } from "../db/transaction";

import {
  isWorkspaceRole,
  isWorkspacePermission,
  hasWorkspacePermission,
  type WorkspaceRole,
  type WorkspacePermission,
} from "../security/rbac";

import {
  isValidSessionToken,
} from "../security/session-token";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type WorkspaceIdentityRow = {
  authenticated_user_id: string;
  authenticated_session_id: string;
  authenticated_workspace_id: string;
  authenticated_workspace_role: string;
};

export type AuthorizedWorkspace = Readonly<{
  userId: string;
  sessionId: string;
  workspaceId: string;
  role: WorkspaceRole;
  permission: WorkspacePermission;
}>;

export function isValidWorkspaceId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

export function validateWorkspaceIdentity(
  row: WorkspaceIdentityRow,
  workspaceId: string,
  permission: WorkspacePermission
): AuthorizedWorkspace | null {

  if (
    !isValidWorkspaceId(workspaceId) ||
    !isValidWorkspaceId(row.authenticated_user_id) ||
    !isValidWorkspaceId(row.authenticated_session_id) ||
    row.authenticated_workspace_id !== workspaceId ||
    !isWorkspaceRole(row.authenticated_workspace_role) ||
    !hasWorkspacePermission(
      row.authenticated_workspace_role,
      permission
    )
  ) {
    return null;
  }

  return Object.freeze({
    userId: row.authenticated_user_id,
    sessionId: row.authenticated_session_id,
    workspaceId,
    role: row.authenticated_workspace_role,
    permission,
  });
}

export async function authorizeWorkspace(
  sessionToken: unknown,
  workspaceId: unknown,
  permission: unknown
): Promise<AuthorizedWorkspace | null> {

  if (process.env.NODE_ENV !== "test") {
    throw new Error(
      "WORKSPACE_AUTHORIZATION_NOT_ENABLED"
    );
  }

  if (
    typeof sessionToken !== "string" ||
    !isValidSessionToken(sessionToken) ||
    !isValidWorkspaceId(workspaceId) ||
    !isWorkspacePermission(permission)
  ) {
    return null;
  }

  try {
    return await withTransaction(
      "app",
      async (tx) => {

        const result =
          await tx.query<WorkspaceIdentityRow>(
            `SELECT
               authenticated_user_id,
               authenticated_session_id,
               authenticated_workspace_id,
               authenticated_workspace_role
             FROM
               gruman_security.resolve_workspace_identity(
                 $1::text,
                 $2::uuid
               )`,
            [sessionToken, workspaceId]
          );

        if (result.rows.length !== 1) {
          return null;
        }

        return validateWorkspaceIdentity(
          result.rows[0],
          workspaceId,
          permission
        );
      },
      { readOnly: true }
    );
  } catch (error: unknown) {

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "42501"
    ) {
      return null;
    }

    throw new Error(
      "WORKSPACE_AUTHORIZATION_UNAVAILABLE"
    );
  }
}
