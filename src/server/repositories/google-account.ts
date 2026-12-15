import "server-only";

import {
  withTransaction,
} from "../db/transaction";

import type {
  VerifiedGoogleIdentity,
} from "../providers/oauth/google-token";

type GoogleAccountRow = {
  user_id: string;
  session_id: string;
};

export async function completeGoogleAccount(
  identity: VerifiedGoogleIdentity,
  sessionTokenHash: string,
  binding: Readonly<{
    transactionId: string;
    stateHash: string;
    browserHash: string;
  }>
) {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("GOOGLE_ACCOUNT_NOT_ENABLED");
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(binding.transactionId) ||
    !/^[0-9a-f]{64}$/.test(binding.stateHash) ||
    !/^[0-9a-f]{64}$/.test(binding.browserHash) ||
    identity.provider !== "google" ||
    identity.emailAuthoritative !== true ||
    !/^[0-9a-f]{64}$/.test(sessionTokenHash)
  ) {
    return null;
  }

  return withTransaction(
    "auth",
    async (tx) => {
      const result =
        await tx.query<GoogleAccountRow>(
          `SELECT user_id, session_id
           FROM gruman_security.complete_guarded_google_identity(
             $1::uuid,
             $2::text,
             $3::text,
             $4::text,
             $5::text,
             $6::text,
             $7::text
           )`,
          [
            binding.transactionId,
            binding.stateHash,
            binding.browserHash,
            identity.subject,
            identity.email,
            identity.fullName,
            sessionTokenHash,
          ]
        );

      if (result.rows.length > 1) {
        throw new Error("GOOGLE_ACCOUNT_RESULT_INVALID");
      }

      const row = result.rows[0];

      if (!row) {
        return null;
      }

      return Object.freeze({
        userId: row.user_id,
        sessionId: row.session_id,
      });
    },
    { readOnly: false }
  );
}
