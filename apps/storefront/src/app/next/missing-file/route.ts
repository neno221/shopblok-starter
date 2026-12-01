import type { NextRequest } from "next/server";
import { getRenderMarketMap } from "../../../lib/markets/cached-market-map";
import { cmsRedirect } from "../../../lib/markets/proxy-response";
import { resolve } from "../../../lib/markets/resolve";
import { compiledFor } from "../../../lib/redirects/match";
import { readRedirectList } from "../../../lib/redirects/read";

// D54 (T28): where `next.config.ts`'s `afterFiles` rewrite sends a root path that looks like a
// file (`/favicon.png`, `/wp-login.php`) and that no file or route serves (`?file=` names it).
// Without it such a path reaches `[market]` as a market named `wp-login.php`: a 404 page that
// renders the market layout, and in `next dev` a `Could not validate` error in the server log. A
// plain-text 404 is what a crawler or a browser asking for an icon needs. It sits under `/next`,
// which the proxy's matcher leaves alone. It sends the `Cache-Control` of Next's own 404 page, so
// no CDN keeps the 404 once a file or a redirect is added (measured on `next start`, SETUP.md
// "Root files (T28)").
//
// M7 D147 (T110, D82): a CMS redirect from such a path (`/catalog.pdf`) is answered here first, as
// the proxy answers one from any other path: the same list (`readRedirectList`, which
// `/next/redirects` serves the proxy), compiled the same way against the market map, for the
// market the path belongs to on this host (`resolve`), and the same response (`cmsRedirect`: the
// redirect's own code on a GET or HEAD, 308 or 307 otherwise, the query kept). The proxy's matcher
// stays narrow: it skips every file-like path, so this runs only for the ones nothing serves.

const notFoundHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
};

const OWN_PATH = "/next/missing-file";

/**
 * The request as the visitor sent it: the file's own path and query. `next start` hands a
 * rewritten route the visitor's URL (`/catalog.pdf?utm_source=print`, measured: the rewrite's
 * query is not in it); a host that hands it the rewritten one (`/next/missing-file?file=…`) has
 * the file's name in `?file=`, which the rewrite adds for that case, and the query without it.
 */
function originalUrl(request: NextRequest): URL | undefined {
  const { pathname, searchParams, origin } = request.nextUrl;
  const rewritten = pathname === OWN_PATH;
  const file = rewritten ? searchParams.get("file") : pathname.slice(1);
  if (file === null || file === "" || file.includes("/")) return undefined;
  const url = new URL(origin);
  url.pathname = `/${file}`;
  for (const [name, value] of searchParams)
    if (!rewritten || name !== "file") url.searchParams.append(name, value);
  return url;
}

/**
 * The CMS redirect for the request's file, or `undefined`. A read that fails (Payload down while
 * the list is cold) is no redirect, as the proxy's reader treats it (`proxy-redirects.ts`), so a
 * bot's probe still gets the plain 404 and never a 500 (PR 155 review, item 3).
 */
async function redirectFor(request: NextRequest): Promise<Response | undefined> {
  const nextUrl = originalUrl(request);
  if (nextUrl === undefined) return undefined;
  try {
    const map = await getRenderMarketMap();
    const resolution = resolve(nextUrl, request.headers.get("host") ?? "", map);
    if (resolution.kind !== "rewrite") return undefined;
    const list = await readRedirectList();
    const response = cmsRedirect(
      { method: request.method, nextUrl: nextUrl as NextRequest["nextUrl"] },
      resolution,
      map,
      compiledFor(list, map),
    );
    // M7 T118: on this host, a path. `next start` gives a route handler `http://localhost:<port>`
    // as its origin whatever host was asked (the proxy's own redirects are made relative by Next),
    // so an absolute address would send a visitor behind a reverse proxy there.
    const location = response?.headers.get("location");
    if (response !== undefined && location) {
      const target = new URL(location);
      if (target.origin === nextUrl.origin)
        response.headers.set("location", `${target.pathname}${target.search}${target.hash}`);
    }
    return response;
  } catch (error) {
    console.warn(
      `missing-file: no redirect looked up for ${nextUrl.pathname} (${error instanceof Error ? error.message : String(error)})`,
    );
    return undefined;
  }
}

async function answer(request: NextRequest, body: string | null): Promise<Response> {
  return (
    (await redirectFor(request)) ?? new Response(body, { status: 404, headers: notFoundHeaders })
  );
}

export function GET(request: NextRequest): Promise<Response> {
  return answer(request, "Not Found");
}

export function HEAD(request: NextRequest): Promise<Response> {
  return answer(request, null);
}
