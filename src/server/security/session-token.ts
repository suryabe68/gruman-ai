import "server-only";

import {
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";

export const SESSION_POLICY = Object.freeze({
  tokenBytes: 32,
  slidingExpirySeconds: 7 * 24 * 60 * 60,
  absoluteExpirySeconds: 30 * 24 * 60 * 60,
  cookieName: "__Host-gruman_session",
});

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isValidSessionToken(
  token: unknown,
): token is string {
  return (
    typeof token === "string" &&
    token.length === 64 &&
    TOKEN_PATTERN.test(token)
  );
}

export function generateSessionToken(): string {
  return randomBytes(
    SESSION_POLICY.tokenBytes,
  ).toString("hex");
}

export function hashSessionToken(
  token: string,
): string {
  if (!isValidSessionToken(token)) {
    throw new Error("INVALID_SESSION_TOKEN");
  }

  return createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

export function verifySessionToken(
  token: unknown,
  expectedHash: unknown,
): boolean {
  if (
    !isValidSessionToken(token) ||
    !isValidSessionToken(expectedHash)
  ) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(hashSessionToken(token), "hex"),
    Buffer.from(expectedHash, "hex"),
  );
}

export function createSessionExpiry(
  now: Date = new Date(),
): {
  expiresAt: Date;
  absoluteExpiresAt: Date;
} {
  const timestamp = now.getTime();

  if (!Number.isFinite(timestamp)) {
    throw new Error("INVALID_SESSION_TIMESTAMP");
  }

  return {
    expiresAt: new Date(
      timestamp +
      SESSION_POLICY.slidingExpirySeconds * 1000
    ),

    absoluteExpiresAt: new Date(
      timestamp +
      SESSION_POLICY.absoluteExpirySeconds * 1000
    ),
  };
}
