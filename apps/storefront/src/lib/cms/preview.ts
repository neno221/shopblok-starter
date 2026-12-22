import type { MarketMap } from "../markets/types";
import { safeRedirect } from "../safe-redirect";
import { buildPublicUrl } from "../markets/url";
import { ownDomainPreview, ownDomainPreviewPath } from "../markets/preview-market";
import { verifyPreviewToken } from "./preview-token";

/** What the preview routes need from the request's world, so a test can hand in fakes. */
export type PreviewDeps = {
  /** `PREVIEW_SECRET` (used as HKDF/HMAC signing key; never accepted raw in `?secret=`). */
  secret: string | undefined;
  /** Whether the request carries a Payload session of a `users` (staff) document. */
  staffSignedIn: (headers: Headers) => Promise<boolean>;
  marketMap: () => Promise<MarketMap>;
  draftMode: () => Promise<{ enable(): void; disable(): void }>;
  /** Clock override for deterministic expiry tests. */
  now?: () => number;
};

const redirectTo = (location: string, status: 303 | 307) =>
  new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store" } });

const refuse = (status: 400 | 401, message: string) =>
  new Response(message, { status, headers: { "Cache-Control": "no-store" } });

/**
 * `GET /next/preview?token=…` (D74; hardened M9 T133, SEC-18): Draft Mode for a staff member, then
 * a 307 to the signed path. In this order: the short-lived HMAC token bound to `{ path, exp }`
 * (401 on missing, invalid, expired, or raw `?secret=`), a Payload session of a `users` document
 * (401: an integration's key or no session; the token alone is not enough), the signed path (400
 * unless `safeRedirect` accepts it or it is an own-domain market's `/{key}/…` on this host, M7
 * D148, 3), and only then `enable()`.
 */
export async function previewResponse(request: Request, deps: PreviewDeps): Promise<Response> {
  const url = new URL(request.url);
  const claims = verifyPreviewToken(
    url.searchParams.get("token"),
    deps.secret,
    deps.now?.() ?? Date.now(),
  );
  if (claims === null) {
    return refuse(401, "Preview needs a valid preview token.");
  }
  const queryPath = url.searchParams.get("path");
  if (queryPath !== null && queryPath !== claims.path) {
    return refuse(401, "Preview token does not match path.");
  }
  if (!(await deps.staffSignedIn(request.headers))) {
    return refuse(401, "Sign in to the admin to preview.");
  }
  const target = claims.path;
  const map = await deps.marketMap();
  // A market on its own domain is previewed on this host at `/{key}/…` (M7 D148, 3).
  // bug audit 2026-12-19, M14: `request.url` is `localhost:<port>` under `next start` behind a proxy.
  const host = request.headers.get("host") ?? url.host;
  const path = safeRedirect(target, host, map) ?? ownDomainPreviewPath(target, host, map);
  if (path === null) return refuse(400, "Not a page of the shop.");
  (await deps.draftMode()).enable();
  return redirectTo(path, 307);
}

/** The `path` of a form post (the exit button) or of the query string. */
async function pathOf(request: Request): Promise<string | null> {
  const fromQuery = new URL(request.url).searchParams.get("path");
  if (fromQuery !== null) return fromQuery;
  const type = request.headers.get("content-type") ?? "";
  if (!type.includes("form")) return null;
  try {
    const value = (await request.formData()).get("path");
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

/**
 * `POST /next/exit-preview` (D74): Draft Mode off and a 303 to the published page, its path checked
 * by `safeRedirect` like the preview's (an own-domain market's preview path goes to that page on the
 * market's domain, M7 D148, 3); anything else goes to the primary market's home, so a
 * cross-site form cannot use the route as an open redirect. POST only: a link or an image cannot
 * turn preview off.
 */
export async function exitPreviewResponse(
  request: Request,
  deps: Pick<PreviewDeps, "marketMap" | "draftMode">,
): Promise<Response> {
  (await deps.draftMode()).disable();
  const target = await pathOf(request);
  // bug audit 2026-12-19, M14: the Host header, as above.
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const map = await deps.marketMap();
  const path = safeRedirect(target, host, map);
  if (path !== null) return redirectTo(path, 303);
  // An own-domain market's preview (M7 D148, 3): its published page, on its domain.
  const own = ownDomainPreviewPath(target, host, map);
  if (own !== null) {
    const url = new URL(own, request.url);
    const preview = ownDomainPreview(url.pathname, host, map);
    if (preview !== undefined) {
      const inside = `${preview.internalPath || "/"}${url.search}`;
      return redirectTo(buildPublicUrl(preview.market, inside, map), 303);
    }
  }
  return redirectTo("/", 303);
}
