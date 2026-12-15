import {
  authError,
} from "@/server/auth/http";

import {
  clearOAuthBrowserBinding,
} from "@/server/security/oauth-cookie";


export async function GET() {
  const response = authError(
    "GOOGLE_AUTH_UNAVAILABLE",
    "Google sign-in is currently unavailable",
    503
  );

  response.headers.append(
    "Set-Cookie",
    clearOAuthBrowserBinding()
  );

  response.headers.set(
    "Referrer-Policy",
    "no-referrer"
  );

  return response;
}
