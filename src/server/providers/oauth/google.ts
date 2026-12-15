import "server-only";

import {
  isValidOAuthToken,
  createPkceChallenge,
} from "../../security/oauth";

const AUTHORIZATION_ENDPOINT =
  "https://accounts.google.com/o/oauth2/v2/auth";

export const GOOGLE_OAUTH_CALLBACK_PATH =
  "/api/v1/auth/google/callback";

export function getGoogleRedirectUri(): string {
  const configuredUrl =
    process.env.NEXT_PUBLIC_APP_URL;

  if (!configuredUrl) {
    throw new Error("OAUTH_ORIGIN_UNAVAILABLE");
  }

  const url = new URL(configuredUrl);

  const local =
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(url.hostname);

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    (
      url.protocol !== "https:" &&
      !(
        local &&
        process.env.NODE_ENV !== "production"
      )
    )
  ) {
    throw new Error("INVALID_OAUTH_ORIGIN");
  }

  return new URL(
    GOOGLE_OAUTH_CALLBACK_PATH,
    url.origin
  ).href;
}

export function createGoogleAuthorizationUrl(
  input: Readonly<{
    state: string;
    nonce: string;
    verifier: string;
  }>
): string {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("GOOGLE_OAUTH_NOT_ENABLED");
  }

  const clientId =
    process.env.GOOGLE_OAUTH_CLIENT_ID;

  if (
    !clientId ||
    clientId.length > 512 ||
    !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/
      .test(clientId)
  ) {
    throw new Error("GOOGLE_CLIENT_ID_UNAVAILABLE");
  }

  if (
    !isValidOAuthToken(input.state) ||
    !isValidOAuthToken(input.nonce) ||
    !isValidOAuthToken(input.verifier)
  ) {
    throw new Error("INVALID_OAUTH_TRANSACTION");
  }

  const url = new URL(AUTHORIZATION_ENDPOINT);

  url.searchParams.set("client_id", clientId);
  url.searchParams.set(
    "redirect_uri",
    getGoogleRedirectUri()
  );
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", input.nonce);
  url.searchParams.set(
    "code_challenge",
    createPkceChallenge(input.verifier)
  );
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("access_type", "online");
  url.searchParams.set("prompt", "select_account");

  return url.href;
}
