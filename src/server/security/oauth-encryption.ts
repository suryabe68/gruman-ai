import "server-only";

import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";

import {
  isValidOAuthToken,
} from "./oauth";

function getEncryptionKey(): Buffer {
  const key =
    process.env.AUTH_OAUTH_ENCRYPTION_KEY;

  if (
    typeof key !== "string" ||
    !/^[0-9a-f]{64}$/.test(key)
  ) {
    throw new Error(
      "OAUTH_ENCRYPTION_UNAVAILABLE"
    );
  }

  return Buffer.from(key, "hex");
}

function associatedData(
  stateHash: string
): Buffer {
  if (!/^[0-9a-f]{64}$/.test(stateHash)) {
    throw new Error("INVALID_OAUTH_CONTEXT");
  }

  return Buffer.from(
    `gruman:oauth:google:v1:${stateHash}`,
    "utf8"
  );
}

export function encryptOAuthVerifier(
  verifier: string,
  stateHash: string
): string {
  if (!isValidOAuthToken(verifier)) {
    throw new Error("INVALID_OAUTH_VERIFIER");
  }

  const key = getEncryptionKey();
  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm",
    key,
    iv,
    { authTagLength: 16 }
  );

  cipher.setAAD(
    associatedData(stateHash)
  );

  const ciphertext = Buffer.concat([
    cipher.update(verifier, "ascii"),
    cipher.final(),
  ]);

  return [
    "v1",
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    ciphertext.toString("hex"),
  ].join(".");
}

export function decryptOAuthVerifier(
  encrypted: string,
  stateHash: string
): string {
  try {
    if (
      typeof encrypted !== "string" ||
      !/^v1\.[0-9a-f]{24}\.[0-9a-f]{32}\.[0-9a-f]{86}$/
        .test(encrypted)
    ) {
      throw new Error("INVALID_CIPHERTEXT");
    }

    const [, iv, tag, ciphertext] =
      encrypted.split(".");

    const decipher = createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(iv, "hex"),
      { authTagLength: 16 }
    );

    decipher.setAAD(
      associatedData(stateHash)
    );

    decipher.setAuthTag(
      Buffer.from(tag, "hex")
    );

    const verifier = Buffer.concat([
      decipher.update(
        Buffer.from(ciphertext, "hex")
      ),
      decipher.final(),
    ]).toString("ascii");

    if (!isValidOAuthToken(verifier)) {
      throw new Error("INVALID_VERIFIER");
    }

    return verifier;

  } catch {
    throw new Error(
      "OAUTH_VERIFIER_DECRYPTION_FAILED"
    );
  }
}
