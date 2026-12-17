import "server-only";

import {
  withTransaction,
  DatabaseTransactionError,
} from "../db/transaction";

import {
  assertCreditRuntimeEnabled,
} from "../security/credit-policy";

import {
  validateReserveInput,
  validateResolveInput,
  validateReservationResult,
  validateResolutionResult,
} from "../services/credits/validation";

import {
  CreditEngineError,
  type CreditReservationResult,
  type CreditResolutionResult,
} from "../services/credits/types";
async function executeCreditTransaction<T>(
  operation: () => Promise<T>
): Promise<T> {
  try {
    return await operation();
  } catch (error: unknown) {
    if (
      error instanceof DatabaseTransactionError &&
      error.code === "COMMIT_OUTCOME_UNKNOWN"
    ) {
      throw new CreditEngineError(
        "CREDIT_TRANSACTION_OUTCOME_UNKNOWN"
      );
    }

    throw error;
  }
}

type CreditResultRow = {
  result: unknown;
};

const RESERVE_SQL = `
  SELECT
    gruman_security.reserve_generation_credits(
      $1::text,
      $2::uuid,
      $3::uuid,
      $4::bigint,
      $5::text
    ) AS result
`;

const RESOLVE_SQL = `
  SELECT
    gruman_security.resolve_generation_credits(
      $1::uuid,
      $2::uuid,
      $3::bigint,
      $4::text
    ) AS result
`;

export async function reserveCredits(
  input: unknown
): Promise<CreditReservationResult> {

  assertCreditRuntimeEnabled();

  const data = validateReserveInput(input);

  return executeCreditTransaction(() => withTransaction(
    "app",
    async (tx) => {
      const result =
        await tx.query<CreditResultRow>(
          RESERVE_SQL,
          [
            data.sessionToken,
            data.workspaceId,
            data.referenceId,
            data.credits,
            data.idempotencyKey,
          ]
        );

      if (result.rows.length !== 1) {
        throw new CreditEngineError(
          "INVALID_CREDIT_RESPONSE"
        );
      }

      return validateReservationResult(
        result.rows[0].result,
        data
      );
    },
        {
      readOnly: false,
      isolationLevel: "read committed",
    }
  ));
}

export async function resolveCredits(
  input: unknown
): Promise<CreditResolutionResult> {

  assertCreditRuntimeEnabled();

  const data = validateResolveInput(input);

  return executeCreditTransaction(
    () => withTransaction(
      "worker",
      async (tx) => {

        const result =
          await tx.query<CreditResultRow>(
            RESOLVE_SQL,
            [
              data.workspaceId,
              data.reservationId,
              data.captureCredits,
              data.idempotencyKey,
            ]
          );

        if (result.rows.length !== 1) {
          throw new CreditEngineError(
            "INVALID_CREDIT_RESPONSE"
          );
        }

        return validateResolutionResult(
          result.rows[0].result,
          data
        );
      },
      {
        readOnly: false,
        isolationLevel: "read committed",
      }
    )
  );
}