import "server-only";

import { z } from "zod";

import {
  PaymentError,
} from "./types";

const merchantSchema = z.object({
  id: z.string().regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  ),

  provider: z.literal("razorpay"),

  accountCode: z.literal(
    "razorpay-individual-test"
  ),

  environment: z.literal("test"),

  businessType: z.literal("individual"),

  status: z.literal("disabled"),

  providerAccountId: z.string()
    .min(1)
    .max(255)
    .refine(
      (value) => value.trim() === value
    )
    .nullable(),
}).strict();

export type DisabledTestMerchant =
  Readonly<z.infer<typeof merchantSchema>>;

export function validateDisabledTestMerchant(
  input: unknown
): DisabledTestMerchant {

  const result =
    merchantSchema.safeParse(input);

  if (!result.success) {
    throw new PaymentError(
      "PAYMENT_MERCHANT_INVALID"
    );
  }

  return Object.freeze(result.data);
}