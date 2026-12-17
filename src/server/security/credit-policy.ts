import "server-only";

import {
  CreditEngineError,
} from "../services/credits/types";

export function canReserveGenerationCredits(
  role: unknown
): boolean {
  return role === "owner" || role === "editor";
}

export function assertCreditReservationPermission(
  role: unknown
): void {
  if (!canReserveGenerationCredits(role)) {
    throw new CreditEngineError(
      "CREDIT_ACCESS_DENIED"
    );
  }
}

export function isCreditRuntimeEnabled(): false {
  return false;
}

export function assertCreditRuntimeEnabled(): never {
  throw new CreditEngineError(
    "CREDIT_ENGINE_DISABLED"
  );
}

export function assertTrustedPricingEnabled(): never {
  throw new CreditEngineError(
    "CREDIT_ENGINE_DISABLED"
  );
}

export function assertTrustedWorkerEnabled(): never {
  throw new CreditEngineError(
    "CREDIT_ENGINE_DISABLED"
  );
}