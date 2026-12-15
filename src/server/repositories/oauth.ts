import "server-only";

import { withTransaction } from "../db/transaction";

export type OAuthTransactionInput = Readonly<{
  stateHash: string;
  nonceHash: string;
  browserHash: string;
  verifierCiphertext: string;
  redirectPath: string;
}>;

export type ConsumedOAuthTransaction = Readonly<{
  transactionId: string;
  nonceHash: string;
  verifierCiphertext: string;
  redirectPath: string;
}>;

export async function createStoredOAuthTransaction(
  input: OAuthTransactionInput
): Promise<string | null> {
  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<{
        transaction_id: string | null;
      }>(
        `SELECT
          gruman_security.create_oauth_transaction(
            $1::text,
            $2::text,
            $3::text,
            $4::text,
            $5::text
          ) AS transaction_id`,
        [
          input.stateHash,
          input.nonceHash,
          input.browserHash,
          input.verifierCiphertext,
          input.redirectPath,
        ]
      );

      if (result.rows.length !== 1) {
        throw new Error("OAUTH_STORAGE_FAILED");
      }

      return result.rows[0].transaction_id;
    },
    { readOnly: false }
  );
}

export async function consumeStoredOAuthTransaction(
  stateHash: string,
  browserHash: string
): Promise<ConsumedOAuthTransaction | null> {
  return withTransaction(
    "auth",
    async (tx) => {
      const result = await tx.query<{
        transaction_id: string;
        nonce_hash: string;
        verifier_ciphertext: string;
        redirect_path: string;
      }>(
        `SELECT
          transaction_id,
          nonce_hash,
          verifier_ciphertext,
          redirect_path
        FROM gruman_security.consume_oauth_transaction(
          $1::text,
          $2::text
        )`,
        [stateHash, browserHash]
      );

      if (result.rows.length > 1) {
        throw new Error("OAUTH_STORAGE_FAILED");
      }

      const row = result.rows[0];

      if (!row) {
        return null;
      }

      return Object.freeze({
        transactionId: row.transaction_id,
        nonceHash: row.nonce_hash,
        verifierCiphertext: row.verifier_ciphertext,
        redirectPath: row.redirect_path,
      });
    },
    { readOnly: false }
  );
}
