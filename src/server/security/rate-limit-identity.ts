
import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";

import {
  validateClientIp,
} from "./trusted-client-ip";

export function normalizeRegistrationEmail(
  input: string,
): string {
  if (
    typeof input !== "string" ||
    Buffer.byteLength(input, "utf8") > 254
  ) {
    throw new Error("INVALID_EMAIL");
  }

  const email = input.trim().toLowerCase();

  if (
    Buffer.byteLength(email, "utf8") > 254 ||
    !/^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u.test(
      email,
    )
  ) {
    throw new Error("INVALID_EMAIL");
  }

  return email;
}

/**
 * Normalize a validated client IP into a stable
 * rate-limit identity.
 *
 * IPv4: Individual address.
 * IPv6: Shared /64 network prefix.
 */
export function normalizeRateLimitIp(
  input: string,
): string {
  let ip: string;

  try {
    ip = validateClientIp(input);
  } catch {
    throw new Error("INVALID_CLIENT_IP");
  }

  const version = isIP(ip);

  if (version === 4) {
    return ip;
  }

  if (version !== 6) {
    throw new Error("INVALID_CLIENT_IP");
  }

  const sections = ip.split("::");

  let groups: string[];

  if (sections.length === 2) {
    const left = sections[0]
      ? sections[0].split(":")
      : [];

    const right = sections[1]
      ? sections[1].split(":")
      : [];

    const missing =
      8 - left.length - right.length;

    if (missing < 1) {
      throw new Error("INVALID_CLIENT_IP");
    }

    groups = [
      ...left,
      ...Array<string>(missing).fill("0"),
      ...right,
    ];
  } else {
    groups = ip.split(":");
  }

  if (
    groups.length !== 8 ||
    groups.some(
      (group) =>
        !/^[0-9a-f]{1,4}$/i.test(group),
    )
  ) {
    throw new Error("INVALID_CLIENT_IP");
  }

  const prefix = groups
    .slice(0, 4)
    .map((group) =>
      Number.parseInt(group, 16)
        .toString(16)
        .padStart(4, "0"),
    )
    .join(":");

  return `${prefix}::/64`;
}

function hashIdentity(
  scope: "email" | "ip",
  value: string,
): string {
  const pepper =
    process.env.AUTH_RATE_LIMIT_PEPPER;

  if (
    typeof pepper !== "string" ||
    !/^[a-f0-9]{64}$/.test(pepper) ||
    pepper === process.env.AUTH_OTP_PEPPER
  ) {
    throw new Error(
      "RATE_LIMIT_CONFIGURATION_INVALID",
    );
  }

  return createHmac(
    "sha256",
    Buffer.from(pepper, "hex"),
  )
    .update(
      JSON.stringify([
        "gruman-rate-limit-v1",
        scope,
        value,
      ]),
      "utf8",
    )
    .digest("hex");
}

export function createRateLimitIdentities(
  email: string,
  trustedClientIp: string,
): {
  emailHash: string;
  ipHash: string;
} {
  const normalizedEmail =
    normalizeRegistrationEmail(email);

  const normalizedIp =
    normalizeRateLimitIp(trustedClientIp);

  return {
    emailHash: hashIdentity(
      "email",
      normalizedEmail,
    ),
    ipHash: hashIdentity(
      "ip",
      normalizedIp,
    ),
  };
}
