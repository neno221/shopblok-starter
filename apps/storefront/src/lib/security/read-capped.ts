// M9 T133 (SEC-17, GAP-04): shared streaming request-body reader enforcing both a strict byte
// limit (checking `Content-Length` upfront and counting streamed bytes) and a total read deadline
// (preventing slow-POST resource exhaustion). Shared by `/next/csp-report`, `/api/revalidate`,
// `/monitoring`, and `/ingest/[...path]`.

export type ReadCappedResult<T> =
  | { readonly ok: true; readonly body: T }
  | { readonly ok: false; readonly reason: "bad-length" | "too-large" | "timeout" | "read-error" };

const CONTENT_LENGTH_RE = /^\d+$/;
const TIMEOUT_SENTINEL = Symbol("read-capped-timeout");

/**
 * Reads `request.body` as a bounded `Uint8Array<ArrayBuffer>` with a total deadline of `timeoutMs`.
 * Rejects malformed `Content-Length` headers (`"bad-length"`), declared or streamed sizes over
 * `limit` bytes (`"too-large"`), and slow streams exceeding `timeoutMs` (`"timeout"`).
 */
export async function readCappedBytes(
  request: Request,
  limit: number,
  timeoutMs: number,
): Promise<ReadCappedResult<Uint8Array<ArrayBuffer>>> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader !== null) {
    const trimmed = lengthHeader.trim();
    if (!CONTENT_LENGTH_RE.test(trimmed)) return { ok: false, reason: "bad-length" };
    const declared = Number(trimmed);
    if (!Number.isSafeInteger(declared)) return { ok: false, reason: "bad-length" };
    if (declared > limit) return { ok: false, reason: "too-large" };
  }
  if (request.body === null) {
    return { ok: true, body: new Uint8Array(new ArrayBuffer(0)) };
  }

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  const deadline = new Promise<typeof TIMEOUT_SENTINEL>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve(TIMEOUT_SENTINEL);
    }, timeoutMs);
  });

  try {
    reader = request.body.getReader();
    for (;;) {
      const next = await Promise.race([reader.read(), deadline]);
      if (next === TIMEOUT_SENTINEL) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "timeout" };
      }
      if (next.done) break;
      total += next.value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too-large" };
      }
      chunks.push(next.value);
    }
  } catch {
    await reader?.cancel().catch(() => undefined);
    return { ok: false, reason: timedOut ? "timeout" : "read-error" };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, body: out };
}

/** Reads `request.body` as a bounded UTF-8 string with a total deadline of `timeoutMs`. */
export async function readCappedText(
  request: Request,
  limit: number,
  timeoutMs: number,
): Promise<ReadCappedResult<string>> {
  const bytes = await readCappedBytes(request, limit, timeoutMs);
  if (!bytes.ok) return bytes;
  return { ok: true, body: new TextDecoder().decode(bytes.body) };
}
