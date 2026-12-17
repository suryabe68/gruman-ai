import "server-only";

import { z } from "zod";

import {
  PaymentError,
  type PaymentOrderInput,
} from "./types";

const MAX_DATABASE_BIGINT =
  BigInt("9223372036854775807");

const MAX_SAFE_SDK_INTEGER =
  BigInt(Number.MAX_SAFE_INTEGER);

const uuidSchema = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
);

const amountSchema = z.string()
  .max(19)
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine((value) => {

    if (!/^[1-9][0-9]{0,18}$/.test(value)) {
      return false;
    }

    return BigInt(value) <=
      MAX_DATABASE_BIGINT;
  });

const paymentOrderSchema = z.object({
  internalOrderId: uuidSchema,
  amountMinor: amountSchema,
  currency: z.literal("INR"),
}).strict();

export function validatePaymentOrderInput(
  input: unknown
): PaymentOrderInput {

  const result =
    paymentOrderSchema.safeParse(input);

  if (!result.success) {
    throw new PaymentError(
      "PAYMENT_INPUT_INVALID"
    );
  }

  return Object.freeze(result.data);
}

export function toSafeSdkAmount(
  input: unknown
): number {

  const parsed =
    amountSchema.safeParse(input);

  if (!parsed.success) {
    throw new PaymentError(
      "PAYMENT_INPUT_INVALID"
    );
  }

  const amount = BigInt(parsed.data);

  if (amount > MAX_SAFE_SDK_INTEGER) {
    throw new PaymentError(
      "PAYMENT_INPUT_INVALID"
    );
  }

  const converted = Number(amount);

  if (
    !Number.isSafeInteger(converted) ||
    converted <= 0 ||
    BigInt(converted) !== amount
  ) {
    throw new PaymentError(
      "PAYMENT_INPUT_INVALID"
    );
  }

  return converted;
}