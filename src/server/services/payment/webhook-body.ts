import "server-only";

import { MAX_WEBHOOK_BYTES } from "./payment-signature";

const MAX_BODY_READ_MS = 5_000;
const MAX_BODY_CHUNKS = 4_096;

export class WebhookBodyError extends Error {
  readonly code = "WEBHOOK_BODY_INVALID";

  constructor() {
    super("Invalid webhook request body");
    this.name = "WebhookBodyError";
  }
}

export async function readWebhookBody(
  request: Request
): Promise<Buffer> {
  const contentType =
    request.headers.get("content-type");

  const contentEncoding =
    request.headers.get("content-encoding");

  const contentLength =
    request.headers.get("content-length");

  if (
    !contentType ||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      contentType.trim()
    )
  ) {
    throw new WebhookBodyError();
  }

  if (
    contentEncoding !== null &&
    contentEncoding.trim().toLowerCase() !== "identity"
  ) {
    throw new WebhookBodyError();
  }

  let declaredLength: number | null = null;

  if (contentLength !== null) {
    if (
      !/^[0-9]{1,10}(?![\s\S])/.test(contentLength)
    ) {
      throw new WebhookBodyError();
    }

    declaredLength = Number(contentLength);

    if (
      !Number.isSafeInteger(declaredLength) ||
      declaredLength <= 0 ||
      declaredLength > MAX_WEBHOOK_BYTES
    ) {
      throw new WebhookBodyError();
    }
  }

  if (
    !request.body ||
    request.bodyUsed ||
    request.body.locked ||
    request.signal.aborted
  ) {
    throw new WebhookBodyError();
  }

  const reader = request.body.getReader();

  const storage = Buffer.alloc(MAX_WEBHOOK_BYTES);

  const deadline =
    performance.now() + MAX_BODY_READ_MS;

  let totalBytes = 0;
  let chunkCount = 0;
  let completed = false;

  async function readNext():
    Promise<ReadableStreamReadResult<Uint8Array>> {

    const remaining = deadline - performance.now();

    if (
      remaining <= 0 ||
      request.signal.aborted
    ) {
      throw new WebhookBodyError();
    }

    let timer:
      ReturnType<typeof setTimeout> | undefined;

    let abortHandler: (() => void) | undefined;

    try {
      return await new Promise<
        ReadableStreamReadResult<Uint8Array>
      >((resolve, reject) => {

        abortHandler = () => {
          reject(new WebhookBodyError());
        };

        request.signal.addEventListener(
          "abort",
          abortHandler,
          { once: true }
        );

        timer = setTimeout(
          () => reject(new WebhookBodyError()),
          remaining
        );

        if (request.signal.aborted) {
          reject(new WebhookBodyError());
          return;
        }

        reader.read().then(resolve, reject);
      });
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }

      if (abortHandler !== undefined) {
        request.signal.removeEventListener(
          "abort",
          abortHandler
        );
      }
    }
  }

  try {
    while (true) {
      if (
        performance.now() >= deadline ||
        request.signal.aborted
      ) {
        throw new WebhookBodyError();
      }

      const result = await readNext();

      if (
        performance.now() >= deadline ||
        request.signal.aborted
      ) {
        throw new WebhookBodyError();
      }

      if (result.done) {
        break;
      }

      chunkCount += 1;

      if (chunkCount > MAX_BODY_CHUNKS) {
        throw new WebhookBodyError();
      }

      const chunk = result.value;

      if (!(chunk instanceof Uint8Array)) {
        throw new WebhookBodyError();
      }

      if (chunk.byteLength === 0) {
        continue;
      }

      const nextTotal =
        totalBytes + chunk.byteLength;

      if (
        nextTotal > MAX_WEBHOOK_BYTES ||
        (
          declaredLength !== null &&
          nextTotal > declaredLength
        )
      ) {
        throw new WebhookBodyError();
      }

      storage.set(chunk, totalBytes);

      totalBytes = nextTotal;
    }

    if (
      totalBytes === 0 ||
      (
        declaredLength !== null &&
        totalBytes !== declaredLength
      )
    ) {
      throw new WebhookBodyError();
    }

    const result = Buffer.from(
      storage.subarray(0, totalBytes)
    );

    completed = true;

    return result;

  } catch {
    throw new WebhookBodyError();

  } finally {
    if (!completed) {
      void reader.cancel().catch(() => {});
    }

    reader.releaseLock();

    storage.fill(0);
  }
}