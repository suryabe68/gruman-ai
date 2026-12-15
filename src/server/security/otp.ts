import "server-only";

import {
  createHmac,
  randomInt,
  timingSafeEqual,
} from "node:crypto";

export const OTP_POLICY = Object.freeze({
  length: 6,
  expirySeconds: 600,
  maxAttempts: 5,
  resendCooldownSeconds: 60,
});

export type OtpPurpose =
  | "registration"
  | "email_verification"
  | "login"
  | "password_reset";

interface OtpContext {
  challengeId: string;
  email: string;
  purpose: OtpPurpose;
}

const ALLOWED_PURPOSES = new Set<string>([
  "registration",
  "email_verification",
  "login",
  "password_reset",
]);

function getOtpPepper(): Buffer {
  const value = process.env.AUTH_OTP_PEPPER;

  if (
    typeof value !== "string" ||
    !/^[a-f0-9]{64}$/.test(value)
  ) {
    throw new Error("OTP_CONFIGURATION_INVALID");
  }

  return Buffer.from(value, "hex");
}

function validateContext(context: OtpContext): void {
  if (
    !context ||
    typeof context.challengeId !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
      context.challengeId,
    ) ||
    typeof context.email !== "string" ||
    Buffer.byteLength(context.email, "utf8") > 254 ||
    context.email !== context.email.trim().toLowerCase() ||
    !/^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u.test(
      context.email,
    ) ||
    !ALLOWED_PURPOSES.has(context.purpose)
  ) {
    throw new Error("OTP_CONTEXT_INVALID");
  }
}

export function generateOtp(): string {
  return randomInt(0, 1_000_000)
    .toString()
    .padStart(OTP_POLICY.length, "0");
}

export function hashOtp(
  code: string,
  context: OtpContext,
): string {
  validateContext(context);

  if (
    typeof code !== "string" ||
    !/^[0-9]{6}$/.test(code)
  ) {
    throw new Error("OTP_INPUT_INVALID");
  }

  const payload = JSON.stringify([
    "gruman-otp-v1",
    context.challengeId,
    context.email,
    context.purpose,
    code,
  ]);

  return createHmac("sha256", getOtpPepper())
    .update(payload, "utf8")
    .digest("hex");
}

export function verifyOtp(
  code: string,
  storedHash: string,
  context: OtpContext,
): boolean {
  if (
    typeof code !== "string" ||
    !/^[0-9]{6}$/.test(code) ||
    typeof storedHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(storedHash)
  ) {
    return false;
  }

  const calculatedHash = hashOtp(code, context);

  return timingSafeEqual(
    Buffer.from(calculatedHash, "hex"),
    Buffer.from(storedHash, "hex"),
  );
}
