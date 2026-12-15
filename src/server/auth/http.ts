import "server-only";

export function authJson(
  body: Record<string, unknown>,
  status: number,
): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function authError(
  code: string,
  message: string,
  status: number,
): Response {
  return authJson({
    ok: false,
    error: {
      code,
      message,
    },
  }, status);
}

export function assertSameOrigin(
  request: Request,
): void {
  const configuredUrl =
    process.env.NEXT_PUBLIC_APP_URL;

  if (!configuredUrl) {
    throw new Error("AUTH_ORIGIN_UNAVAILABLE");
  }

  const expectedOrigin =
    new URL(configuredUrl).origin;

  const origin = request.headers.get("origin");

  if (origin !== expectedOrigin) {
    throw new Error("AUTH_ORIGIN_REJECTED");
  }

  const fetchSite =
    request.headers.get("sec-fetch-site");

  if (fetchSite && fetchSite !== "same-origin") {
    throw new Error("AUTH_ORIGIN_REJECTED");
  }
}
