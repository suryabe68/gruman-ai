import "server-only";

import { z } from "zod";
import { sendMockEmail } from "./gateway";

const registrationEmailSchema = z.object({
  email: z.email().max(254),
  code: z.string().regex(/^[0-9]{6}$/),
}).strict();

export async function deliverRegistrationOtp(
  input: {
    email: string;
    code: string;
  },
): Promise<void> {
  const result = registrationEmailSchema.safeParse(input);

  if (!result.success) {
    throw new Error("REGISTRATION_EMAIL_INVALID");
  }

  const { email, code } = result.data;

  const delivery = await sendMockEmail({
    purpose: "registration_otp",
    to: email,
    subject: "GRUMAN AI - Verify your email",
    text: [
      "Welcome to GRUMAN AI.",
      "",
      `Your verification code is: ${code}`,
      "",
      "This code expires in 10 minutes.",
      "Do not share this code with anyone.",
      "",
      "If you did not request this code, ignore this email.",
      "",
      "GRUMAN AI Security Team",
    ].join("\n"),
  });

  if (
    delivery.provider !== "ses" ||
    delivery.status !== "mock"
  ) {
    throw new Error("REGISTRATION_EMAIL_DELIVERY_FAILED");
  }
}
