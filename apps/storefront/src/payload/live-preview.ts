import type { LivePreviewConfig, Payload } from "payload";
import { MAX_PAGE_DEPTH, pageIdOf, pagePath } from "../lib/cms/page-path";
import { signPreviewToken } from "../lib/cms/preview-token";
import { ownDomainPreviewTarget } from "../lib/markets/preview-market";
import { CMS_PATHS } from "../lib/cms/paths";
import { rawEnv as env } from "../lib/env-shared";
import { listMarkets, primaryCountryCode } from "../lib/markets/market";
import type { Market, MarketMap } from "../lib/markets/types";
import { buildPublicUrl } from "../lib/markets/url";
import { siteOrigin } from "../lib/site-origin";
import { marketMapOrUndefined } from "./market-map";

/** D74's three frames: a phone, a tablet and a laptop. */
export const LIVE_PREVIEW_BREAKPOINTS = [
  { name: "mobile", label: "Mobile", width: 375, height: 667 },
  { name: "tablet", label: "Tablet", width: 768, height: 1024 },
  { name: "desktop", label: "Desktop", width: 1440, height: 900 },
];

/**
 * The market an editor previews a language in (D74): the primary country if it speaks it, else
 * the first open country that does, the countries served on the site's own host first.
 *
 * **A country with its own domain** (M7 D148, 3; T111) is previewed too, but on the admin's host:
 * `/next/preview` needs the editor's Payload session, whose cookie belongs to the admin's host, so
 * on the country's domain the request would carry none (T59's known limit). It comes after the
 * countries on the site's host, so a language they speak keeps its preview there.
 */
export function previewMarket(map: MarketMap, language: string): Market | undefined {
  const speaking = listMarkets(map).filter((market) => market.language === language);
  const here = speaking.filter((market) => market.domain === undefined);
  const isPrimary = (market: Market) => market.country === primaryCountryCode(map);
  // Among countries on their own domains too, the primary one first (PR 152 review, item 6).
  return here.find(isPrimary) ?? here[0] ?? speaking.find(isPrimary) ?? speaking[0];
}

/**
 * The live-preview frame's URL: `/next/preview` on the site's origin with a short-lived HMAC token
 * bound to `{ path, exp }` (M9 T133, SEC-18; never the raw `PREVIEW_SECRET` in the URL), pointing
 * to the page's public path in the market, or for a market on its own domain `/{key}{path}` on the
 * site's origin (`ownDomainPreviewTarget`; the proxy serves it to staff in Draft Mode only). `null`
 * (no live preview) without a market for the language (`previewMarket`) or without a secret.
 */
export function previewUrl(args: {
  map: MarketMap;
  language: string;
  path: string;
  serverURL: string;
  secret: string | undefined;
}): string | null {
  const { map, language, path, serverURL, secret } = args;
  const market = previewMarket(map, language);
  const trimmedSecret = secret?.trim() ?? "";
  if (market === undefined || trimmedSecret === "") return null;
  const target = new URL(
    market.domain === undefined
      ? buildPublicUrl(market, path, map)
      : ownDomainPreviewTarget(market, path),
    serverURL,
  );
  const url = new URL("/next/preview", serverURL);
  url.searchParams.set("token", signPreviewToken(target.pathname + target.search, trimmedSecret));
  return url.toString();
}

/** The page a content global is previewed on (T61): the market's home, which shows the shell's. */
const GLOBAL_PREVIEW_PATH = "/";

/**
 * Where the `templates` global is previewed (D101): the newest product's page, the one template
 * every shop has a page of; the home while the sync has written no product yet.
 */
export async function templatesPreviewPath(payload: Pick<Payload, "find">): Promise<string> {
  const { docs } = await payload.find({
    collection: "products",
    where: { deletedInMedusa: { not_equals: true } },
    sort: "-createdAt",
    limit: 1,
    depth: 0,
    select: { handle: true },
    pagination: false,
    overrideAccess: true,
  });
  const handle = (docs[0] as { handle?: unknown } | undefined)?.handle;
  return typeof handle === "string" && handle !== ""
    ? `/products/${encodeURIComponent(handle)}`
    : GLOBAL_PREVIEW_PATH;
}

/**
 * Whether `id` is the page the site settings name as the homepage, which lives at the market's home
 * (`/`, `/us`), not at its slug's (W7 review item 16).
 */
async function isHomepage(payload: Pick<Payload, "findGlobal">, id: unknown): Promise<boolean> {
  if (id === undefined || id === null) return false;
  const settings = (await payload.findGlobal({
    slug: "site-settings",
    depth: 0,
    select: { homepage: true },
    overrideAccess: true,
  })) as { homepage?: unknown } | null;
  const home = pageIdOf(settings?.homepage);
  return home !== null && String(home) === String(id);
}

/**
 * A page's address in the language being edited (D80): its parents' slugs and its own, each as
 * that language reads it, from the parents' latest versions, as the preview's Draft Mode reads
 * them. `null` while the page has no slug yet.
 */
export async function pagePreviewPath(
  payload: Pick<Payload, "findByID" | "findGlobal">,
  data: Record<string, unknown>,
  locale: string,
): Promise<string | null> {
  if (await isHomepage(payload, data["id"])) return "/";
  const slugs: unknown[] = [data["slug"]];
  const seen = new Set<unknown>([data["id"]]);
  let id = pageIdOf(data["parent"]);
  while (id !== null) {
    // The page and its parents, at most `MAX_PAGE_DEPTH` in all, as `pagePaths` counts them.
    if (seen.has(id) || seen.size >= MAX_PAGE_DEPTH) return null;
    seen.add(id);
    const doc = (await payload.findByID({
      collection: "pages",
      id,
      locale: locale as never,
      draft: true,
      depth: 0,
      select: { slug: true, parent: true },
      disableErrors: true,
      overrideAccess: true,
    })) as { slug?: unknown; parent?: unknown } | null;
    if (doc === null) return null;
    slugs.unshift(doc.slug);
    id = pageIdOf(doc.parent);
  }
  return pagePath(slugs);
}

/** `admin.livePreview.url`: the edited language's market, the document's path (D74). */
export const livePreviewUrl: NonNullable<LivePreviewConfig["url"]> = async ({
  collectionConfig,
  data,
  globalConfig,
  locale,
  req,
}) => {
  const slug = collectionConfig?.slug;
  const path =
    globalConfig?.slug === "templates"
      ? await templatesPreviewPath(req.payload)
      : globalConfig !== undefined
        ? GLOBAL_PREVIEW_PATH
        : slug === "pages"
          ? await pagePreviewPath(req.payload, data, locale.code)
          : slug === undefined
            ? null
            : (CMS_PATHS[slug]?.(data) ?? null);
  if (path === null) return null;
  // Medusa unreadable and no map held yet: no preview rather than an error in the admin.
  const map = await marketMapOrUndefined(req, "the live preview is off for now");
  if (map === undefined) return null;
  return previewUrl({
    map,
    language: locale.code,
    path,
    serverURL: siteOrigin(),
    secret: env.PREVIEW_SECRET,
  });
};
