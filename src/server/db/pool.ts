import "server-only";
import { Pool } from "pg";

import {
  getDatabaseConfig,
  type DatabaseRole,
} from "../config/database-env";

type PoolRegistry = Partial<
  Record<DatabaseRole, Pool>
>;

const globalDatabase = globalThis as typeof globalThis & {
  __grumanDatabasePools?: PoolRegistry;
};

const pools: PoolRegistry =
  globalDatabase.__grumanDatabasePools ?? {};

if (process.env.NODE_ENV !== "production") {
  globalDatabase.__grumanDatabasePools = pools;
}

export function getDatabasePool(
  role: DatabaseRole
): Pool {
  const config = getDatabaseConfig(role);

  const existing = pools[role];

  if (existing) {
    return existing;
  }

  const pool = new Pool({
    ...config,

    application_name: `gruman-${role}`,

    min: 0,

    connectionTimeoutMillis: 5000,

    idleTimeoutMillis: 30000,

    statement_timeout: 15000,

    lock_timeout: 5000,

    idle_in_transaction_session_timeout: 15000,

    maxLifetimeSeconds: 300,

    keepAlive: true,

    keepAliveInitialDelayMillis: 10000,

    ssl: false,
  });

  pool.on("error", () => {
    console.error(
      `[database:${role}] Idle connection error`
    );
  });

  pools[role] = pool;

  return pool;
}
