import {
  authJson,
  authError,
  assertSameOrigin,
} from "@/server/auth/http";

import {
  logoutRequestSession,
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
    const cookie =
      await logoutRequestSession(request);

    const response = authJson(
      {
        ok: true,
        data: {
          status: "signed_out",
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
      "Unable to complete sign out.",
      503
    );
  }
}
