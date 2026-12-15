import "server-only";

import {
  SESv2Client,
  SendEmailCommand,
} from "@aws-sdk/client-sesv2";

import { z } from "zod";

import type {
  EmailMessage,
  EmailProviderAdapter,
  EmailDeliveryResult,
} from "./types";

const allowedPurposes = new Set([
  "registration_otp",
  "password_reset",
  "payment_confirmation",
  "security_alert",
]);

const configSchema = z.object({
  region: z.literal("ap-south-1"),
  accessKeyId: z.string().min(16).max(128),
  secretAccessKey: z.string().min(32).max(256),
  fromEmail: z.email().max(254),
});

function assertLiveDeliveryApproved(): void {
  // Activation requires a separately reviewed release.
  throw new Error("SES_LIVE_DELIVERY_NOT_APPROVED");
}

export function createSesEmailProvider(): EmailProviderAdapter {
  return Object.freeze({
    async send(
      message: EmailMessage,
    ): Promise<EmailDeliveryResult> {
      if (!allowedPurposes.has(message.purpose)) {
        throw new Error("SES_PURPOSE_NOT_ALLOWED");
      }

      assertLiveDeliveryApproved();

      const config = configSchema.safeParse({
        region: process.env.AWS_SES_REGION,
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        fromEmail: process.env.SES_FROM_EMAIL,
      });

      if (!config.success) {
        throw new Error("SES_CONFIGURATION_INVALID");
      }

      const client = new SESv2Client({
        region: config.data.region,
        credentials: {
          accessKeyId: config.data.accessKeyId,
          secretAccessKey: config.data.secretAccessKey,
        },
        maxAttempts: 1,
      });

      try {
        const result = await client.send(
          new SendEmailCommand({
            FromEmailAddress: config.data.fromEmail,
            Destination: {
              ToAddresses: [message.to],
            },
            Content: {
              Simple: {
                Subject: {
                  Data: message.subject,
                  Charset: "UTF-8",
                },
                Body: {
                  Text: {
                    Data: message.text,
                    Charset: "UTF-8",
                  },
                },
              },
            },
          }),
          {
            abortSignal: AbortSignal.timeout(10000),
          },
        );

        if (!result.MessageId) {
          throw new Error("SES_RESPONSE_INVALID");
        }

        return {
          provider: "ses",
          status: "accepted",
          messageId: result.MessageId,
        };
      } catch {
        throw new Error("SES_DELIVERY_OUTCOME_UNKNOWN");
      } finally {
        client.destroy();
      }
    },
  });
}
