import "server-only";
import { DEFAULT_SHOP_FEATURES, type ShopFeatures } from "../site";
import { CMS_FALLBACK_LOCALE, cmsOrNull, type CmsReader } from "./read";
import { featuresFrom, reviewsPolicyFrom, type ReviewsPolicyLink } from "./shell";
import { readSiteSettings } from "./site";

export { DEFAULT_SHOP_FEATURES, featuresFrom, reviewsPolicyFrom };
export type { ReviewsPolicyLink, ShopFeatures };

/** What a failed features read logs: every optional feature stays on (`SITE.features`). */
const FEATURES_DEFAULTS = "features: the shop features use their defaults";

/**
 * M8 D167: the shop's optional feature switches (`reviews`, `wishlist`, `compare`), read from
 * `site-settings` through the shared cached read (`global:site-settings:<locale>`). Without a
 * database (D73's stand-in) or before `site-settings` is saved, every switch is on.
 *
 * The switches are not localized and a publish revalidates every locale's tag, so callers outside
 * a market render (e.g. a route handler or server action) may omit `reader`.
 */
export async function features(
  reader: CmsReader = { market: { language: CMS_FALLBACK_LOCALE }, draft: false },
): Promise<ShopFeatures> {
  const global = await cmsOrNull(readSiteSettings(reader), FEATURES_DEFAULTS);
  return featuresFrom(global);
}
