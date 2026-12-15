import "server-only";

const MAX_JSON_BYTES = 8192;
const BODY_READ_TIMEOUT_MS = 5000;

export async function readBoundedJson(
  request: Request,
): Promise<unknown> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    throw new Error("UNSUPPORTED_CONTENT_TYPE");
  }

  const encoding = request.headers.get("content-encoding");

  if (encoding && encoding.toLowerCase() !== "identity") {
    throw new Error("UNSUPPORTED_CONTENT_ENCODING");
  }

  const contentLength = request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^[0-9]+$/.test(contentLength)) {
      throw new Error("INVALID_CONTENT_LENGTH");
    }

    if (Number(contentLength) > MAX_JSON_BYTES) {
      throw new Error("REQUEST_BODY_TOO_LARGE");
    }
  }

  if (!request.body) {
    throw new Error("REQUEST_BODY_REQUIRED");
  }

  const reader = request.body.getReader();

  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("REQUEST_BODY_TIMEOUT"));
      void reader.cancel().catch(() => undefined);
    }, BODY_READ_TIMEOUT_MS);
  });
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const result = await Promise.race([reader.read(), timeout]);

      if (result.done) {
        break;
      }

      totalBytes += result.value.byteLength;

      if (totalBytes > MAX_JSON_BYTES) {
        void reader.cancel().catch(() => undefined);
        throw new Error("REQUEST_BODY_TOO_LARGE");
      }

      chunks.push(result.value);
    }
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }

    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new Error("REQUEST_BODY_REQUIRED");
  }

  try {
    const bytes = Buffer.concat(chunks);

    const text = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(bytes);

    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("INVALID_JSON_BODY");
  }
}
