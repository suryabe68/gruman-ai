import "server-only";

import type { QueryResultRow } from "pg";
import { withTransaction } from "../db/transaction";

interface TicketRow extends QueryResultRow {
  ticket_id: string | null;
}

interface IdentityRow extends QueryResultRow {
  user_id: string;
  password_hash: string | null;
  account_status: string;
  email_verified: boolean;
}

interface SessionRow extends QueryResultRow {
  session_id: string | null;
}

const STATEMENTS = Object.freeze({
  reserve: `
    SELECT gruman_security.reserve_guarded_login(
      $1::text,
      $2::text,
      $3::text
    ) AS ticket_id
  `,

  identity: `
    SELECT
      user_id,
      password_hash,
      account_status,
      email_verified
    FROM gruman_security.find_guarded_login_identity(
      $1::uuid,
      $2::text
    )
  `,

  complete: `
    SELECT gruman_security.complete_guarded_login(
      $1::uuid,
      $2::text,
      $3::uuid,
      $4::text,
      $5::text
    ) AS session_id
  `,
});

export async function reserveLogin(
  email: string,
  emailHash: string,
  ipHash: string,
): Promise<string | null> {
  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<TicketRow>(
        STATEMENTS.reserve,
        [email, emailHash, ipHash]
      );

      if (result.rows.length !== 1) {
        throw new Error("LOGIN_RESERVATION_FAILED");
      }

      return result.rows[0].ticket_id;
    },
    { readOnly: false }
  );
}

export async function findLoginIdentity(
  ticketId: string,
  email: string,
) {
  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<IdentityRow>(
        STATEMENTS.identity,
        [ticketId, email]
      );

      if (result.rows.length > 1) {
        throw new Error("LOGIN_IDENTITY_INVALID");
      }

      const row = result.rows[0];

      if (!row) {
        return null;
      }

      return Object.freeze({
        userId: row.user_id,
        passwordHash: row.password_hash,
        accountStatus: row.account_status,
        emailVerified: row.email_verified,
      });
    },
    { readOnly: true }
  );
}

export async function completeLogin(
  ticketId: string,
  email: string,
  userId: string,
  verifiedPasswordHash: string,
  sessionTokenHash: string,
): Promise<string | null> {
  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<SessionRow>(
        STATEMENTS.complete,
        [
          ticketId,
          email,
          userId,
          verifiedPasswordHash,
          sessionTokenHash,
        ]
      );

      if (result.rows.length !== 1) {
        throw new Error("LOGIN_COMPLETION_FAILED");
      }

      return result.rows[0].session_id;
    },
    { readOnly: false }
  );
}
