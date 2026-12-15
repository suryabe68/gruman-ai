import "server-only";

import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";

import {
  isValidOAuthToken,
  verifyOAuthToken,
} from "../../security/oauth";

import {
  getGoogleRedirectUri,
} from "./google";

const TOKEN_ENDPOINT =
  "https://oauth2.googleapis.com/token";

const JWKS_ENDPOINT =
  "https://www.googleapis.com/oauth2/v3/certs";

const MAX_RESPONSE_BYTES = 32768;
const REQUEST_TIMEOUT_MS = 10000;

const GOOGLE_ISSUERS = [
  "https://accounts.google.com",
  "accounts.google.com",
];

const googleKeys = createRemoteJWKSet(
  new URL(JWKS_ENDPOINT),
  {
    timeoutDuration: 5000,
    cooldownDuration: 30000,
    cacheMaxAge: 600000,
  }
);

function getGoogleClientId(): string {
  const value = process.env.GOOGLE_OAUTH_CLIENT_ID;

  if (
    !value ||
    value.length > 512 ||
    !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/
      .test(value)
  ) {
    throw new Error("GOOGLE_CONFIGURATION_UNAVAILABLE");
  }

  return value;
}

function getGoogleClientSecret(): string {
  const value =
    process.env.GOOGLE_OAUTH_CLIENT_SECRET;

  if (
    !value ||
    value.length < 16 ||
    value.length > 512 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new Error("GOOGLE_CONFIGURATION_UNAVAILABLE");
  }

  return value;
}

function assertLiveExchangeDisabled(): void {
  throw new Error("GOOGLE_LIVE_EXCHANGE_NOT_ENABLED");
}

async function readBoundedResponse(
  response: Response
): Promise<unknown> {
  const contentType =
    response.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (
    contentType !== "application/json" ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error("INVALID_GOOGLE_RESPONSE");
  }

  const reader = response.body.getReader();

  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      total += value.byteLength;

      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("GOOGLE_RESPONSE_TOO_LARGE");
      }

      chunks.push(value);
    }

    const bytes = Buffer.concat(chunks);

    const text = new TextDecoder(
      "utf-8",
      { fatal: true }
    ).decode(bytes);

    return JSON.parse(text) as unknown;

  } finally {
    reader.releaseLock();
  }
}

export async function exchangeGoogleAuthorizationCode(
  code: string,
  verifier: string
): Promise<string> {
  if (
    typeof code !== "string" ||
    code.length < 1 ||
    code.length > 4096 ||
    /[\s\p{Cc}]/u.test(code) ||
    !isValidOAuthToken(verifier)
  ) {
    throw new Error("INVALID_GOOGLE_AUTHORIZATION");
  }

  assertLiveExchangeDisabled();

  const body = new URLSearchParams({
    code,
    client_id: getGoogleClientId(),
    client_secret: getGoogleClientSecret(),
    redirect_uri: getGoogleRedirectUri(),
    grant_type: "authorization_code",
    code_verifier: verifier,
  });

  try {
    const response = await fetch(
      TOKEN_ENDPOINT,
      {
        method: "POST",
        headers: {
          "content-type":
            "application/x-www-form-urlencoded",
          accept: "application/json",
        },
        body,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(
          REQUEST_TIMEOUT_MS
        ),
      }
    );

    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("GOOGLE_EXCHANGE_REJECTED");
    }

    const data =
      await readBoundedResponse(response);

    if (
      !data ||
      typeof data !== "object" ||
      !("id_token" in data) ||
      typeof data.id_token !== "string" ||
      data.id_token.length > 16384
    ) {
      throw new Error("INVALID_GOOGLE_TOKEN_RESPONSE");
    }

    return data.id_token;

  } catch {
    throw new Error("GOOGLE_TOKEN_EXCHANGE_FAILED");
  }
}

export type VerifiedGoogleIdentity = Readonly<{
  provider: "google";
  subject: string;
  email: string;
  fullName: string;
  emailAuthoritative: boolean;
}>;

export function validateGoogleIdentityClaims(
  claims: Readonly<Record<string, unknown>>,
  expectedNonceHash: string,
  clientId: string
): VerifiedGoogleIdentity {
  const {
    iss,
    aud,
    azp,
    sub,
    email,
    email_verified,
    nonce,
    name,
    exp,
    iat,
  } = claims;

  const now = Math.floor(Date.now() / 1000);

  if (
    typeof iss !== "string" ||
    !GOOGLE_ISSUERS.includes(iss) ||
    aud !== clientId ||
    (azp !== undefined && azp !== clientId) ||
    typeof exp !== "number" ||
    !Number.isSafeInteger(exp) ||
    exp <= now ||
    typeof iat !== "number" ||
    !Number.isSafeInteger(iat) ||
    iat > now + 30 ||
    iat < now - 600 ||
    exp <= iat ||
    typeof sub !== "string" ||
    sub.length < 1 ||
    sub.length > 255 ||
    !/^[\x21-\x7e]+$/.test(sub) ||
    typeof email !== "string" ||
    email_verified !== true ||
    !verifyOAuthToken(
      nonce,
      expectedNonceHash
    )
  ) {
    throw new Error("GOOGLE_IDENTITY_REJECTED");
  }

  const normalizedEmail =
    email.trim().toLowerCase();

  if (
    Buffer.byteLength(normalizedEmail, "utf8") > 254 ||
    !/^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u
      .test(normalizedEmail)
  ) {
    throw new Error("GOOGLE_IDENTITY_REJECTED");
  }

  const candidateName =
    typeof name === "string"
      ? name.trim()
      : "";

  const fullName =
    candidateName &&
    Array.from(candidateName).length <= 200 &&
    Buffer.byteLength(candidateName, "utf8") <= 800 &&
    !/\p{Cc}/u.test(candidateName)
      ? candidateName
      : "Google User";

  return Object.freeze({
    provider: "google",
    subject: sub,
    email: normalizedEmail,
    fullName,
    emailAuthoritative:
      normalizedEmail.endsWith("@gmail.com") ||
      (
        typeof claims.hd === "string" &&
        claims.hd.length > 0 &&
        claims.hd.toLowerCase() ===
          normalizedEmail.split("@")[1]
      ),
  });
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonceHash: string
): Promise<VerifiedGoogleIdentity> {
  if (
    typeof idToken !== "string" ||
    idToken.length > 16384 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
      .test(idToken)
  ) {
    throw new Error("INVALID_GOOGLE_ID_TOKEN");
  }

  assertLiveExchangeDisabled();

  return verifySignedGoogleIdentity(
    idToken,
    expectedNonceHash,
    getGoogleClientId(),
    googleKeys
  );
}

async function verifySignedGoogleIdentity(
  idToken: string,
  expectedNonceHash: string,
  clientId: string,
  keyResolver: JWTVerifyGetKey
): Promise<VerifiedGoogleIdentity> {
  try {
    const { payload } = await jwtVerify(
      idToken,
      keyResolver,
      {
        algorithms: ["RS256"],
        issuer: GOOGLE_ISSUERS,
        audience: clientId,
        requiredClaims: [
          "iss",
          "aud",
          "sub",
          "exp",
          "iat",
          "nonce",
          "email",
          "email_verified",
        ],
        clockTolerance: 30,
        maxTokenAge: 600,
      }
    );

    return validateGoogleIdentityClaims(
      payload,
      expectedNonceHash,
      clientId
    );

  } catch {
    throw new Error("GOOGLE_IDENTITY_REJECTED");
  }
}


export async function verifySyntheticGoogleIdToken(
  idToken: string,
  expectedNonceHash: string,
  clientId: string,
  keyResolver: JWTVerifyGetKey
): Promise<VerifiedGoogleIdentity> {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("SYNTHETIC_VERIFICATION_DISABLED");
  }

  return verifySignedGoogleIdentity(
    idToken,
    expectedNonceHash,
    clientId,
    keyResolver
  );
}
