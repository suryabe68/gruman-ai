import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { registerHooks } from "node:module";
const env = parseEnv(readFileSync(".env.local", "utf8"));
const roles = [
    "app",
    "worker",
    "webhook",
];
for (const role of roles) {
    const key = `DATABASE_URL_${role.toUpperCase()}`;
    assert.ok(env[key], `Missing configuration: ${key}`);
    process.env[key] = env[key];
}
process.env.NODE_ENV = "test";
// Resolve internal extensionless TypeScript imports
// for this standalone Node.js integration test.
registerHooks({
    resolve(specifier, context, nextResolve) {
        try {
            return nextResolve(specifier, context);
        }
        catch (error) {
            if (specifier.startsWith(".") &&
                !/\.[a-z]+$/i.test(specifier)) {
                return nextResolve(`${specifier}.ts`, context);
            }
            throw error;
        }
    },
});
const { getDatabasePool } = await import("../../src/server/db/pool.ts");
const { withTransaction, DatabaseTransactionError, } = await import("../../src/server/db/transaction.ts");
let passed = 0;
function pass(name) {
    passed += 1;
    console.log(`${name}: PASS`);
}
async function expectTransactionFailure(operation) {
    await assert.rejects(operation, (error) => error instanceof DatabaseTransactionError &&
        error.code === "TRANSACTION_FAILED");
}
try {
    const expectedRoles = {
        app: "gruman_app_user",
        worker: "gruman_worker_user",
        webhook: "gruman_webhook_ingestor",
    };
    for (const role of roles) {
        await withTransaction(role, async (tx) => {
            const result = await tx.query(`
        SELECT
          current_user AS role,
          session_user AS login_role,
          current_database() AS database,
          r.rolsuper,
          r.rolbypassrls
        FROM pg_roles r
        WHERE r.rolname = current_user
      `);
            const row = result.rows[0];
            assert.equal(row.role, expectedRoles[role]);
            assert.equal(row.login_role, expectedRoles[role]);
            assert.equal(row.database, "gruman_ai");
            assert.equal(row.rolsuper, false);
            assert.equal(row.rolbypassrls, false);
        });
        pass(`${role} role authentication`);
    }
    await withTransaction("app", async (tx) => {
        const result = await tx.query("SHOW transaction_read_only");
        assert.equal(result.rows[0].transaction_read_only, "on");
    });
    pass("Default READ ONLY transaction");
    await withTransaction("app", async (tx) => {
        const input = "test'; SELECT 999; --";
        const result = await tx.query("SELECT $1::text AS value", [input]);
        assert.equal(result.rows[0].value, input);
    });
    pass("Parameterized query safety");
    for (const role of roles) {
        await expectTransactionFailure(() => withTransaction(role, async (tx) => {
            await tx.query("SELECT id FROM public.workspaces LIMIT 1");
        }));
    }
    pass("Unauthorized table access rejection");
    let originalPid;
    await expectTransactionFailure(() => withTransaction("app", async (tx) => {
        const result = await tx.query("SELECT pg_backend_pid() AS pid");
        originalPid = result.rows[0].pid;
        await tx.query("SELECT set_config($1, $2, true)", ["gruman.test_context", "rollback-test"]);
        throw new Error("Intentional rollback test");
    }));
    pass("Transaction rollback path");
    await withTransaction("app", async (tx) => {
        await tx.query("SELECT set_config($1, $2, false)", ["gruman.test_context", "cleanup-test"]);
    });
    await withTransaction("app", async (tx) => {
        const result = await tx.query(`
      SELECT
        pg_backend_pid() AS pid,
        NULLIF(
          current_setting(
            'gruman.test_context',
            true
          ),
          ''
        ) AS context
    `);
        assert.equal(result.rows[0].context, null);
        assert.equal(result.rows[0].pid, originalPid);
    });
    pass("Session context cleanup");
    let closedTx;
    await withTransaction("app", async (tx) => {
        closedTx = tx;
        await tx.query("SELECT 1");
    });
    assert.ok(closedTx);
    await assert.rejects(() => closedTx.query("SELECT 1"), /Transaction context is closed/);
    pass("Closed transaction rejection");
    await expectTransactionFailure(() => withTransaction("app", async (tx) => {
        try {
            await tx.query("SELECT 1 / 0");
        }
        catch {
            // Deliberately swallow query failure.
        }
        return "must not commit";
    }));
    pass("Failed query commit prevention");
    await withTransaction("app", async (tx) => {
        const result = await tx.query("SELECT pg_backend_pid() AS pid, 1 AS value");
        assert.equal(result.rows[0].value, 1);
        assert.equal(result.rows[0].pid, originalPid);
    });
    pass("Connection reuse");
    await expectTransactionFailure(() => withTransaction("app", async (tx) => {
        await tx.query("SELECT 1; SELECT 2;");
    }));
    pass("Extended protocol multi-statement rejection");
    assert.equal(passed, 12);
}
catch {
    console.error(`Database integration test failed after ${passed}/12 checks`);
    process.exitCode = 1;
}
finally {
    for (const role of roles) {
        await getDatabasePool(role).end();
    }
    console.log("Connection pools closed");
}
if (!process.exitCode) {
    console.log("Database integration checks: 12/12 PASS");
}
