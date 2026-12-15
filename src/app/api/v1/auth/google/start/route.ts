import {
  authError,
  assertSameOrigin,
} from "@/server/auth/http";


export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch {
    return authError(
      "FORBIDDEN",
      "Request rejected",
      403
    );
  }

  return authError(
    "GOOGLE_AUTH_UNAVAILABLE",
    "Google sign-in is currently unavailable",
    503
  );
}
