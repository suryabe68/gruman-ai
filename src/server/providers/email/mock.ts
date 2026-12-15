import "server-only";

import { randomUUID } from "node:crypto";
import { getEmailConfig } from "../../config/email-env";

import type {
  EmailProvider,
  EmailProviderAdapter,
  EmailDeliveryResult,
} from "./types";

export function createMockEmailProvider(
  provider: EmailProvider,
): EmailProviderAdapter {
  return Object.freeze({
    async send(): Promise<EmailDeliveryResult> {
      getEmailConfig();

      return {
        provider,
        status: "mock",
        messageId: randomUUID(),
      };
    },
  });
}
