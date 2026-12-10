// The URLs `proxy.test.ts` checks the proxy's matcher on, shared with `next-config.test.ts`, which
// checks that D54's root-file rewrite (T28) agrees with the matcher's file rule on the same URLs.

/** Storefront paths: the proxy runs on each. */
export const storefrontPaths = [
  "/",
  "/us",
  "/us/",
  "/ch/fr/store",
  "/store",
  "/products/shirt",
  "/el-cy", // an internal key: the proxy has to be the one to answer 404
  "/administrator", // starts like /admin, is a storefront path
  "/apis",
  "/nextstep",
  "/monitoringx", // starts like /monitoring, is a storefront path
  "/ingestion", // starts like /ingest, is a storefront path
  "/design-systems", // starts like /design-system, is a storefront path
  "/design-system-2/en",
  "/_not-found",
  "/cy/store?page=2",
  "/products/1.5l-bottle", // a dot in a slug is not a file
  "/ch/fr/store/size-8.5",
  "/size-8.5", // the same at the root: a market path, not a file (D54)
  "/cy/evil.example/x", // the dot is not in the last segment
  "/us.rsc", // M9 T133 (SEC-12): RSC payloads pass through proxy for market-key 404 & CSP
  "/en-us.rsc",
  "/us/account/wishlist.rsc",
  "/en-us/account/wishlist.rsc",
  "/us/cart.segments/_tree.segment.rsc",
];

/**
 * The design-system pages (D33): the proxy runs on them since M7's T111, for the staff gate on a
 * deployment (D148, 4), and passes them on untouched elsewhere.
 */
export const designSystemPaths = [
  "/design-system",
  "/design-system/en",
  "/design-system/el/foundations/colors",
  "/design-system/de/frame/atoms/button",
  // Next's transport forms of the same pages, which the first matcher entry's file rule would
  // leave out (PR 152 review, item 1; M9 T133 SEC-12): the RSC payload and a prefetch segment.
  "/design-system.rsc",
  "/design-system.RSC",
  "/design-system/en.rsc",
  "/design-system/de/frame/atoms/button.rsc",
  "/design-system/en.segments/_tree.segment.rsc",
  "/design-system.segments/_index.segment.rsc",
];

/**
 * Paths the proxy leaves alone: Payload's, `/admin-vendor` (D174), `/next`, Sentry's tunnel
 * (`/monitoring`, T96), PostHog's (`/ingest`, T97), Next's and Vercel's, and files.
 */
export const pathsLeftAlone = [
  "/admin",
  "/admin/collections/pages",
  "/admin/login",
  "/admin-vendor/monaco/vs/loader.js",
  "/admin-vendor/monaco/vs",
  "/api",
  "/api/pages",
  "/api/users/login", // a Payload path beside first-register, which the proxy does see (M7 D136)
  "/admin/create-first-user/x",
  "/next/preview",
  "/next/exit-preview",
  "/monitoring", // Sentry's tunnel (T96)
  "/ingest", // PostHog's way in (M6 D124, T97)
  "/ingest/", // PostHog's paths keep their slash (T97): no redirect before the rewrite
  "/ingest/e/",
  "/ingest/flags/?v=2",
  "/ingest/batch/",
  "/ingest/static/array.js",
  "/_next/static/chunks/main.js",
  "/_next/image",
  "/_next/data/build/index.json",
  "/_vercel/insights/script.js",
  "/_vercel/insights/view", // no dot: only the /_vercel/ rule leaves it alone
  "/_vercel/speed-insights/vitals",
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
  "/wp-login.php",
  "/us/robots.txt", // a file in a market: the page behind `[market]` decides (D54)
  "/images/logo.png",
  "/images/logo.min.js",
  "/.well-known/security.txt",
  "/.well-known/apple-app-site-association", // no extension: only the /.well-known/ rule
  "/cy/evil.example", // the last segment is a file name to the matcher
];

/**
 * Paths that end in a slash, outside the storefront's too (T97): the proxy runs on each and answers
 * the trailing-slash redirect Next no longer makes (`skipTrailingSlashRedirect`), so they lose the
 * slash as before. PostHog's `/ingest/…` is in `pathsLeftAlone`.
 */
export const slashRedirects: readonly [string, string][] = [
  ["/us/", "/us"],
  ["/ch/fr/store/?page=2", "/ch/fr/store?page=2"],
  ["/admin/", "/admin"],
  ["/admin/collections/pages/", "/admin/collections/pages"],
  ["/api/pages/", "/api/pages"],
  ["/design-system/", "/design-system"],
  ["/monitoring/", "/monitoring"],
  ["/ingestion/", "/ingestion"],
  ["/products/shirt//", "/products/shirt"],
  // Never to another host (PR 138 review): the leading slashes collapse to one.
  ["//evil.example/", "/evil.example"],
  ["///evil.example/path/", "/evil.example/path"],
  ["/\\evil.example/", "/evil.example"],
];

/** Payload's first-user form and endpoint (M7 D136, 6): the proxy runs on them, and only them. */
export const firstUserPaths = ["/admin/create-first-user", "/api/users/first-register"];
