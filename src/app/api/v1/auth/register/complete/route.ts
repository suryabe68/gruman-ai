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
  registrationCompleteSchema,
} from "@/server/validators/registration";

import {
  completeRegistration,
} from "@/server/services/registration";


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

  // Explicit activation gate.
  // Remove only after registration security approval.
  if (process.env.NODE_ENV !== "test") {
    return authError(
      "REGISTRATION_UNAVAILABLE",
      "Registration is temporarily unavailable.",
      503,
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
    registrationCompleteSchema.safeParse(body);

  if (!parsed.success) {
    return authError(
      "INVALID_REQUEST",
      "Invalid registration details.",
      400,
    );
  }

  try {
    const result = await completeRegistration(
      parsed.data,
      clientIp,
    );

    if (result.status !== "created") {
      return authError(
        "REGISTRATION_REJECTED",
        "Registration could not be completed.",
        400,
      );
    }

    return authJson({
      ok: true,
      data: {
        status: "created",
      },
    }, 201);
  } catch {
    return authError(
      "REGISTRATION_UNAVAILABLE",
      "Registration is temporarily unavailable.",
      503,
    );
  }
}
