import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { env } from "../lib/env";
import { getRenderMarketMap } from "../lib/markets/cached-market-map";
import { siteBase } from "../lib/seo/product";
import { CLOSED_ROBOTS, marketsOnHost, openRobots, robotsOpen } from "../lib/seo/robots";
import { sitemapIds } from "../lib/seo/sitemap-data";

// M7 D147 (T110): `robots.txt` (SPEC §12). It reads the request's host first, so it is answered per
// request (a short file, read rarely) and never frozen at build: the server's `DEPLOY_ENV` and the
// host decide, not the build's. Closed (`Disallow: /`) unless `DEPLOY_ENV=production` (`robotsOpen`,
// D133's order); there, the `Disallow` lines and the sitemaps of the markets served on the host, so
// a market on its own domain lists its sitemap on that domain alone. A route without a dynamic
// segment wins over `next.config.ts`'s `afterFiles` rewrite, so `/robots.txt` is no longer the plain
// 404 of `/next/missing-file` (T28).
export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host") ?? "";
  if (!robotsOpen(env)) return CLOSED_ROBOTS;
  const map = await getRenderMarketMap();
  const hostMarkets = marketsOnHost(map, host);
  if (hostMarkets.length === 0) return CLOSED_ROBOTS;
  // The `Disallow` lines without the sitemaps rather than an error (PR 155 review, item 2).
  const sitemaps = await sitemapIds(map, hostMarkets).catch((error: unknown) => {
    console.warn(
      `robots.txt: no sitemaps listed (${error instanceof Error ? error.message : String(error)})`,
    );
    return {};
  });
  return openRobots({ host, map, base: siteBase(), sitemaps });
}
