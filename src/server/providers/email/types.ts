export type EmailProvider = "ses" | "brevo";

export type EmailPurpose =
  | "registration_otp"
  | "password_reset"
  | "payment_confirmation"
  | "security_alert"
  | "welcome"
  | "low_credit"
  | "product_update"
  | "marketing";

export interface EmailMessage {
  readonly purpose: EmailPurpose;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export interface EmailDeliveryResult {
  readonly provider: EmailProvider;
  readonly status: "mock" | "accepted";
  readonly messageId: string;
}

export interface EmailProviderAdapter {
  send(message: EmailMessage): Promise<EmailDeliveryResult>;
}
