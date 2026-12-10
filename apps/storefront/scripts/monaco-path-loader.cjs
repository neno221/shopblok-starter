// M9 T133 (D174, SEC-16): rewrites @payloadcms/ui's inlined `@monaco-editor/loader` CDN default
// to the self-hosted Monaco assets under `/admin-vendor/monaco/vs`, so `/admin` CSP drops
// `cdn.jsdelivr.net` completely without patching `pnpm-lock.yaml` or changing storefront client JS.
"use strict";

const MONACO_CDN_VS = "https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/min/vs";
const MONACO_VENDOR_VS = "/admin-vendor/monaco/vs";

/**
 * Turbopack / webpack loader: replaces Payload's pinned Monaco jsDelivr path with our same-origin
 * vendored directory. Pure string replace on the matched `@payloadcms/ui` client chunk.
 *
 * @param {string} source
 * @returns {string}
 */
module.exports = function monacoPathLoader(source) {
  if (typeof source !== "string" || !source.includes(MONACO_CDN_VS)) {
    return source;
  }
  return source.split(MONACO_CDN_VS).join(MONACO_VENDOR_VS);
};

module.exports.MONACO_CDN_VS = MONACO_CDN_VS;
module.exports.MONACO_VENDOR_VS = MONACO_VENDOR_VS;
