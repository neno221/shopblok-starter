import defaultMarketsJson from "@shopblok/i18n/markets.json";
import type { MarketMap } from "./types";

/**
 * The seeded default market map, re-exported from `@shopblok/medusa-markets` (compiled CommonJS)
 * so the backend's `seed-markets.ts` and tests read it with zero dependency on `@shopblok/fixtures`
 * (M9 T139 ARCH-02).
 */
export const DEFAULT_MARKET_MAP: MarketMap = defaultMarketsJson as MarketMap;
