import "server-only";

import type { QueryResultRow } from "pg";
import { withTransaction } from "../db/transaction";

interface TicketResult extends QueryResultRow {
  ticket_id: string | null;
}

interface BooleanResult extends QueryResultRow {
  allowed: boolean;
}

interface RegistrationResult extends QueryResultRow {
  registration_status: "created" | "rejected";
  user_id: string | null;
  workspace_id: string | null;
}

const STATEMENTS = Object.freeze({
  cancelOtp: `
    SELECT gruman_security.cancel_registration_otp(
      $1::uuid,
      $2::text
    ) AS allowed
  `,
  reserveOperation: `
    SELECT gruman_security.reserve_otp_operation(
      $1::text,
      $2::text,
      $3::text,
      $4::text
    ) AS ticket_id
  `,
  issueOtp: `
    SELECT gruman_security.issue_guarded_registration_otp(
      $1::uuid,
      $2::uuid,
      $3::text,
      $4::text
    ) AS allowed
  `,
  registerVerified: `
    SELECT registration_status, user_id, workspace_id
    FROM gruman_security.register_guarded_user(
      $1::uuid,
      $2::uuid,
      $3::text,
      $4::text,
      $5::text,
      $6::text
    )
  `,
});

async function execute<T extends QueryResultRow>(
  statement: keyof typeof STATEMENTS,
  values: readonly unknown[],
): Promise<T> {
  if (!Object.hasOwn(STATEMENTS, statement)) {
    throw new Error("AUTH_STATEMENT_INVALID");
  }

  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<T>(
        STATEMENTS[statement],
        values,
      );

      if (result.rows.length !== 1) {
        throw new Error("AUTH_RESULT_INVALID");
      }

      return result.rows[0];
    },
    { readOnly: false },
  );
}

export async function reserveOtpOperation(
  action: "send" | "verify",
  email: string,
  emailHash: string,
  ipHash: string,
): Promise<string | null> {
  const result = await execute<TicketResult>(
    "reserveOperation",
    [action, email, emailHash, ipHash],
  );

  return result.ticket_id;
}

export async function issueRegistrationOtp(
  ticketId: string,
  challengeId: string,
  email: string,
  codeHash: string,
): Promise<boolean> {
  const result = await execute<BooleanResult>(
    "issueOtp",
    [ticketId, challengeId, email, codeHash],
  );

  return result.allowed === true;
}

export async function registerVerifiedUser(
  ticketId: string,
  challengeId: string,
  email: string,
  fullName: string,
  passwordHash: string,
  candidateHash: string,
): Promise<RegistrationResult> {
  return execute<RegistrationResult>(
    "registerVerified",
    [
      ticketId,
      challengeId,
      email,
      fullName,
      passwordHash,
      candidateHash,
    ],
  );
}


export async function cancelRegistrationOtp(
  challengeId: string,
  email: string,
): Promise<boolean> {
  const result = await execute<BooleanResult>(
    "cancelOtp",
    [challengeId, email],
  );

  return result.allowed === true;
}
