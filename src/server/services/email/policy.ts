import "server-only";

import type {
  EmailProvider,
  EmailPurpose,
} from "../../providers/email/types";

const ROUTES = Object.freeze({
  registration_otp: "ses",
  password_reset: "ses",
  payment_confirmation: "ses",
  security_alert: "ses",
  welcome: "brevo",
  low_credit: "brevo",
  product_update: "brevo",
  marketing: "brevo",
} satisfies Record<EmailPurpose, EmailProvider>);

export function resolveEmailProvider(
  purpose: EmailPurpose,
): EmailProvider {
  if (!Object.hasOwn(ROUTES, purpose)) {
    throw new Error("EMAIL_PURPOSE_INVALID");
  }

  return ROUTES[purpose];
}
