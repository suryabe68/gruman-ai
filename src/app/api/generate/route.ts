
import "server-only";

import { NextResponse } from "next/server";
import { getServerEnv } from "@/server/config/env";

type MediaType = "image" | "video" | "audio";

const demoOutputs = Object.freeze({
  t2i: {
    type: "image",
    url: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1200&auto=format&fit=crop",
  },

  a2i: {
    type: "image",
    url: "https://images.unsplash.com/photo-1511379938547-c1f69419868d?q=80&w=1200&auto=format&fit=crop",
  },

  t2v: {
    type: "video",
    url: "https://assets.mixkit.co/videos/preview/mixkit-stars-in-space-1610-large.mp4",
  },

  i2v: {
    type: "video",
    url: "https://assets.mixkit.co/videos/preview/mixkit-aerial-view-of-city-traffic-at-night-11-large.mp4",
  },

  a2v: {
    type: "video",
    url: "https://assets.mixkit.co/videos/preview/mixkit-waves-in-the-water-1164-large.mp4",
  },

  t2a: {
    type: "audio",
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
  },
} satisfies Record<
  string,
  { type: MediaType; url: string }
>);

type GenerationMode = keyof typeof demoOutputs;

// Local mock preview limits only.
// These are not production or customer quotas.

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const BODY_TIMEOUT_MS = 5000;

const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;
const MAX_CONCURRENT_REQUESTS = 2;

let windowStartedAt = Date.now();
let requestCount = 0;
let activeRequests = 0;

class GenerationRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GenerationRequestError";
  }
}

function json(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {},
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function assertDemoEnvironment(): void {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_AUTH_MODE !== "demo" ||
    process.env.AI_GATEWAY_MODE !== "mock"
  ) {
    throw new GenerationRequestError(
      503,
      "Generation service is unavailable",
    );
  }

  getServerEnv();
}

function assertLocalOrigin(req: Request): void {
  const configuredUrl =
    process.env.NEXT_PUBLIC_APP_URL;

  if (!configuredUrl) {
    throw new GenerationRequestError(
      503,
      "Generation service is unavailable",
    );
  }

  const configuredOrigin = new URL(configuredUrl);

  if (
    configuredOrigin.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(
      configuredOrigin.hostname,
    ) ||
    configuredOrigin.username ||
    configuredOrigin.password
  ) {
    throw new GenerationRequestError(
      503,
      "Generation service is unavailable",
    );
  }

  const origin = req.headers.get("origin");
  const fetchSite = req.headers.get("sec-fetch-site");

  if (
    origin !== configuredOrigin.origin ||
    (fetchSite !== null && fetchSite !== "same-origin")
  ) {
    throw new GenerationRequestError(
      403,
      "Request origin is not allowed",
    );
  }
}

function reserveRequest(): void {
  const now = Date.now();

  if (
    now < windowStartedAt ||
    now - windowStartedAt >= RATE_WINDOW_MS
  ) {
    windowStartedAt = now;
    requestCount = 0;
  }

  if (
    requestCount >= MAX_REQUESTS_PER_WINDOW ||
    activeRequests >= MAX_CONCURRENT_REQUESTS
  ) {
    throw new GenerationRequestError(
      429,
      "Too many generation requests. Please try again.",
    );
  }

  requestCount++;
  activeRequests++;
}

async function readBoundedJson(
  req: Request,
): Promise<unknown> {
  const contentType = req.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    throw new GenerationRequestError(
      415,
      "Unsupported request content type",
    );
  }

  const encoding = req.headers.get("content-encoding");

  if (
    encoding !== null &&
    encoding.toLowerCase() !== "identity"
  ) {
    throw new GenerationRequestError(
      415,
      "Unsupported request encoding",
    );
  }

  const declaredLength =
    req.headers.get("content-length");

  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) {
      throw new GenerationRequestError(
        400,
        "Invalid request length",
      );
    }

    const length = Number(declaredLength);

    if (
      !Number.isSafeInteger(length) ||
      length > MAX_BODY_BYTES
    ) {
      throw new GenerationRequestError(
        413,
        "Generation request is too large",
      );
    }
  }

  if (!req.body) {
    throw new GenerationRequestError(
      400,
      "Request body is required",
    );
  }

  const reader = req.body.getReader();

  const chunks: Uint8Array[] = [];

  let totalBytes = 0;
  let completed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new GenerationRequestError(
          408,
          "Generation request timed out",
        ),
      );
    }, BODY_TIMEOUT_MS);
  });

  try {
    while (true) {
      const { done, value } = await Promise.race([
        reader.read(),
        timeout,
      ]);

      if (done) {
        completed = true;
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        throw new GenerationRequestError(
          413,
          "Generation request is too large",
        );
      }

      chunks.push(value);
    }

    if (
      declaredLength !== null &&
      Number(declaredLength) !== totalBytes
    ) {
      throw new GenerationRequestError(
        400,
        "Request length mismatch",
      );
    }

    const bytes = new Uint8Array(totalBytes);

    let offset = 0;

    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    try {
      const text = new TextDecoder("utf-8", {
        fatal: true,
      }).decode(bytes);

      return JSON.parse(text);
    } catch {
      throw new GenerationRequestError(
        400,
        "Invalid JSON request",
      );
    }
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }

    if (!completed) {
      void reader.cancel().catch(() => {});
    }

    reader.releaseLock();
  }
}

function validateGenerationMode(
  body: unknown,
): GenerationMode {
  if (
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    !Object.hasOwn(body, "mode")
  ) {
    throw new GenerationRequestError(
      400,
      "Invalid generation request",
    );
  }

  const mode = (
    body as Record<string, unknown>
  ).mode;

  if (
    typeof mode !== "string" ||
    !Object.hasOwn(demoOutputs, mode)
  ) {
    throw new GenerationRequestError(
      400,
      "Invalid generation mode",
    );
  }

  return mode as GenerationMode;
}

export async function POST(req: Request) {
  let reserved = false;

  try {
    assertDemoEnvironment();

    assertLocalOrigin(req);

    reserveRequest();
    reserved = true;

    const body = await readBoundedJson(req);

    const mode = validateGenerationMode(body);

    // MOCK ONLY.
    // No external provider calls.
    // No real credit deductions.
    // No database writes.
    // No provider spending.

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 1500);
    });

    const selected = demoOutputs[mode];

    return json({
      status: "completed",
      mode,
      type: selected.type,
      outputUrl: selected.url,
      provider: "GRUMAN Studio Preview",
    });
  } catch (error) {
    if (error instanceof GenerationRequestError) {
      return json(
        { error: error.message },
        error.status,
        error.status === 429
          ? { "Retry-After": "60" }
          : {},
      );
    }

    return json(
      {
        error: "Generation service is unavailable",
      },
      503,
    );
  } finally {
    if (reserved) {
      activeRequests--;
    }
  }
}
