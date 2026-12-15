import {
  authJson,
  authError,
  assertSameOrigin,
} from "@/server/auth/http";

import {
  refreshRequestSession,
} from "@/server/services/session";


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

  try {
    const result =
      await refreshRequestSession(request);

    if (!result) {
      return authError(
        "UNAUTHENTICATED",
        "Authentication required.",
        401
      );
    }

    const response = authJson(
      {
        ok: true,
        data: {
          authenticated: true,
          userId: result.session.userId,
          expiresAt:
            result.session.expiresAt.toISOString(),
        },
      },
      200
    );

    response.headers.append(
      "Set-Cookie",
      result.cookie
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
