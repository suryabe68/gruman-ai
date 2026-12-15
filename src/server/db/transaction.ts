import "server-only";

import type {
  PoolClient,
  QueryResult,
  QueryResultRow,
} from "pg";

import type {
  DatabaseRole,
} from "../config/database-env";

import { getDatabasePool } from "./pool";

export type TransactionOptions = Readonly<{
  readOnly?: boolean;
  isolationLevel?:
    | "read committed"
    | "repeatable read"
    | "serializable";
}>;

export interface TransactionContext {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    values?: readonly unknown[]
  ): Promise<QueryResult<T>>;
}

export class DatabaseTransactionError extends Error {
  constructor(
    public readonly code:
      | "CONNECTION_FAILED"
      | "TRANSACTION_FAILED"
      | "COMMIT_OUTCOME_UNKNOWN"
  ) {
    super("Database operation failed");
    this.name = "DatabaseTransactionError";
  }
}

const isolationLevels = {
  "read committed": "READ COMMITTED",
  "repeatable read": "REPEATABLE READ",
  serializable: "SERIALIZABLE",
} as const;

export async function withTransaction<T>(
  role: DatabaseRole,
  operation: (
    tx: TransactionContext
  ) => Promise<T>,
  options: TransactionOptions = {}
): Promise<T> {

  const isolation =
    options.isolationLevel ?? "read committed";

  if (!Object.hasOwn(isolationLevels, isolation)) {
    throw new Error("Invalid transaction isolation");
  }

  const isolationSql = isolationLevels[isolation];

  const accessMode =
    options.readOnly === false
      ? "READ WRITE"
      : "READ ONLY";

  let client: PoolClient;

  try {
    client = await getDatabasePool(role).connect();
  } catch {
    throw new DatabaseTransactionError(
      "CONNECTION_FAILED"
    );
  }

  let active = false;
  let transactionStarted = false;
  let commitAttempted = false;
  let destroyConnection = false;
  let queryInProgress = false;
  let queryFailed = false;

  const tx: TransactionContext = Object.freeze({

    async query<T extends QueryResultRow>(
      sql: string,
      values: readonly unknown[] = []
    ): Promise<QueryResult<T>> {

      if (!active) {
        throw new Error(
          "Transaction context is closed"
        );
      }

      if (queryInProgress || queryFailed) {
        queryFailed = true;

        throw new Error(
          "Invalid transaction query state"
        );
      }

      queryInProgress = true;

      try {
        const queryConfig = {
          text: sql,
          values: [...values],
          queryMode: "extended" as const,
        };

        return await client.query<T>(queryConfig);
      } catch {
        queryFailed = true;

        throw new Error(
          "Database query failed"
        );
      } finally {
        queryInProgress = false;
      }
    },
  });

  try {

    await client.query(
      `BEGIN ISOLATION LEVEL ${isolationSql} ${accessMode}`
    );

    transactionStarted = true;
    active = true;

    const result = await operation(tx);

    active = false;

    if (queryInProgress || queryFailed) {
      throw new Error(
        "Transaction contains incomplete or failed queries"
      );
    }

    commitAttempted = true;

    const commitResult = await client.query("COMMIT");

    if (commitResult.command !== "COMMIT") {
      throw new Error("Transaction did not commit");
    }

    transactionStarted = false;

    return result;

  } catch {

    active = false;

    if (queryInProgress) {
      destroyConnection = true;
    } else if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
        transactionStarted = false;
      } catch {
        destroyConnection = true;
      }
    } else {
      destroyConnection = true;
    }

    if (commitAttempted) {
      destroyConnection = true;

      throw new DatabaseTransactionError(
        "COMMIT_OUTCOME_UNKNOWN"
      );
    }

    throw new DatabaseTransactionError(
      "TRANSACTION_FAILED"
    );

  } finally {

    active = false;

    if (!destroyConnection) {
      try {
        await client.query("DISCARD ALL");
      } catch {
        destroyConnection = true;
      }
    }

    client.release(destroyConnection);
  }
}
