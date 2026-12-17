import "server-only";

import { PricingError } from "./types";

export const MAX_DATABASE_BIGINT =
  BigInt("9223372036854775807");

export const ZERO = BigInt(0);
export const ONE = BigInt(1);
export const BASIS_POINTS = BigInt(10000);

export function parseMinorAmount(
  value: unknown,
  allowZero = false
): bigint {

  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]{0,18})$/.test(value)
  ) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  const amount = BigInt(value);

  if (
    amount > MAX_DATABASE_BIGINT ||
    (!allowZero && amount === ZERO)
  ) {
    throw new PricingError(
      "INVALID_PRICING_INPUT"
    );
  }

  return amount;
}

export function checkedAmount(
  value: bigint
): bigint {

  if (
    value < ZERO ||
    value > MAX_DATABASE_BIGINT
  ) {
    throw new PricingError(
      "PRICING_ARITHMETIC_OVERFLOW"
    );
  }

  return value;
}

export function ceilDivide(
  numerator: bigint,
  denominator: bigint
): bigint {

  if (
    numerator < ZERO ||
    denominator <= ZERO
  ) {
    throw new PricingError(
      "INVALID_PRICING_CONFIGURATION"
    );
  }

  const quotient = numerator / denominator;
  const remainder = numerator % denominator;

  return remainder === ZERO
    ? quotient
    : quotient + ONE;
}

export function maxAmount(
  first: bigint,
  second: bigint
): bigint {
  return first >= second
    ? first
    : second;
}