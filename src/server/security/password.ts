import "server-only";

import * as argon2 from "argon2";
import { randomBytes } from "node:crypto";

const MIN_PASSWORD_LENGTH = 15;
const MAX_PASSWORD_BYTES = 1024;
const MAX_CONCURRENT_OPERATIONS = 2;

const HASH_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  hashLength: 32,
});

let activeOperations = 0;

export class PasswordSecurityError extends Error {
  constructor(
    public readonly code:
      | "INVALID_PASSWORD"
      | "PASSWORD_SERVICE_BUSY"
      | "PASSWORD_OPERATION_FAILED",
  ) {
    super(code);
    this.name = "PasswordSecurityError";
  }
}

function isValidPasswordInput(
  password: unknown,
): password is string {
  return (
    typeof password === "string" &&
    password.length > 0 &&
    Buffer.byteLength(password, "utf8") <=
      MAX_PASSWORD_BYTES
  );
}

export function validateNewPassword(
  password: unknown,
): password is string {
  return (
    isValidPasswordInput(password) &&
    Array.from(password).length >=
      MIN_PASSWORD_LENGTH
  );
}

async function runBounded<T>(
  operation: () => Promise<T>,
): Promise<T> {
  if (activeOperations >= MAX_CONCURRENT_OPERATIONS) {
    throw new PasswordSecurityError(
      "PASSWORD_SERVICE_BUSY",
    );
  }

  activeOperations += 1;

  try {
    return await operation();
  } catch {
    throw new PasswordSecurityError(
      "PASSWORD_OPERATION_FAILED",
    );
  } finally {
    activeOperations -= 1;
  }
}

function isSupportedHash(hash: unknown): hash is string {
  if (typeof hash !== "string" || hash.length > 512) {
    return false;
  }

  return /^\$argon2id\$v=19\$m=65536,t=3,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/.test(
    hash,
  );
}

export async function hashPassword(
  password: unknown,
): Promise<string> {
  if (!validateNewPassword(password)) {
    throw new PasswordSecurityError(
      "INVALID_PASSWORD",
    );
  }

  return runBounded(() =>
    argon2.hash(password, {
      ...HASH_OPTIONS,
      salt: randomBytes(16),
    }),
  );
}

export async function verifyPassword(
  password: unknown,
  storedHash: unknown,
): Promise<boolean> {
  if (
    !isValidPasswordInput(password) ||
    !isSupportedHash(storedHash)
  ) {
    return false;
  }

  return runBounded(() =>
    argon2.verify(storedHash, password),
  );
}
