import "server-only";

import type { QueryResultRow } from "pg";

import { withTransaction } from "../db/transaction";
import { hashPassword } from "../security/password";

interface RegistrationResult extends QueryResultRow {
  user_id: string;
  workspace_id: string;
}

interface RegistrationInput {
  email: string;
  fullName: string;
  password: string;
}

const CREATE_PENDING_USER = `
  SELECT user_id, workspace_id
  FROM gruman_security.create_pending_user(
    $1::text,
    $2::text,
    $3::text
  )
`;

export async function createPendingUser(
  input: RegistrationInput,
): Promise<RegistrationResult> {
  if (
    !input ||
    typeof input.email !== "string" ||
    typeof input.fullName !== "string"
  ) {
    throw new Error("INVALID_REGISTRATION_INPUT");
  }

  if (
    Buffer.byteLength(input.email, "utf8") > 254 ||
    Buffer.byteLength(input.fullName, "utf8") > 800
  ) {
    throw new Error("INVALID_REGISTRATION_INPUT");
  }

  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();

  if (
    Buffer.byteLength(email, "utf8") > 254 ||
    !/^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u.test(email) ||
    Array.from(fullName).length < 1 ||
    Array.from(fullName).length > 200 ||
    /\p{Cc}/u.test(fullName)
  ) {
    throw new Error("INVALID_REGISTRATION_INPUT");
  }

  const passwordHash = await hashPassword(input.password);

  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<RegistrationResult>(
        CREATE_PENDING_USER,
        [email, fullName, passwordHash],
      );

      if (result.rows.length !== 1) {
        throw new Error("REGISTRATION_FAILED");
      }

      return result.rows[0];
    },
    { readOnly: false },
  );
}
