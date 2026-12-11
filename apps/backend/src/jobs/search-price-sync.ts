import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import { refreshTransitionedPriceLists } from "../lib/search-price-sync";

/**
 * Every ten minutes (`LOG-17`): re-indexes products whose active price list crossed `starts_at`
 * or `ends_at` (which emits no Medusa event), matching `revalidate-catalog.ts`'s cadence so
 * search price filters and `on_sale_*` facets stay fresh without rebuilding the whole index.
 */
export default async function searchPriceSync(container: MedusaContainer) {
  try {
    await refreshTransitionedPriceLists(container);
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(
        `[Search] search-price-sync: ${error instanceof Error ? error.message : String(error)}`,
      );
  }
}

export const config = {
  name: "search-price-sync",
  schedule: "*/10 * * * *",
};
