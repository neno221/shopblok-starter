import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import { triggerDriftCatchup } from "../lib/search-price-sync";

/**
 * Every six hours (`LOG-17`): triggers a zero-downtime swap reindex of the product search index
 * when it is ready, healing silent drift from workflows that emit no event
 * (`linkProductsToSalesChannelWorkflow`, `batchLinkProductsToCategoryWorkflow`, direct
 * `upsertVariantPricesWorkflow`) or missed events. Never throws.
 */
export default async function searchDriftCatchup(container: MedusaContainer) {
  try {
    await triggerDriftCatchup(container);
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(
        `[Search] search-drift-catchup: ${error instanceof Error ? error.message : String(error)}`,
      );
  }
}

export const config = {
  name: "search-drift-catchup",
  schedule: "15 */6 * * *",
};
