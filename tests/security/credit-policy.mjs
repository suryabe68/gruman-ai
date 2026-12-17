import assert from "node:assert/strict";

import {
  canReserveGenerationCredits,
  assertCreditReservationPermission,
  assertCreditRuntimeEnabled,
  assertTrustedPricingEnabled,
  assertTrustedWorkerEnabled,
  isCreditRuntimeEnabled,
} from "../../src/server/security/credit-policy.ts";

import {
  getCreditRecoveryDecision,
  isReservationExpired,
  assertAutomaticReleaseEnabled,
} from "../../src/server/services/credits/recovery.ts";

import {
  validateReserveInput,
  validateResolveInput,
  validateReservationResult,
  validateResolutionResult,
} from "../../src/server/services/credits/validation.ts";

let passed = 0;

function test(name, operation) {
  operation();
  passed += 1;
  console.log(`PASS ${passed}: ${name}`);
}

const workspaceId =
  "11111111-1111-4111-8111-111111111111";

const referenceId =
  "22222222-2222-4222-8222-222222222222";

const reservationId =
  "33333333-3333-4333-8333-333333333333";

const reserveInput = {
  sessionToken: "a".repeat(64),
  workspaceId,
  referenceId,
  credits: "30",
  idempotencyKey: "credit_test_key_0001",
};

const resolveInput = {
  workspaceId,
  reservationId,
  captureCredits: "20",
  idempotencyKey: "credit_test_key_0002",
};

const reserveResult = {
  workspace_id: workspaceId,
  reference_id: referenceId,
  reservation_id: reservationId,
  status: "reserved",
  reserved_credits: "30",
  credit_balance: "100",
  workspace_reserved_credits: "30",
  available_credits: "70",
  expires_at: "2027-01-01T00:00:00Z",
};

const resolveResult = {
  workspace_id: workspaceId,
  reference_id: referenceId,
  reservation_id: reservationId,
  status: "partially_captured",
  original_reserved_credits: "30",
  captured_credits: "20",
  released_credits: "10",
  credit_balance: "80",
  workspace_reserved_credits: "0",
  available_credits: "80",
  resolved_at: "2027-01-01T00:00:00Z",
};

test("Owner reservation policy", () => {
  assert.equal(
    canReserveGenerationCredits("owner"),
    true
  );
});

test("Editor reservation policy", () => {
  assert.equal(
    canReserveGenerationCredits("editor"),
    true
  );
});

test("Viewer denied", () => {
  assert.throws(
    () => assertCreditReservationPermission("viewer"),
    /CREDIT_ACCESS_DENIED/
  );
});

test("Unknown role denied", () => {
  assert.equal(
    canReserveGenerationCredits("admin"),
    false
  );
});

test("Anonymous role denied", () => {
  assert.equal(
    canReserveGenerationCredits(null),
    false
  );
});

test("Runtime disabled", () => {
  assert.equal(isCreditRuntimeEnabled(), false);

  assert.throws(
    assertCreditRuntimeEnabled,
    /CREDIT_ENGINE_DISABLED/
  );
});

test("Untrusted pricing blocked", () => {
  assert.throws(
    assertTrustedPricingEnabled,
    /CREDIT_ENGINE_DISABLED/
  );
});

test("Untrusted worker blocked", () => {
  assert.throws(
    assertTrustedWorkerEnabled,
    /CREDIT_ENGINE_DISABLED/
  );
});

test("Valid reservation input", () => {
  assert.deepEqual(
    validateReserveInput(reserveInput),
    reserveInput
  );
});

test("Zero reservation rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      credits: "0",
    })
  );
});

test("Negative reservation rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      credits: "-1",
    })
  );
});

test("Decimal credits rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      credits: "1.5",
    })
  );
});

test("Numeric credits rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      credits: 30,
    })
  );
});

test("Bigint maximum accepted", () => {
  assert.equal(
    validateReserveInput({
      ...reserveInput,
      credits: "9223372036854775807",
    }).credits,
    "9223372036854775807"
  );
});

test("Bigint overflow rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      credits: "9223372036854775808",
    })
  );
});

test("Invalid session token rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      sessionToken: "invalid",
    })
  );
});

test("Invalid workspace rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      workspaceId: "invalid",
    })
  );
});

test("Short idempotency key rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      idempotencyKey: "short",
    })
  );
});

test("Unexpected input field rejected", () => {
  assert.throws(() =>
    validateReserveInput({
      ...reserveInput,
      role: "owner",
    })
  );
});

test("Zero capture accepted", () => {
  assert.equal(
    validateResolveInput({
      ...resolveInput,
      captureCredits: "0",
    }).captureCredits,
    "0"
  );
});

test("Valid reservation result", () => {
  assert.deepEqual(
    validateReservationResult(
      reserveResult,
      reserveInput
    ),
    reserveResult
  );
});

test("Invalid available balance rejected", () => {
  assert.throws(() =>
    validateReservationResult(
      {
        ...reserveResult,
        available_credits: "99",
      },
      reserveInput
    )
  );
});

test("Cross-workspace result rejected", () => {
  assert.throws(() =>
    validateReservationResult(
      {
        ...reserveResult,
        workspace_id: referenceId,
      },
      reserveInput
    )
  );
});

test("Valid partial capture result", () => {
  assert.deepEqual(
    validateResolutionResult(
      resolveResult,
      resolveInput
    ),
    resolveResult
  );
});

test("Invalid capture accounting rejected", () => {
  assert.throws(() =>
    validateResolutionResult(
      {
        ...resolveResult,
        released_credits: "11",
      },
      resolveInput
    )
  );
});

test("Incorrect terminal status rejected", () => {
  assert.throws(() =>
    validateResolutionResult(
      {
        ...resolveResult,
        status: "captured",
      },
      resolveInput
    )
  );
});

test("Unknown commit preserves operation identity", () => {
  const result =
    getCreditRecoveryDecision(
      "COMMIT_OUTCOME_UNKNOWN"
    );

  assert.equal(
    result.action,
    "RETRY_IDENTICAL_OPERATION"
  );

  assert.equal(
    result.preserveIdempotencyKey,
    true
  );

  assert.equal(
    result.providerExecutionAllowed,
    false
  );
});

for (const reason of [
  "RESERVATION_EXPIRED",
  "PROVIDER_TIMEOUT",
  "WORKER_INTERRUPTED",
]) {
  test(`${reason} requires reconciliation`, () => {
    const result =
      getCreditRecoveryDecision(reason);

    assert.equal(
      result.action,
      "HOLD_FOR_RECONCILIATION"
    );

    assert.equal(
      result.automaticReleaseAllowed,
      false
    );

    assert.equal(
      result.providerExecutionAllowed,
      false
    );
  });
}

test("Expired reservation detected", () => {
  assert.equal(
    isReservationExpired(
      "2027-01-01T00:00:00Z",
      Date.parse("2027-01-01T00:00:01Z")
    ),
    true
  );
});

test("Active reservation detected", () => {
  assert.equal(
    isReservationExpired(
      "2027-01-01T00:00:00Z",
      Date.parse("2026-12-31T23:59:59Z")
    ),
    false
  );
});

test("Exact expiry boundary", () => {
  assert.equal(
    isReservationExpired(
      "2027-01-01T00:00:00Z",
      Date.parse("2027-01-01T00:00:00Z")
    ),
    true
  );
});

test("Invalid expiry rejected", () => {
  assert.throws(() =>
    isReservationExpired("invalid")
  );
});

test("Automatic release disabled", () => {
  assert.throws(
    assertAutomaticReleaseEnabled,
    /CREDIT_ENGINE_DISABLED/
  );
});

assert.equal(passed, 35);

console.log(
  `\nCREDIT POLICY TESTS: ${passed}/35 PASSED`
);