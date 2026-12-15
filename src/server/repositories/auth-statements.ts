import "server-only";

import type { QueryResultRow } from "pg";

import { withTransaction } from "../db/transaction";

const statements = Object.freeze({
  findLoginIdentity: `
    SELECT
      user_id,
      password_hash,
      account_status,
      email_verified
    FROM gruman_security.find_login_identity($1::text)
  `,
});

type StatementName = keyof typeof statements;

export interface LoginIdentity extends QueryResultRow {
  user_id: string;
  password_hash: string | null;
  account_status: string;
  email_verified: boolean;
}

async function executeAuthStatement<
  T extends QueryResultRow,
>(
  statement: StatementName,
  values: readonly unknown[],
): Promise<T[]> {
  if (!Object.hasOwn(statements, statement)) {
    throw new Error("Unsupported authentication operation");
  }

  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<T>(
        statements[statement],
        values,
      );

      return result.rows;
    },
    { readOnly: true },
  );
}

export async function findLoginIdentity(
  email: string,
): Promise<LoginIdentity | null> {
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    email !== email.trim().toLowerCase() ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error("Invalid authentication input");
  }

  const rows =
    await executeAuthStatement<LoginIdentity>(
      "findLoginIdentity",
      [email],
    );

  if (rows.length > 1) {
    throw new Error("Invalid authentication result");
  }

  return rows[0] ?? null;
}
