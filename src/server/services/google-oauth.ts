import "server-only";

import {
  createOAuthTransaction,
  hashOAuthToken,
  isValidOAuthToken,
} from "../security/oauth";

import {
  createOAuthBrowserBinding,
  readOAuthBrowserBinding,
} from "../security/oauth-cookie";

import {
  encryptOAuthVerifier,
  decryptOAuthVerifier,
} from "../security/oauth-encryption";

import {
  createStoredOAuthTransaction,
  consumeStoredOAuthTransaction,
} from "../repositories/oauth";

import {
  createGoogleAuthorizationUrl,
} from "../providers/oauth/google";

import {
  exchangeGoogleAuthorizationCode,
  verifyGoogleIdToken,
} from "../providers/oauth/google-token";

const ALLOWED_REDIRECTS = new Set([
  "/workspace",
  "/studio",
  "/assets",
]);

function assertTestEnvironment(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("GOOGLE_OAUTH_NOT_ENABLED");
  }
}

export async function prepareGoogleOAuth(
  redirectPath: string
) {
  assertTestEnvironment();

  if (!ALLOWED_REDIRECTS.has(redirectPath)) {
    throw new Error("INVALID_OAUTH_REDIRECT");
  }

  const transaction = createOAuthTransaction();
  const browser = createOAuthBrowserBinding();

  const authorizationUrl =
    createGoogleAuthorizationUrl(transaction);

  const verifierCiphertext =
    encryptOAuthVerifier(
      transaction.verifier,
      transaction.stateHash
    );

  const transactionId =
    await createStoredOAuthTransaction({
      stateHash: transaction.stateHash,
      nonceHash: transaction.nonceHash,
      browserHash: browser.tokenHash,
      verifierCiphertext,
      redirectPath,
    });

  if (!transactionId) {
    throw new Error("OAUTH_TRANSACTION_FAILED");
  }

  return Object.freeze({
    authorizationUrl,
    cookie: browser.cookie,
  });
}

export async function verifyGoogleOAuthCallback(
  request: Request
) {
  assertTestEnvironment();

  if (
    request.method !== "GET" ||
    request.url.length > 16384
  ) {
    throw new Error("GOOGLE_CALLBACK_REJECTED");
  }

  const url = new URL(request.url);

  if (
    url.pathname !== "/api/v1/auth/google/callback" ||
    url.searchParams.has("error") ||
    url.searchParams.getAll("state").length !== 1 ||
    url.searchParams.getAll("code").length !== 1
  ) {
    throw new Error("GOOGLE_CALLBACK_REJECTED");
  }

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");

  const browserToken =
    readOAuthBrowserBinding(request);

  if (
    !state ||
    !isValidOAuthToken(state) ||
    !browserToken ||
    !code ||
    code.length > 4096 ||
    /[\s\p{Cc}]/u.test(code)
  ) {
    throw new Error("GOOGLE_CALLBACK_REJECTED");
  }

  const stateHash = hashOAuthToken(state);
  const browserHash = hashOAuthToken(browserToken);

  const transaction =
    await consumeStoredOAuthTransaction(
      stateHash,
      browserHash
    );

  if (
    !transaction ||
    !ALLOWED_REDIRECTS.has(
      transaction.redirectPath
    )
  ) {
    throw new Error("GOOGLE_CALLBACK_REJECTED");
  }

  const verifier = decryptOAuthVerifier(
    transaction.verifierCiphertext,
    stateHash
  );

  const idToken =
    await exchangeGoogleAuthorizationCode(
      code,
      verifier
    );

  const identity = await verifyGoogleIdToken(
    idToken,
    transaction.nonceHash
  );

  return Object.freeze({
    identity,
    binding: Object.freeze({
      transactionId: transaction.transactionId,
      stateHash,
      browserHash,
    }),
    redirectPath: transaction.redirectPath,
  });
}
