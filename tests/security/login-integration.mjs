import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

Object.assign(
  process.env,
  parseEnv(readFileSync(".env.local", "utf8"))
);

process.env.NODE_ENV = "test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return {
        url: "data:text/javascript,export{}",
        shortCircuit: true
      };
    }

    if (
      context.parentURL?.startsWith(
  new URL("./src/", `file://${process.cwd()}/`).href
) &&
      specifier.startsWith(".") &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      return nextResolve(
        `${specifier}.ts`,
        context
      );
    }

    return nextResolve(specifier, context);
  }
});

const { hashPassword } = await import(
  "../../src/server/security/password.ts"
);

const {
  hashSessionToken,
  isValidSessionToken
} = await import(
  "../../src/server/security/session-token.ts"
);

const {
  createSessionCookie,
  readSessionCookie
} = await import(
  "../../src/server/security/session-cookie.ts"
);

const {
  createLoginRateLimitIdentities
} = await import(
  "../../src/server/security/login-rate-limit.ts"
);

const { loginWithPassword } = await import(
  "../../src/server/services/login.ts"
);

const {
  resolveSession,
  renewSession,
  revokeSession
} = await import(
  "../../src/server/repositories/session.ts"
);

const {
  getRequestSession,
  refreshRequestSession,
  logoutRequestSession
} = await import(
  "../../src/server/services/session.ts"
);

const runId = randomUUID();

const email =
  `login-integration-${runId}@example.com`;

const unknownEmail =
  `unknown-integration-${runId}@example.com`;

const password =
  `Synthetic-Password-${randomUUID()}!`;

const ip = "192.0.2.45";

const identities =
  createLoginRateLimitIdentities(email, ip);

const unknownIdentities =
  createLoginRateLimitIdentities(
    unknownEmail,
    ip
  );

function literal(value) {
  if (
    typeof value !== "string" ||
    value.includes("\0")
  ) {
    throw new Error("INVALID_TEST_SQL_VALUE");
  }

  return "'" + value.replaceAll("'", "''") + "'";
}

function adminSql(sql) {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "gruman-postgres",
      "sh",
      "-c",
      'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -w -h 127.0.0.1 -U gruman_local_admin -d gruman_ai -v ON_ERROR_STOP=1 -Atq'
    ],
    {
      input: sql,
      encoding: "utf8",
      timeout: 30000,
      stdio: ["pipe", "pipe", "pipe"]
    }
  ).trim();
}

let passed = 0;
let userId;
let workspaceId;
let sessionToken;
let sessionId;
let session;
let failed = false;

async function test(name, operation) {
  await operation();
  passed++;
  console.log(`${name}: PASS`);
}

function request(cookie) {
  return new Request(
    "http://localhost:3000/api/v1/auth/session",
    {
      headers: {
        cookie
      }
    }
  );
}

try {
  const passwordHash =
    await hashPassword(password);

  const fixture = adminSql(`
    BEGIN;

    SELECT user_id, workspace_id
    FROM gruman_security.create_pending_user(
      ${literal(email)},
      'Synthetic Login Integration',
      ${literal(passwordHash)}
    );

    UPDATE public.users
    SET email_verified_at = clock_timestamp()
    WHERE email = ${literal(email)};

    COMMIT;
  `);

  [userId, workspaceId] = fixture.split("|");

  assert.match(
    userId,
    /^[0-9a-f-]{36}$/
  );

  assert.match(
    workspaceId,
    /^[0-9a-f-]{36}$/
  );

  await test(
    "01 Unknown account rejection",
    async () => {
      const result = await loginWithPassword(
        {
          email: unknownEmail,
          password
        },
        ip
      );

      assert.equal(result.status, "rejected");
    }
  );

  await test(
    "02 Incorrect password rejection",
    async () => {
      const result = await loginWithPassword(
        {
          email,
          password: "Incorrect-Test-Password!"
        },
        ip
      );

      assert.equal(result.status, "rejected");
    }
  );

  await test(
    "03 Rejected login creates no session",
    () => {
      const count = adminSql(`
        SELECT count(*)
        FROM public.user_sessions
        WHERE user_id = ${literal(userId)}::uuid;
      `);

      assert.equal(count, "0");
    }
  );

  await test(
    "04 Failed login rate reservation committed",
    () => {
      const count = adminSql(`
        SELECT COALESCE(sum(request_count), 0)
        FROM gruman_security.login_rate_limits
        WHERE scope = 'email'
          AND subject_hash =
            ${literal(identities.emailHash)};
      `);

      assert.ok(Number(count) >= 1);
    }
  );

  await test(
    "05 Actual password login",
    async () => {
      const result = await loginWithPassword(
        { email, password },
        ip
      );

      assert.equal(
        result.status,
        "authenticated"
      );

      assert.equal(result.userId, userId);

      sessionToken = result.sessionToken;
      sessionId = result.sessionId;

      assert.equal(
        isValidSessionToken(sessionToken),
        true
      );
    }
  );

  await test(
    "06 Database stores only session hash",
    () => {
      const valid = adminSql(`
        SELECT EXISTS (
          SELECT 1
          FROM public.user_sessions
          WHERE id = ${literal(sessionId)}::uuid
            AND user_id =
              ${literal(userId)}::uuid
            AND session_token_hash =
              ${literal(hashSessionToken(sessionToken))}
            AND session_token_hash <>
              ${literal(sessionToken)}
        );
      `);

      assert.equal(valid, "t");
    }
  );

  await test(
    "07 Actual session resolution",
    async () => {
      session = await resolveSession(
        sessionToken
      );

      assert.ok(session);
      assert.equal(session.userId, userId);
      assert.equal(
        session.sessionId,
        sessionId
      );
    }
  );

  await test(
    "08 Stored hash cannot authenticate",
    async () => {
      const result = await resolveSession(
        hashSessionToken(sessionToken)
      );

      assert.equal(result, null);
    }
  );

  await test(
    "09 Stored hash cannot renew session",
    async () => {
      assert.equal(
        await renewSession(
          hashSessionToken(sessionToken)
        ),
        false
      );
    }
  );

  await test(
    "10 Stored hash cannot revoke session",
    async () => {
      assert.equal(
        await revokeSession(
          hashSessionToken(sessionToken)
        ),
        false
      );
    }
  );

  const cookie = createSessionCookie(
    sessionToken,
    session.expiresAt
  );

  const cookiePair = cookie.split(";")[0];

  await test(
    "11 Session cookie round trip",
    () => {
      assert.equal(
        readSessionCookie(
          request(cookiePair)
        ),
        sessionToken
      );
    }
  );

  await test(
    "12 Request authentication",
    async () => {
      const result = await getRequestSession(
        request(cookiePair)
      );

      assert.ok(result);
      assert.equal(result.userId, userId);
    }
  );

  await test(
    "13 Session renewal",
    async () => {
      const result =
        await refreshRequestSession(
          request(cookiePair)
        );

      assert.ok(result);

      assert.ok(
        result.session.expiresAt.getTime() <=
        result.session.absoluteExpiresAt.getTime()
      );

      assert.match(
        result.cookie,
        /HttpOnly/
      );
    }
  );

  await test(
    "14 Logout revokes session",
    async () => {
      const cleared =
        await logoutRequestSession(
          request(cookiePair)
        );

      assert.match(cleared, /Max-Age=0/);

      assert.equal(
        await resolveSession(sessionToken),
        null
      );
    }
  );

  await test(
    "15 Revoked session cannot renew",
    async () => {
      assert.equal(
        await renewSession(sessionToken),
        false
      );
    }
  );

  await test(
    "16 Revoked cookie cannot authenticate",
    async () => {
      assert.equal(
        await getRequestSession(
          request(cookiePair)
        ),
        null
      );
    }
  );

  await test(
    "17 Public login remains disabled",
    async () => {
      process.env.NODE_ENV = "development";

      try {
        await assert.rejects(
          () => loginWithPassword(
            { email, password },
            ip
          ),
          /PASSWORD_LOGIN_NOT_ENABLED/
        );
      } finally {
        process.env.NODE_ENV = "test";
      }
    }
  );

} catch {
  failed = true;

  console.error(
    `LOGIN INTEGRATION FAILED AFTER ${passed}/17 TESTS`
  );

} finally {
  try {
    adminSql(`
      BEGIN;

      DELETE FROM public.user_sessions
      WHERE user_id IN (
        SELECT id
        FROM public.users
        WHERE email = ${literal(email)}
      );

      DELETE FROM public.workspaces
      WHERE owner_id IN (
        SELECT id
        FROM public.users
        WHERE email = ${literal(email)}
      );

      DELETE FROM public.users
      WHERE email = ${literal(email)};

      DELETE FROM gruman_security.login_operation_tickets
      WHERE email IN (
        ${literal(email)},
        ${literal(unknownEmail)}
      );

      DELETE FROM gruman_security.login_rate_limits
      WHERE scope = 'email'
        AND subject_hash IN (
          ${literal(identities.emailHash)},
          ${literal(unknownIdentities.emailHash)}
        );

      SET CONSTRAINTS ALL IMMEDIATE;

      COMMIT;
    `);

    const remaining = adminSql(`
      SELECT count(*)
      FROM public.users
      WHERE email = ${literal(email)};
    `);

    assert.equal(remaining, "0");

    console.log(
      "Synthetic account cleanup: PASS"
    );

  } catch {
    failed = true;

    console.error(
      "Synthetic account cleanup: FAILED"
    );

    console.error(
      "Synthetic account identifier:",
      email
    );
  }
}

if (failed || passed !== 17) {
  process.exit(1);
}

console.log(
  `LOGIN END-TO-END INTEGRATION: ${passed}/17 PASS`
);

console.log("Public login: BLOCKED");
console.log("Live email delivery: NONE");

process.exit(0);
