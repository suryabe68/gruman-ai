import {
  authJson,
  authError,
  assertSameOrigin,
} from "@/server/auth/http";

import {
  readBoundedJson,
} from "@/server/security/request-body";

import {
  resolveTrustedClientIp,
} from "@/server/security/trusted-client-ip";

import {
  loginWithPassword,
} from "@/server/services/login";

import {
  resolveSession,
} from "@/server/repositories/session";

import {
  createSessionCookie,
} from "@/server/security/session-cookie";


export async function POST(
  request: Request
): Promise<Response> {

  try {
    assertSameOrigin(request);
  } catch {
    return authError(
      "FORBIDDEN",
      "Request not allowed.",
      403
    );
  }

  if (process.env.NODE_ENV !== "test") {
    return authError(
      "AUTH_UNAVAILABLE",
      "Authentication is temporarily unavailable.",
      503
    );
  }

  let trustedIp: string;

  try {
    trustedIp = resolveTrustedClientIp(request);
  } catch {
    return authError(
      "AUTH_UNAVAILABLE",
      "Authentication is temporarily unavailable.",
      503
    );
  }

  let input: unknown;

  try {
    input = await readBoundedJson(request);
  } catch {
    return authError(
      "INVALID_REQUEST",
      "Invalid request.",
      400
    );
  }

  try {
    const result = await loginWithPassword(
      input,
      trustedIp
    );

    if (result.status !== "authenticated") {
      return authError(
        "INVALID_CREDENTIALS",
        "Unable to sign in with these credentials.",
        401
      );
    }

    const session = await resolveSession(
      result.sessionToken
    );

    if (
      !session ||
      session.sessionId !== result.sessionId ||
      session.userId !== result.userId
    ) {
      throw new Error("SESSION_UNAVAILABLE");
    }

    const cookie = createSessionCookie(
      result.sessionToken,
      session.expiresAt
    );

    const response = authJson(
      {
        ok: true,
        data: {
          status: "authenticated",
          userId: session.userId,
        },
      },
      200
    );

    response.headers.append(
      "Set-Cookie",
      cookie
    );

    return response;

  } catch {
    return authError(
      "AUTH_UNAVAILABLE",
      "Authentication is temporarily unavailable.",
      503
    );
  }
}
