import "server-only";

import { z } from "zod";

const emailConfigSchema = z.object({
  EMAIL_DELIVERY_MODE: z.literal("mock"),
  EMAIL_AUTH_PROVIDER: z.literal("ses"),
  EMAIL_NOTIFICATION_PROVIDER: z.literal("brevo"),
  EMAIL_PAID_FALLBACK_ENABLED: z.literal("false"),
  AWS_SES_REGION: z.literal("ap-south-1"),
});

export function getEmailConfig() {
  const result = emailConfigSchema.safeParse({
    EMAIL_DELIVERY_MODE:
      process.env.EMAIL_DELIVERY_MODE,
    EMAIL_AUTH_PROVIDER:
      process.env.EMAIL_AUTH_PROVIDER,
    EMAIL_NOTIFICATION_PROVIDER:
      process.env.EMAIL_NOTIFICATION_PROVIDER,
    EMAIL_PAID_FALLBACK_ENABLED:
      process.env.EMAIL_PAID_FALLBACK_ENABLED,
    AWS_SES_REGION:
      process.env.AWS_SES_REGION,
  });

  if (!result.success) {
    throw new Error("EMAIL_CONFIGURATION_INVALID");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("EMAIL_PRODUCTION_NOT_ENABLED");
  }

  return Object.freeze(result.data);
}
