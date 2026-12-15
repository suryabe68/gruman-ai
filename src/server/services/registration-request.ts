import "server-only";
import { cancelRegistrationOtp } from "../repositories/otp";

import { randomUUID } from "node:crypto";
import { getEmailConfig } from "../config/email-env";
import { prepareRegistrationEmail } from "./registration";
import { deliverRegistrationOtp } from "./email/registration-email";

interface RegistrationRequestResult {
  status: "accepted";
  challengeId: string;
}

export async function requestRegistrationOtp(
  email: string,
  trustedClientIp: string,
): Promise<RegistrationRequestResult> {
  getEmailConfig();

  if (process.env.NODE_ENV !== "test") {
    throw new Error("REGISTRATION_REQUEST_NOT_ENABLED");
  }

  const payload = await prepareRegistrationEmail(
    email,
    trustedClientIp,
  );

  if (!payload) {
    return {
      status: "accepted",
      challengeId: randomUUID(),
    };
  }

  try {
    await deliverRegistrationOtp({
      email: payload.email,
      code: payload.code,
    });
  } catch {
    try {
      const cancelled = await cancelRegistrationOtp(
        payload.challengeId,
        payload.email,
      );

      if (!cancelled) {
        throw new Error("OTP_CANCELLATION_UNCONFIRMED");
      }
    } catch {
      throw new Error("OTP_DELIVERY_RECOVERY_REQUIRED");
    }

    throw new Error("OTP_DELIVERY_FAILED");
  }

  return {
    status: "accepted",
    challengeId: payload.challengeId,
  };
}
