import "server-only";

import {
  loginSchema,
} from "../validators/login";

import {
  createLoginRateLimitIdentities,
} from "../security/login-rate-limit";

import {
  authenticatePassword,
} from "../security/login-password";

import {
  generateSessionToken,
  hashSessionToken,
} from "../security/session-token";

import {
  reserveLogin,
  findLoginIdentity,
  completeLogin,
} from "../repositories/login";

export type LoginResult =
  | Readonly<{
      status: "rejected";
    }>
  | Readonly<{
      status: "authenticated";
      userId: string;
      sessionId: string;
      sessionToken: string;
    }>;

const REJECTED = Object.freeze({
  status: "rejected" as const,
});

export async function loginWithPassword(
  input: unknown,
  trustedClientIp: string,
): Promise<LoginResult> {

  // Fail closed until authentication integration
  // and trusted proxy configuration are approved.
  if (process.env.NODE_ENV !== "test") {
    throw new Error("PASSWORD_LOGIN_NOT_ENABLED");
  }

  const parsed = loginSchema.safeParse(input);

  if (!parsed.success) {
    return REJECTED;
  }

  const { email, password } = parsed.data;

  const identities =
    createLoginRateLimitIdentities(
      email,
      trustedClientIp
    );

  // Reservation commits before password verification.
  const ticketId = await reserveLogin(
    email,
    identities.emailHash,
    identities.ipHash
  );

  if (!ticketId) {
    return REJECTED;
  }

  const identity = await findLoginIdentity(ticketId, email);

  const authenticated =
    await authenticatePassword(
      password,
      identity
    );

  if (
    !authenticated ||
    !identity ||
    !identity.passwordHash
  ) {
    return REJECTED;
  }

  const sessionToken = generateSessionToken();

  const sessionTokenHash =
    hashSessionToken(sessionToken);

  const sessionId = await completeLogin(
    ticketId,
    email,
    identity.userId,
    identity.passwordHash,
    sessionTokenHash
  );

  if (!sessionId) {
    return REJECTED;
  }

  // Internal server-side result only.
  // Never serialize this object into an HTTP JSON body.
  return Object.freeze({
    status: "authenticated",
    userId: identity.userId,
    sessionId,
    sessionToken,
  });
}
