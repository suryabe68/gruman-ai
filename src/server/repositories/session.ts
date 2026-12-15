import "server-only";

import type { QueryResultRow } from "pg";

import {
  withTransaction,
} from "../db/transaction";

import {
  isValidSessionToken,
} from "../security/session-token";

interface SessionRow extends QueryResultRow {
  session_id: string;
  user_id: string;
  expires_at: Date;
  absolute_expires_at: Date;
}

interface BooleanRow extends QueryResultRow {
  allowed: boolean;
}

export type AuthenticatedSession = Readonly<{
  sessionId: string;
  userId: string;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}>;

const STATEMENTS = Object.freeze({
  resolve: `
    SELECT
      session_id,
      user_id,
      expires_at,
      absolute_expires_at
    FROM gruman_security.resolve_session_token(
      $1::text
    )
  `,

  renew: `
    SELECT gruman_security.renew_session_token(
      $1::text
    ) AS allowed
  `,

  revoke: `
    SELECT gruman_security.revoke_session_token(
      $1::text
    ) AS allowed
  `,
});

export async function resolveSession(
  token: string,
): Promise<AuthenticatedSession | null> {
  if (!isValidSessionToken(token)) {
    return null;
  }

  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<SessionRow>(
        STATEMENTS.resolve,
        [token]
      );

      if (result.rows.length > 1) {
        throw new Error("SESSION_RESOLUTION_INVALID");
      }

      const row = result.rows[0];

      if (!row) {
        return null;
      }

      return Object.freeze({
        sessionId: row.session_id,
        userId: row.user_id,
        expiresAt: row.expires_at,
        absoluteExpiresAt: row.absolute_expires_at,
      });
    },
    { readOnly: true }
  );
}

async function executeSessionMutation(
  operation: "renew" | "revoke",
  token: string,
): Promise<boolean> {
  if (!isValidSessionToken(token)) {
    return false;
  }

  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<BooleanRow>(
        STATEMENTS[operation],
        [token]
      );

      if (result.rows.length !== 1) {
        throw new Error("SESSION_OPERATION_FAILED");
      }

      return result.rows[0].allowed === true;
    },
    { readOnly: false }
  );
}

export async function renewSession(
  token: string,
): Promise<boolean> {
  return executeSessionMutation("renew", token);
}

export async function revokeSession(
  token: string,
): Promise<boolean> {
  return executeSessionMutation("revoke", token);
}
