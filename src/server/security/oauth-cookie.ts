import "server-only";

import {
  generateOAuthState,
  isValidOAuthToken,
  hashOAuthToken,
  OAUTH_POLICY,
} from "./oauth";

export function getOAuthCookieName(): string {
  return process.env.NODE_ENV === "production"
    ? "__Host-gruman_oauth"
    : "gruman_oauth_dev";
}

function cookieAttributes(): string {
  return [
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    ...(process.env.NODE_ENV === "production"
      ? ["Secure"]
      : []),
  ].join("; ");
}

export function createOAuthBrowserBinding() {
  const token = generateOAuthState();

  return Object.freeze({
    token,
    tokenHash: hashOAuthToken(token),
    cookie: [
      `${getOAuthCookieName()}=${token}`,
      cookieAttributes(),
      `Max-Age=${OAUTH_POLICY.transactionExpirySeconds}`,
    ].join("; "),
  });
}

export function readOAuthBrowserBinding(
  request: Request
): string | null {
  const header = request.headers.get("cookie");

  if (!header || header.length > 8192) {
    return null;
  }

  const name = getOAuthCookieName();

  let found: string | null = null;

  for (const entry of header.split(";")) {
    const value = entry.trim();
    const separator = value.indexOf("=");

    if (separator < 0) {
      continue;
    }

    if (value.slice(0, separator) !== name) {
      continue;
    }

    if (found !== null) {
      return null;
    }

    const token = value.slice(separator + 1);

    if (!isValidOAuthToken(token)) {
      return null;
    }

    found = token;
  }

  return found;
}

export function clearOAuthBrowserBinding(): string {
  return [
    `${getOAuthCookieName()}=`,
    cookieAttributes(),
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ].join("; ");
}
