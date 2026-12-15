import "server-only";

import {
  isValidSessionToken,
  SESSION_POLICY,
} from "./session-token";

export function getSessionCookieName(): string {
  return process.env.NODE_ENV === "production"
    ? SESSION_POLICY.cookieName
    : "gruman_session_dev";
}

function getCookieAttributes(): string {
  const attributes = [
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
  ];

  if (process.env.NODE_ENV === "production") {
    attributes.push("Secure");
  }

  return attributes.join("; ");
}

export function createSessionCookie(
  token: string,
  expiresAt: Date,
): string {
  if (!isValidSessionToken(token)) {
    throw new Error("INVALID_SESSION_TOKEN");
  }

  const remainingSeconds = Math.floor(
    (expiresAt.getTime() - Date.now()) / 1000
  );

  if (
    !Number.isFinite(remainingSeconds) ||
    remainingSeconds <= 0
  ) {
    throw new Error("INVALID_SESSION_EXPIRY");
  }

  const maxAge = Math.min(
    remainingSeconds,
    SESSION_POLICY.slidingExpirySeconds
  );

  return [
    `${getSessionCookieName()}=${token}`,
    `Max-Age=${maxAge}`,
    getCookieAttributes(),
  ].join("; ");
}

export function clearSessionCookie(): string {
  return [
    `${getSessionCookieName()}=`,
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    getCookieAttributes(),
  ].join("; ");
}

export function readSessionCookie(
  request: Request,
): string | null {
  const header = request.headers.get("cookie");

  if (!header || header.length > 8192) {
    return null;
  }

  const name = getSessionCookieName();
  let token: string | null = null;

  for (const entry of header.split(";")) {
    const part = entry.trim();
    const separator = part.indexOf("=");

    if (separator < 0) {
      continue;
    }

    if (part.slice(0, separator) !== name) {
      continue;
    }

    if (token !== null) {
      return null;
    }

    const value = part.slice(separator + 1);

    if (!isValidSessionToken(value)) {
      return null;
    }

    token = value;
  }

  return token;
}
