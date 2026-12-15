
import "server-only";

import { z } from "zod";

import type {
  EmailPurpose,
} from "../../providers/email/types";

const eligibilitySchema = z.object({
  accountStatus: z.enum([
    "unregistered",
    "active",
    "suspended",
    "deleted",
  ]),

  emailVerified: z.boolean(),
  isPayingCustomer: z.boolean(),
  paymentVerified: z.boolean(),
  firstSuccessfulPayment: z.boolean(),
  creditsAllocated: z.boolean(),
  lowCreditThresholdCrossed: z.boolean(),
  criticalSecurityEvent: z.boolean(),
  marketingConsent: z.boolean(),
  marketingUnsubscribed: z.boolean(),
}).strict();

export type EmailEligibilityContext =
  Readonly<z.infer<typeof eligibilitySchema>>;

export function isEmailEligible(
  purpose: EmailPurpose,
  context: EmailEligibilityContext,
): boolean {
  const result =
    eligibilitySchema.safeParse(context);

  if (!result.success) {
    return false;
  }

  const state = result.data;

  if (state.accountStatus === "deleted") {
    return false;
  }

  const activeVerified =
    state.accountStatus === "active" &&
    state.emailVerified;

  const paidVerified =
    activeVerified &&
    state.isPayingCustomer;

  switch (purpose) {
    case "registration_otp":
      return (
        state.accountStatus === "unregistered" &&
        !state.emailVerified
      );

    case "password_reset":
      return (
        state.accountStatus === "active" &&
        state.emailVerified
      );

    case "security_alert":
      return (
        state.emailVerified &&
        state.criticalSecurityEvent &&
        (
          state.accountStatus === "active" ||
          state.accountStatus === "suspended"
        )
      );

    case "payment_confirmation":
      return (
        state.emailVerified &&
        state.paymentVerified &&
        (
          state.accountStatus === "active" ||
          state.accountStatus === "suspended"
        )
      );

    case "welcome":
      return (
        paidVerified &&
        state.paymentVerified &&
        state.firstSuccessfulPayment &&
        state.creditsAllocated
      );

    case "low_credit":
      return (
        paidVerified &&
        state.lowCreditThresholdCrossed
      );

    case "product_update":
      return paidVerified;

    case "marketing":
      return (
        activeVerified &&
        state.marketingConsent &&
        !state.marketingUnsubscribed
      );

    default:
      return false;
  }
}

export function assertEmailEligible(
  purpose: EmailPurpose,
  context: EmailEligibilityContext,
): void {
  if (!isEmailEligible(purpose, context)) {
    throw new Error("EMAIL_DELIVERY_NOT_ALLOWED");
  }
}
