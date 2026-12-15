import "server-only";

import {
  readSessionCookie,
} from "../security/session-cookie";

import {
  resolveSession,
} from "../repositories/session";

import {
  authorizeWorkspace,
  isValidWorkspaceId,
  type AuthorizedWorkspace,
} from "../repositories/workspace-authorization";

import {
  isWorkspacePermission,
  type WorkspacePermission,
} from "../security/rbac";

export class AuthorizationError extends Error {
  constructor(
    public readonly status: 401 | 403 | 503
  ) {
    super(
      status === 401
        ? "AUTHENTICATION_REQUIRED"
        : status === 403
          ? "ACCESS_DENIED"
          : "AUTHORIZATION_UNAVAILABLE"
    );

    this.name = "AuthorizationError";
  }
}

function assertAuthorizationEnabled(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new AuthorizationError(503);
  }
}

export async function requireAuthenticatedUser(
  request: Request
) {
  assertAuthorizationEnabled();

  const token = readSessionCookie(request);

  if (!token) {
    throw new AuthorizationError(401);
  }

  let session;

  try {
    session = await resolveSession(token);
  } catch {
    throw new AuthorizationError(503);
  }

  if (!session) {
    throw new AuthorizationError(401);
  }

  return session;
}

export async function requireWorkspacePermission(
  request: Request,
  workspaceId: string,
  permission: WorkspacePermission
): Promise<AuthorizedWorkspace> {

  assertAuthorizationEnabled();

  const token = readSessionCookie(request);

  if (!token) {
    throw new AuthorizationError(401);
  }

  if (
    !isValidWorkspaceId(workspaceId) ||
    !isWorkspacePermission(permission)
  ) {
    throw new AuthorizationError(403);
  }

  let authorization;

  try {
    authorization = await authorizeWorkspace(
      token,
      workspaceId,
      permission
    );
  } catch {
    throw new AuthorizationError(503);
  }

  if (!authorization) {
    throw new AuthorizationError(403);
  }

  return authorization;
}

export async function requirePlatformAdmin(
  request: Request
): Promise<never> {
  void request;

  throw new AuthorizationError(503);
}
