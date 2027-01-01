// Shared rules for calls to other services, and for the bodies they send us.

/** No call to another service may hang a visitor's request. */
export const TIMEOUT_MS = 10_000;

/** Exponential backoff with jitter: the wait doubles each time and is randomised, so retries do not arrive in step. */
export const backoffMs = (attempt: number, baseMs = 500, maxMs = 30_000) => Math.round(Math.min(maxMs, baseMs * 2 ** attempt) * (0.5 + Math.random() / 2));

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * fetch with a time limit. With `retries`, it tries again after a network failure or a 502, 503 or 504.
 * Pass `retries` only for requests that are safe to repeat.
 */
export async function request(url: string, init: RequestInit = {}, retries = 0): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (attempt >= retries || ![502, 503, 504].includes(res.status)) return res;
    } catch (e) {
      if (attempt >= retries) throw e;
    }
    await sleep(backoffMs(attempt));
  }
}

/** A request body as text, or null when it is larger than we accept. Stops reading as soon as the limit is passed. */
export async function readCapped(req: Request, maxBytes = 100_000): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}
