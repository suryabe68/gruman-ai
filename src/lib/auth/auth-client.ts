export type AuthClientErrorCode =
  | "INVALID_REQUEST"
  | "AUTHENTICATION_REQUIRED"
  | "ACCESS_DENIED"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INVALID_RESPONSE"
  | "REQUEST_FAILED";

export class AuthClientError extends Error {
  constructor(
    public readonly code: AuthClientErrorCode,
    public readonly status: number
  ) {
    super(code);
    this.name = "AuthClientError";
  }
}

const AUTH_ENDPOINTS = Object.freeze({
  login: "/api/v1/auth/login",
  session: "/api/v1/auth/session",
  logout: "/api/v1/auth/logout",
  refresh: "/api/v1/auth/session/refresh",
  registrationOtp: "/api/v1/auth/register/otp",
  registrationComplete: "/api/v1/auth/register/complete",
  googleStart: "/api/v1/auth/google/start",
});

type AuthEndpoint = keyof typeof AUTH_ENDPOINTS;

type JsonObject = Record<string, unknown>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function isJsonObject(
  value: unknown
): value is JsonObject {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function errorCode(
  status: number
): AuthClientErrorCode {
  switch (status) {
    case 400:
      return "INVALID_REQUEST";
    case 401:
      return "AUTHENTICATION_REQUIRED";
    case 403:
      return "ACCESS_DENIED";
    case 429:
      return "RATE_LIMITED";
    default:
      return status >= 500
        ? "SERVICE_UNAVAILABLE"
        : "REQUEST_FAILED";
  }
}

async function authRequest(
  endpoint: AuthEndpoint,
  method: "GET" | "POST",
  body?: JsonObject
): Promise<JsonObject> {

  let response: Response;

  try {
    response = await fetch(
      AUTH_ENDPOINTS[endpoint],
      {
        method,
        credentials: "same-origin",
        mode: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: {
          Accept: "application/json",
          ...(body
            ? {
                "Content-Type": "application/json",
              }
            : {}),
        },
        ...(body
          ? { body: JSON.stringify(body) }
          : {}),
        signal: AbortSignal.timeout(20000),
      }
    );
  } catch {
    throw new AuthClientError(
      "SERVICE_UNAVAILABLE",
      0
    );
  }

  if (!response.ok) {
    throw new AuthClientError(
      errorCode(response.status),
      response.status
    );
  }

  const contentType =
    response.headers.get("content-type") || "";

  if (
    !contentType.toLowerCase()
      .startsWith("application/json")
  ) {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      response.status
    );
  }

  let result: unknown;

  try {
    result = await response.json();
  } catch {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      response.status
    );
  }

  if (
    !isJsonObject(result) ||
    result.ok === false
  ) {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      response.status
    );
  }

  return result;
}

export interface ServerSession {
  readonly userId: string;
  readonly expiresAt: string;
}

export function parseServerSession(
  result: unknown
): ServerSession {

  if (
    !isJsonObject(result) ||
    result.status !== "authenticated" ||
    typeof result.userId !== "string" ||
    !UUID_PATTERN.test(result.userId) ||
    typeof result.expiresAt !== "string"
  ) {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      200
    );
  }

  const expiresAt =
    Date.parse(result.expiresAt);

  if (
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now()
  ) {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      200
    );
  }

  return Object.freeze({
    userId: result.userId,
    expiresAt: new Date(expiresAt).toISOString(),
  });
}

export async function getServerSession():
Promise<ServerSession | null> {

  try {
    const result = await authRequest(
      "session",
      "GET"
    );

    return parseServerSession(result);

  } catch (error) {
    if (
      error instanceof AuthClientError &&
      error.status === 401
    ) {
      return null;
    }

    throw error;
  }
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<ServerSession> {

  await authRequest(
    "login",
    "POST",
    {
      email: email.trim().toLowerCase(),
      password,
    }
  );

  const session = await getServerSession();

  if (!session) {
    throw new AuthClientError(
      "AUTHENTICATION_REQUIRED",
      401
    );
  }

  return session;
}

export async function requestRegistrationCode(
  email: string
): Promise<string> {

  const result = await authRequest(
    "registrationOtp",
    "POST",
    {
      email: email.trim().toLowerCase(),
    }
  );

  if (
    typeof result.challengeId !== "string" ||
    !UUID_PATTERN.test(result.challengeId)
  ) {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      202
    );
  }

  return result.challengeId;
}

export interface RegistrationInput {
  email: string;
  fullName: string;
  password: string;
  challengeId: string;
  otp: string;
}

export async function completeRegistration(
  input: RegistrationInput
): Promise<void> {

  const result = await authRequest(
    "registrationComplete",
    "POST",
    {
      email: input.email.trim().toLowerCase(),
      fullName: input.fullName.trim(),
      password: input.password,
      challengeId: input.challengeId,
      otp: input.otp,
    }
  );

  if (result.status !== "created") {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      201
    );
  }
}

export async function refreshServerSession():
Promise<ServerSession> {

  const result = await authRequest(
    "refresh",
    "POST"
  );

  return parseServerSession(result);
}

export async function logoutServerSession():
Promise<void> {

  const result = await authRequest(
    "logout",
    "POST"
  );

  if (result.status !== "signed_out") {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      200
    );
  }
}

export function safeAuthRedirect(
  value: unknown
): string {

  if (
    value === "/workspace" ||
    value === "/studio" ||
    value === "/assets"
  ) {
    return value;
  }

  return "/workspace";
}

export async function startGoogleSignIn(
  redirectPath: string
): Promise<string> {

  const result = await authRequest(
    "googleStart",
    "POST",
    {
      redirectPath:
        safeAuthRedirect(redirectPath),
    }
  );

  if (
    typeof result.authorizationUrl !== "string" ||
    result.authorizationUrl.length > 8192
  ) {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      200
    );
  }

  let url: URL;

  try {
    url = new URL(result.authorizationUrl);
  } catch {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      200
    );
  }

  if (
    url.origin !== "https://accounts.google.com" ||
    url.pathname !== "/o/oauth2/v2/auth" ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new AuthClientError(
      "INVALID_RESPONSE",
      200
    );
  }

  return url.href;
}
