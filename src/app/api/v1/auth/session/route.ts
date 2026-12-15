import {
  authJson,
  authError,
} from "@/server/auth/http";

import {
  getRequestSession,
} from "@/server/services/session";


export async function GET(
  request: Request
): Promise<Response> {

  if (process.env.NODE_ENV !== "test") {
    return authError(
      "AUTH_UNAVAILABLE",
      "Authentication is temporarily unavailable.",
      503
    );
  }

  try {
    const session =
      await getRequestSession(request);

    if (!session) {
      return authError(
        "UNAUTHENTICATED",
        "Authentication required.",
        401
      );
    }

    return authJson(
      {
        ok: true,
        data: {
          authenticated: true,
          userId: session.userId,
          expiresAt:
            session.expiresAt.toISOString(),
        },
      },
      200
    );

  } catch {
    return authError(
      "AUTH_UNAVAILABLE",
      "Authentication is temporarily unavailable.",
      503
    );
  }
}
