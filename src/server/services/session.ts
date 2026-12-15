import "server-only";

import {
  resolveSession,
  renewSession,
  revokeSession,
} from "../repositories/session";

import {
  readSessionCookie,
  createSessionCookie,
  clearSessionCookie,
} from "../security/session-cookie";

export async function getRequestSession(
  request: Request,
) {
  const token = readSessionCookie(request);

  if (!token) {
    return null;
  }

  return resolveSession(token);
}

export async function refreshRequestSession(
  request: Request,
) {
  const token = readSessionCookie(request);

  if (!token) {
    return null;
  }

  const renewed = await renewSession(token);

  if (!renewed) {
    return null;
  }

  const session = await resolveSession(token);

  if (!session) {
    return null;
  }

  return Object.freeze({
    session,
    cookie: createSessionCookie(
      token,
      session.expiresAt
    ),
  });
}

export async function logoutRequestSession(
  request: Request,
): Promise<string> {
  const token = readSessionCookie(request);

  if (token) {
    await revokeSession(token);
  }

  return clearSessionCookie();
}
