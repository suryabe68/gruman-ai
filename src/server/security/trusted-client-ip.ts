
import "server-only";

import { isIP } from "node:net";

const MAX_IP_LENGTH = 45;

function rejectRequest(): never {
  throw new Error("TRUSTED_CLIENT_IP_UNAVAILABLE");
}

export function validateClientIp(value: unknown): string {
  if (typeof value !== "string") {
    return rejectRequest();
  }

  if (
    value.length === 0 ||
    value.length > MAX_IP_LENGTH ||
    value !== value.trim()
  ) {
    return rejectRequest();
  }

  // Reject multiple addresses, zone identifiers,
  // whitespace and control characters.
  if (/[,%\s\x00-\x1f\x7f]/u.test(value)) {
    return rejectRequest();
  }

  const version = isIP(value);

  if (version !== 4 && version !== 6) {
    return rejectRequest();
  }

  if (version === 4) {
    return value;
  }

  // Canonicalize IPv6 representations.
  const normalized = new URL(
    `http://[${value}]/`
  ).hostname.slice(1, -1);

  // Convert IPv4-mapped IPv6 to IPv4.
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i
    .exec(normalized);

  if (mapped) {
    const high = Number.parseInt(mapped[1], 16);
    const low = Number.parseInt(mapped[2], 16);

    return [
      high >>> 8,
      high & 255,
      low >>> 8,
      low & 255,
    ].join(".");
  }

  return normalized;
}

/**
 * Synthetic IP validation for controlled tests only.
 * Never use this function as an HTTP trust boundary.
 */
export function resolveSyntheticClientIp(
  value: unknown,
): string {
  if (process.env.NODE_ENV !== "test") {
    return rejectRequest();
  }

  return validateClientIp(value);
}

/**
 * Public HTTP request boundary.
 *
 * Remains disabled until a verified reverse proxy
 * and authenticated ingress boundary are configured.
 */
export function resolveTrustedClientIp(
  request: Request,
): string {
  void request;

  return rejectRequest();
}
