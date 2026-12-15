import "server-only";

import { z } from "zod";

import type {
  EmailMessage,
  EmailProviderAdapter,
  EmailDeliveryResult,
} from "./types";

const allowedPurposes = new Set([
  "welcome",
  "low_credit",
]);

const configSchema = z.object({
  apiKey: z.string().min(16).max(512),
  fromEmail: z.email().max(254),
});

const responseSchema = z.object({
  messageId: z.string().min(1).max(512),
});

function assertLiveDeliveryApproved(): void {
  // Activation requires quota and eligibility enforcement.
  throw new Error("BREVO_LIVE_DELIVERY_NOT_APPROVED");
}

export function createBrevoEmailProvider(): EmailProviderAdapter {
  return Object.freeze({
    async send(
      message: EmailMessage,
    ): Promise<EmailDeliveryResult> {
      if (!allowedPurposes.has(message.purpose)) {
        throw new Error("BREVO_PURPOSE_NOT_ALLOWED");
      }

      assertLiveDeliveryApproved();

      const config = configSchema.safeParse({
        apiKey: process.env.BREVO_API_KEY,
        fromEmail: process.env.BREVO_FROM_EMAIL,
      });

      if (!config.success) {
        throw new Error("BREVO_CONFIGURATION_INVALID");
      }

      try {
        const response = await fetch(
          "https://api.brevo.com/v3/smtp/email",
          {
            method: "POST",
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
            headers: {
              "api-key": config.data.apiKey,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              sender: {
                name: "GRUMAN AI",
                email: config.data.fromEmail,
              },
              to: [{ email: message.to }],
              subject: message.subject,
              textContent: message.text,
            }),
          },
        );

        if (!response.ok) {
          await response.body?.cancel();
          throw new Error("BREVO_REQUEST_FAILED");
        }

        const result = responseSchema.safeParse(
          await response.json(),
        );

        if (!result.success) {
          throw new Error("BREVO_RESPONSE_INVALID");
        }

        return {
          provider: "brevo",
          status: "accepted",
          messageId: result.data.messageId,
        };
      } catch {
        throw new Error("BREVO_DELIVERY_OUTCOME_UNKNOWN");
      }
    },
  });
}
