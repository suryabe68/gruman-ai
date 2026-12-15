import "server-only";

import {
  verifyGoogleOAuthCallback,
} from "./google-oauth";

import {
  completeGoogleAccount,
} from "../repositories/google-account";

import {
  generateSessionToken,
  hashSessionToken,
} from "../security/session-token";

import {
  resolveSession,
  revokeSession,
} from "../repositories/session";

import {
  createSessionCookie,
} from "../security/session-cookie";

import {
  clearOAuthBrowserBinding,
} from "../security/oauth-cookie";

export async function completeGoogleSignIn(
  request: Request
) {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("GOOGLE_SIGN_IN_NOT_ENABLED");
  }

  const callback =
    await verifyGoogleOAuthCallback(request);

  if (!callback.identity.emailAuthoritative) {
    throw new Error("GOOGLE_EMAIL_NOT_AUTHORITATIVE");
  }

  const token = generateSessionToken();

  const account = await completeGoogleAccount(
    callback.identity,
    hashSessionToken(token),
    callback.binding
  );

  if (!account) {
    throw new Error("GOOGLE_SIGN_IN_REJECTED");
  }

  try {
    const session = await resolveSession(token);

    if (
      !session ||
      session.userId !== account.userId ||
      session.sessionId !== account.sessionId
    ) {
      throw new Error("GOOGLE_SESSION_INVALID");
    }

    return Object.freeze({
      userId: account.userId,
      redirectPath: callback.redirectPath,
      sessionCookie: createSessionCookie(
        token,
        session.expiresAt
      ),
      clearOAuthCookie: clearOAuthBrowserBinding(),
    });

  } catch {
    try {
      const revoked = await revokeSession(token);

      if (!revoked) {
        throw new Error("SESSION_REVOCATION_FAILED");
      }
    } catch {
      throw new Error("GOOGLE_SESSION_RECOVERY_REQUIRED");
    }

    throw new Error("GOOGLE_SESSION_ISSUANCE_FAILED");
  }
}
