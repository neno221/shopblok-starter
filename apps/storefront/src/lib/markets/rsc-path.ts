// M9 T133 (SEC-12): Next's RSC transport suffixes (`.rsc`, `.segments/…`) ride on the same URLs as
// the pages they belong to (`/us.rsc`, `/en-us/account/wishlist.rsc`,
// `/us/cart.segments/_tree.segment.rsc`). Strip them before matching market keys, preview prefixes,
// first-user paths, or nonce routes, and re-attach them on rewrites so Next still receives the
// transport path it expects. Pure, no imports: safe for the proxy bundle.

const RSC_SEGMENTS = /^(.*?)(\.segments\/.+)$/i;
const RSC_SUFFIX = /^(.*?)(\.rsc)$/i;

/** Splits a Next RSC transport suffix (`.rsc` or `.segments/…`) off `pathname`. */
export function splitRscSuffix(pathname: string): { path: string; suffix: string } {
  const seg = RSC_SEGMENTS.exec(pathname);
  if (seg !== null) {
    return { path: seg[1] || "/", suffix: seg[2] ?? "" };
  }
  const rsc = RSC_SUFFIX.exec(pathname);
  if (rsc !== null) {
    return { path: rsc[1] || "/", suffix: rsc[2] ?? "" };
  }
  return { path: pathname, suffix: "" };
}

/** `pathname` with any `.rsc` or `.segments/…` transport suffix removed. */
export function stripRscSuffix(pathname: string): string {
  return splitRscSuffix(pathname).path;
}
