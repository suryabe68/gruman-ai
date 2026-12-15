import "server-only";

import {
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";

export const OAUTH_POLICY = Object.freeze({
  stateBytes: 32,
  nonceBytes: 32,
  verifierBytes: 32,
  transactionExpirySeconds: 600,
  provider: "google",
  challengeMethod: "S256",
} as const);

function randomToken(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

export function generateOAuthState(): string {
  return randomToken(OAUTH_POLICY.stateBytes);
}

export function generateOAuthNonce(): string {
  return randomToken(OAUTH_POLICY.nonceBytes);
}

export function generatePkceVerifier(): string {
  return randomToken(OAUTH_POLICY.verifierBytes);
}

export function isValidOAuthToken(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^[A-Za-z0-9_-]{43}$/.test(value) &&
    Buffer.from(value, "base64url")
      .toString("base64url") === value
  );
}

export function createPkceChallenge(
  verifier: string
): string {
  if (!isValidOAuthToken(verifier)) {
    throw new Error("INVALID_PKCE_VERIFIER");
  }

  return createHash("sha256")
    .update(verifier, "ascii")
    .digest("base64url");
}

export function hashOAuthToken(
  token: string
): string {
  if (!isValidOAuthToken(token)) {
    throw new Error("INVALID_OAUTH_TOKEN");
  }

  return createHash("sha256")
    .update(token, "ascii")
    .digest("hex");
}

export function verifyOAuthToken(
  token: unknown,
  expectedHash: unknown
): boolean {
  if (
    !isValidOAuthToken(token) ||
    typeof expectedHash !== "string" ||
    !/^[0-9a-f]{64}$/.test(expectedHash)
  ) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(hashOAuthToken(token), "hex"),
    Buffer.from(expectedHash, "hex")
  );
}

export function createOAuthTransaction() {
  const state = generateOAuthState();
  const nonce = generateOAuthNonce();
  const verifier = generatePkceVerifier();

  return Object.freeze({
    state,
    stateHash: hashOAuthToken(state),
    nonce,
    nonceHash: hashOAuthToken(nonce),
    verifier,
    challenge: createPkceChallenge(verifier),
    expiresAt: new Date(
      Date.now() +
      OAUTH_POLICY.transactionExpirySeconds * 1000
    ),
  });
}
