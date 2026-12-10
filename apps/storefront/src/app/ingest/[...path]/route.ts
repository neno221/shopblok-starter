import { connection } from "next/server";
import {
  INGEST_LIMIT_PER_MINUTE,
  MAX_INGEST_BODY_BYTES,
  UPSTREAM_TIMEOUT_MS,
  classifyIngestPath,
  clientResponseHeaders,
  resolvePosthogOrigins,
  upstreamRequestHeaders,
  type IngestPathKind,
} from "../../../lib/analytics/ingest-proxy";
import { visitorAddress } from "../../../lib/security/client-signature";
import { memoryLimit } from "../../../lib/security/rate-limit";

// M9 T130 (SEC-01): cookie-stripping PostHog proxy replacing `next.config.ts`'s `beforeFiles`
// rewrite, which forwarded every `Path=/` cookie (`_medusa_jwt`, `_shopblok_express_cart`, etc.)
// to PostHog's origin. Mirrors `/monitoring` (`app/monitoring/route.ts`).

const perAddress = memoryLimit(INGEST_LIMIT_PER_MINUTE, 60_000);
const NULL_BODY_STATUS = new Set([204, 205, 304]);

const plain = (status: number, text: string, extraHeaders?: Record<string, string>) =>
  new Response(text, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
      ...extraHeaders,
    },
  });

type BodyResult = { ok: true; body: Uint8Array<ArrayBuffer> } | { ok: false; response: Response };

async function readCappedBody(request: Request, limit: number): Promise<BodyResult> {
  const declaredRaw = request.headers.get("content-length");
  if (declaredRaw !== null) {
    const trimmed = declaredRaw.trim();
    if (!/^\d+$/.test(trimmed)) return { ok: false, response: plain(400, "Bad Request") };
    if (Number(trimmed) > limit) return { ok: false, response: plain(413, "Payload Too Large") };
  }
  if (request.body === null) return { ok: true, body: new Uint8Array(0) };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const deadline = Date.now() + UPSTREAM_TIMEOUT_MS;

  try {
    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, response: plain(408, "Request Timeout") };
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("read-timeout")), remaining);
        }),
      ]).finally(() => {
        if (timer !== undefined) clearTimeout(timer);
      });
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, response: plain(413, "Payload Too Large") };
      }
      chunks.push(chunk.value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (error instanceof Error && error.message === "read-timeout") {
      return { ok: false, response: plain(408, "Request Timeout") };
    }
    return { ok: false, response: plain(400, "Bad Request") };
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, body };
}

async function handleIngest(request: Request, expectedKind: IngestPathKind): Promise<Response> {
  await connection();
  if (!(process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "").trim()) {
    return plain(404, "Not Found");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(request.url);
  } catch {
    return plain(400, "Bad Request");
  }

  const kind = classifyIngestPath(parsedUrl.pathname);
  if (kind === undefined) return plain(404, "Not Found");
  if (kind !== expectedKind) {
    return plain(405, "Method Not Allowed", { Allow: kind === "post" ? "POST" : "GET" });
  }

  const origins = resolvePosthogOrigins({
    ...process.env,
    NEXT_PUBLIC_POSTHOG_HOST:
      process.env["NEXT_PUBLIC_POSTHOG_HOST"] ?? process.env.NEXT_PUBLIC_POSTHOG_HOST,
  });
  if (origins === undefined) {
    console.warn("ingest: NEXT_PUBLIC_POSTHOG_HOST is not an allowed PostHog origin");
    return plain(500, "Internal Server Error");
  }

  if (!perAddress.hit(visitorAddress(request.headers))) {
    return plain(429, "Too Many Requests", { "Retry-After": "60" });
  }

  let body: Uint8Array<ArrayBuffer> | undefined;
  if (kind === "post") {
    const read = await readCappedBody(request, MAX_INGEST_BODY_BYTES);
    if (!read.ok) return read.response;
    body = read.body;
  }

  const origin = kind === "static" ? origins.assets : origins.ingest;
  const subpath = parsedUrl.pathname.slice("/ingest".length);
  const target = new URL(`${subpath}${parsedUrl.search}`, origin);
  if (target.origin !== origin) return plain(400, "Bad Request");

  let upstream: Response;
  try {
    upstream = await fetch(target.href, {
      method: request.method,
      headers: upstreamRequestHeaders(request.headers, kind),
      ...(body !== undefined ? { body } : {}),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      redirect: "manual",
      cache: "no-store",
    });
  } catch (error) {
    const timedOut =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return plain(timedOut ? 504 : 502, timedOut ? "Gateway Timeout" : "Bad Gateway");
  }

  if (upstream.status >= 300 && upstream.status < 400 && upstream.status !== 304) {
    await upstream.body?.cancel().catch(() => undefined);
    return plain(502, "Bad Gateway");
  }

  const responseBody = NULL_BODY_STATUS.has(upstream.status) ? null : upstream.body;
  if (responseBody === null && upstream.body !== null) {
    await upstream.body.cancel().catch(() => undefined);
  }
  return new Response(responseBody, {
    status: upstream.status,
    headers: clientResponseHeaders(upstream.headers, kind),
  });
}

export function GET(request: Request): Promise<Response> {
  return handleIngest(request, "static");
}

export function POST(request: Request): Promise<Response> {
  return handleIngest(request, "post");
}
