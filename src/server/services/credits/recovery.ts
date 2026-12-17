import "server-only";

import {
  CreditEngineError,
} from "./types";

export type RecoveryReason =
  | "COMMIT_OUTCOME_UNKNOWN"
  | "RESERVATION_EXPIRED"
  | "PROVIDER_TIMEOUT"
  | "WORKER_INTERRUPTED";

export type RecoveryAction =
  | "RETRY_IDENTICAL_OPERATION"
  | "HOLD_FOR_RECONCILIATION";

export type RecoveryDecision = Readonly<{
  action: RecoveryAction;
  automaticReleaseAllowed: false;
  providerExecutionAllowed: false;
  preserveIdempotencyKey: true;
}>;

export function getCreditRecoveryDecision(
  reason: RecoveryReason
): RecoveryDecision {

  switch (reason) {

    case "COMMIT_OUTCOME_UNKNOWN":
      return Object.freeze({
        action: "RETRY_IDENTICAL_OPERATION",
        automaticReleaseAllowed: false,
        providerExecutionAllowed: false,
        preserveIdempotencyKey: true,
      });

    case "RESERVATION_EXPIRED":
    case "PROVIDER_TIMEOUT":
    case "WORKER_INTERRUPTED":
      return Object.freeze({
        action: "HOLD_FOR_RECONCILIATION",
        automaticReleaseAllowed: false,
        providerExecutionAllowed: false,
        preserveIdempotencyKey: true,
      });

    default:
      throw new CreditEngineError(
        "INVALID_CREDIT_REQUEST"
      );
  }
}

export function isReservationExpired(
  expiresAt: unknown,
  nowMs: number = Date.now()
): boolean {

  if (
    typeof expiresAt !== "string" ||
    expiresAt.length > 64 ||
    !Number.isSafeInteger(nowMs) ||
    nowMs < 0
  ) {
    throw new CreditEngineError(
      "INVALID_CREDIT_REQUEST"
    );
  }

  const expiryMs = Date.parse(expiresAt);

  if (!Number.isFinite(expiryMs)) {
    throw new CreditEngineError(
      "INVALID_CREDIT_REQUEST"
    );
  }

  return nowMs >= expiryMs;
}

export function assertAutomaticReleaseEnabled(): never {
  throw new CreditEngineError(
    "CREDIT_ENGINE_DISABLED"
  );
}