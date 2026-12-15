import "server-only";

import { createHmac } from "node:crypto";

import {
  createRateLimitIdentities,
} from "./rate-limit-identity";

export function createLoginRateLimitIdentities(
  email: string,
  trustedClientIp: string,
): Readonly<{
  emailHash: string;
  ipHash: string;
}> {
  const pepper = process.env.AUTH_RATE_LIMIT_PEPPER;

  if (
    !pepper ||
    !/^[0-9a-f]{64}$/.test(pepper)
  ) {
    throw new Error(
      "LOGIN_RATE_LIMIT_CONFIGURATION_INVALID"
    );
  }

  const base = createRateLimitIdentities(
    email,
    trustedClientIp
  );

  function derive(
    scope: "email" | "ip",
    value: string,
  ): string {
    return createHmac(
      "sha256",
      Buffer.from(pepper!, "hex")
    )
      .update(
        JSON.stringify([
          "gruman-login-rate-limit-v1",
          scope,
          value,
        ])
      )
      .digest("hex");
  }

  return Object.freeze({
    emailHash: derive("email", base.emailHash),
    ipHash: derive("ip", base.ipHash),
  });
}
