import {
  authJson,
  authError,
  assertSameOrigin,
} from "@/server/auth/http";

import {
  readBoundedJson,
} from "@/server/security/request-body";

import {
  resolveTrustedClientIp,
} from "@/server/security/trusted-client-ip";

import {
  registrationOtpRequestSchema,
} from "@/server/validators/registration";

import {
  requestRegistrationOtp,
} from "@/server/services/registration-request";


export async function POST(
  request: Request,
): Promise<Response> {
  try {
    assertSameOrigin(request);
  } catch {
    return authError(
      "REQUEST_REJECTED",
      "Request not permitted.",
      403,
    );
  }

  let clientIp: string;

  try {
    clientIp = resolveTrustedClientIp(request);
  } catch {
    return authError(
      "REGISTRATION_UNAVAILABLE",
      "Registration is temporarily unavailable.",
      503,
    );
  }

  let body: unknown;

  try {
    body = await readBoundedJson(request);
  } catch {
    return authError(
      "INVALID_REQUEST",
      "Invalid request body.",
      400,
    );
  }

  const parsed =
    registrationOtpRequestSchema.safeParse(body);

  if (!parsed.success) {
    return authError(
      "INVALID_REQUEST",
      "Invalid registration details.",
      400,
    );
  }

  try {
    const result = await requestRegistrationOtp(
      parsed.data.email,
      clientIp,
    );

    return authJson({
      ok: true,
      data: {
        status: "accepted",
        challengeId: result.challengeId,
      },
    }, 202);
  } catch {
    return authError(
      "REGISTRATION_UNAVAILABLE",
      "Registration is temporarily unavailable.",
      503,
    );
  }
}
