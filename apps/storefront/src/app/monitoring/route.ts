import { connection } from "next/server";
import { readCappedBytes } from "../../lib/security/read-capped";
import { checkRouteLimit } from "../../lib/security/route-limit";

// The browser's Sentry tunnel (M6 D125, T96; hardened M9 T133 SEC-06): the browser posts its
// envelopes to the site's own `/monitoring`, which throttles per IP, enforces a 512 KB cap and
// read timeout, strips cookies/extra headers, and forwards only the body to the DSN's Sentry
// (`@sentry/nextjs/tunnel`'s handler, which refuses another DSN). The SDK's `tunnelRoute` option
// would rewrite to Sentry's host with every request header, cookies included, and is not used. The
// proxy's matcher skips this path. Without a DSN at build the route is a 404 and loads nothing.

const MAX_MONITORING_BODY_BYTES = 512 * 1024;
const MONITORING_READ_TIMEOUT_MS = 5_000;

const plain = (status: number, text: string) =>
  new Response(text, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });

export async function POST(request: Request): Promise<Response> {
  await connection();
  // The literal first: a build without a DSN drops the import below with it.
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return plain(404, "Not Found");
  const limited = checkRouteLimit("monitoring", request);
  if (limited !== null) return limited;

  const read = await readCappedBytes(
    request,
    MAX_MONITORING_BODY_BYTES,
    MONITORING_READ_TIMEOUT_MS,
  );
  if (!read.ok) {
    if (read.reason === "too-large") return plain(413, "Payload Too Large");
    if (read.reason === "timeout") return plain(408, "Request Timeout");
    return plain(400, "Bad Request");
  }

  // Forward only the validated envelope body with an explicit `content-length` (`@sentry/core`'s
  // `forwardEnvelope` returns 411 without it) and no visitor cookies or auth headers.
  const headers = new Headers({ "content-length": String(read.body.byteLength) });
  const contentType = request.headers.get("content-type");
  if (contentType !== null) headers.set("content-type", contentType);
  const forwarded = new Request(request.url, {
    method: "POST",
    headers,
    body: read.body,
  });

  const { createSentryTunnelRoute } = await import("@sentry/nextjs/tunnel");
  return createSentryTunnelRoute({
    allowedDsns: [process.env.NEXT_PUBLIC_SENTRY_DSN.trim()],
  }).POST(forwarded);
}
