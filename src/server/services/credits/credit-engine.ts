import "server-only";

import {
  reserveCredits,
  resolveCredits,
} from "../../repositories/credits";

import {
  assertCreditRuntimeEnabled,
  assertTrustedPricingEnabled,
  assertTrustedWorkerEnabled,
} from "../../security/credit-policy";

import {
  validateReserveInput,
  validateResolveInput,
} from "./validation";

import type {
  CreditReservationResult,
  CreditResolutionResult,
} from "./types";

export async function reserveGeneration(
  input: unknown
): Promise<CreditReservationResult> {

  assertCreditRuntimeEnabled();

  assertTrustedPricingEnabled();

  const data = validateReserveInput(input);

  return reserveCredits(data);
}

export async function finalizeGeneration(
  input: unknown
): Promise<CreditResolutionResult> {

  assertCreditRuntimeEnabled();

  assertTrustedWorkerEnabled();

  const data = validateResolveInput(input);

  return resolveCredits(data);
}

export function getCreditEngineStatus() {
  return Object.freeze({
    runtimeEnabled: false,
    reservationEnabled: false,
    resolutionEnabled: false,
    trustedPricingEnabled: false,
    trustedWorkerEnabled: false,
    automaticExpiryEnabled: false,
    livePaymentsEnabled: false,
    providerSpendingEnabled: false,
  });
}