
import "server-only";

import { z } from "zod";

import { getEmailConfig } from "../../config/email-env";

import {
  createMockEmailProvider,
} from "../../providers/email/mock";

import { resolveEmailProvider } from "./policy";

import type {
  EmailMessage,
  EmailDeliveryResult,
} from "../../providers/email/types";

const messageSchema = z.object({
  purpose: z.enum([
    "registration_otp",
    "password_reset",
    "payment_confirmation",
    "security_alert",
    "welcome",
    "low_credit",
    "product_update",
    "marketing",
  ]),

  to: z.email().max(254),

  subject: z.string()
    .min(1)
    .max(200)
    .refine(
      (value) => !/[\p{Cc}\u2028\u2029]/u.test(value),
    ),

  text: z.string()
    .min(1)
    .max(20000),
}).strict();

const providers = Object.freeze({
  ses: createMockEmailProvider("ses"),
  brevo: createMockEmailProvider("brevo"),
});

export async function sendMockEmail(
  message: EmailMessage,
): Promise<EmailDeliveryResult> {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("EMAIL_GATEWAY_NOT_ENABLED");
  }

  getEmailConfig();

  const parsed = messageSchema.safeParse(message);

  if (!parsed.success) {
    throw new Error("EMAIL_MESSAGE_INVALID");
  }

  // Other email purposes require authoritative
  // database-backed eligibility and delivery records.
  if (parsed.data.purpose !== "registration_otp") {
    throw new Error(
      "EMAIL_ELIGIBILITY_VERIFICATION_REQUIRED",
    );
  }

  const provider = resolveEmailProvider(
    parsed.data.purpose,
  );

  if (provider !== "ses") {
    throw new Error("EMAIL_PROVIDER_NOT_ALLOWED");
  }

  const delivery = await providers[provider].send(
    parsed.data,
  );

  if (
    delivery.provider !== provider ||
    delivery.status !== "mock" ||
    typeof delivery.messageId !== "string" ||
    delivery.messageId.length === 0
  ) {
    throw new Error("EMAIL_DELIVERY_RESULT_INVALID");
  }

  return Object.freeze(delivery);
}
