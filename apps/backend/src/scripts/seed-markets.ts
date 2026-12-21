/**
 * Seeds what the storefront's markets need (M0 plan, T07 and D7). Runs in every
 * environment, development and production, so it creates no demo data.
 *
 *   pnpm --filter @shopblok/backend exec medusa exec ./src/scripts/seed-markets.ts
 *
 * Idempotent: each entity is looked up first and only created when it is
 * missing, so a second run makes no change. The exception is the store's
 * currencies, which are set to exactly the list in `src/config/markets.ts`
 * (anything else on the store is removed); its locales are only added to
 * (D76: one added in Medusa Admin stays). A renamed
 * region is still found by the countries it holds, and the stock location by
 * its fulfilment set. It writes through core-flows workflows only. Needs the
 * database up, and Redis when `REDIS_URL` is set.
 *
 * Medusa itself creates the store, the default sales channel and a publishable
 * key linked to it each time the app boots, so a script always finds them.
 * This seed completes them: the store is named "Shopbloks Starter" (only while
 * it still has Medusa's default name, so an admin's rename survives), and gets
 * its currencies and the locales of D8. It then adds the regions with a tax
 * region per country, and fulfilment: a stock location with one fulfilment set,
 * one service zone per region and a "Standard" shipping option in each, priced
 * in the region's currency, with a free "Return" option beside it, and the
 * store's return reasons (T53). The currencies, regions and locales come from
 * `src/config/markets.ts`, which explains how to open another market. Last, it fills the markets
 * plugin's module from `@shopblok/i18n/markets.json` (via `@shopblok/medusa-markets/lib/default-markets`:
 * open countries, languages, time zones) only while the module has no row, and, while it has no
 * primary country, sets that, the fallback market and the store's default region through the
 * plugin's `saveMarketSettingsWorkflow`.
 */
import type { ExecArgs, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createLinksWorkflow,
  createLocationFulfillmentSetWorkflow,
  createRegionsWorkflow,
  createReturnReasonsWorkflow,
  createSalesChannelsWorkflow,
  createServiceZonesWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows";

import type { MarketMap } from "@shopblok/i18n/markets" with { "resolution-mode": "import" };
import { isOpen } from "@shopblok/medusa-markets/lib/checks";
import { DEFAULT_MARKET_MAP } from "@shopblok/medusa-markets/lib/default-markets";
import { loadState } from "@shopblok/medusa-markets/lib/state";
import { saveMarketSettingsWorkflow } from "@shopblok/medusa-markets/workflows";

import {
  DEFAULT_SHIPPING_PROFILE_TYPE,
  FULFILLMENT_PROVIDER_ID,
  FULFILLMENT_SET_NAME,
  MARKET_REGIONS,
  MEDUSA_DEFAULT_STORE_NAME,
  type MarketRegion,
  PAYMENT_PROVIDER_ID,
  PUBLISHABLE_KEY_TITLE,
  RETURN_OPTION_NAME,
  RETURN_OPTION_TYPE_CODE,
  RETURN_REASONS,
  SALES_CHANNEL_NAME,
  SHIPPING_OPTION_NAME,
  SHIPPING_OPTION_TYPE_CODE,
  STOCK_LOCATION_ADDRESS,
  STOCK_LOCATION_NAME,
  STORE_NAME,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LOCALES,
  TAX_PROVIDER_ID,
} from "./lib/markets";
import {
  countryDrift,
  findRegion,
  missingBy,
  required,
  storeDrift,
  storeLocales,
  storeName,
} from "./lib/plan";

/** The parts of a publishable key this script reads. */
type KeyRow = { id: string; sales_channels?: ({ id: string } | null)[] | null };

export default async function seedMarkets({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);

  // ---- Store: Medusa's default one, completed -------------------------------

  const { data: stores } = await query.graph({
    entity: "store",
    fields: [
      "id",
      "name",
      "default_sales_channel_id",
      "supported_currencies.currency_code",
      "supported_currencies.is_default",
      "supported_locales.locale_code",
    ],
    pagination: { take: 1 },
  });
  const store = stores[0];

  if (!store) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No store found. Medusa creates the default store each time the app boots, so this means the database has no tables: run `medusa db:migrate` first.",
    );
  }

  // ---- Sales channel: the store's default -----------------------------------

  const { data: channels } = await query.graph({
    entity: "sales_channel",
    fields: ["id", "name"],
    filters: store.default_sales_channel_id
      ? { id: store.default_sales_channel_id }
      : { name: SALES_CHANNEL_NAME },
  });
  let channel: { id: string; name: string } | undefined = channels[0];

  if (channel) {
    logger.info(`Sales channel "${channel.name}" exists (${channel.id})`);
  } else {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: {
        salesChannelsData: [
          {
            name: SALES_CHANNEL_NAME,
            description: "The storefront's sales channel",
          },
        ],
      },
    });

    channel = { id: result[0].id, name: result[0].name };
    logger.info(`Created sales channel "${SALES_CHANNEL_NAME}" (${channel.id})`);
  }

  const storeTarget = {
    name: storeName(store.name, STORE_NAME, MEDUSA_DEFAULT_STORE_NAME),
    default_sales_channel_id: channel.id,
    supported_currencies: SUPPORTED_CURRENCIES.map((c) => ({ ...c })),
    // Added, never removed (D76): a locale added in Medusa Admin stays.
    supported_locales: storeLocales(store.supported_locales, SUPPORTED_LOCALES).map(
      (locale_code) => ({ locale_code }),
    ),
  };
  const drift = storeDrift(store, storeTarget);

  if (drift.length) {
    await updateStoresWorkflow(container).run({
      input: { selector: { id: store.id }, update: storeTarget },
    });
    logger.info(`Updated store ${store.id}: ${drift.join(", ")}`);
  } else {
    logger.info(`Store ${store.id} is up to date`);
  }

  // ---- Publishable key, linked to the sales channel -------------------------

  const { data: keys } = await query.graph({
    entity: "api_key",
    fields: ["id", "title", "revoked_at", "sales_channels.id"],
    filters: { type: "publishable", title: PUBLISHABLE_KEY_TITLE },
  });
  let key: KeyRow | undefined = keys.find((k) => !k.revoked_at);

  if (key) {
    logger.info(`Publishable key "${PUBLISHABLE_KEY_TITLE}" exists (${key.id})`);
  } else {
    const { result } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [
          {
            title: PUBLISHABLE_KEY_TITLE,
            type: "publishable",
            created_by: "seed-markets",
          },
        ],
      },
    });

    key = { id: result[0].id, sales_channels: [] };
    logger.info(`Created publishable key "${PUBLISHABLE_KEY_TITLE}" (${key.id})`);
  }

  if (!(key.sales_channels ?? []).some((c) => c?.id === channel.id)) {
    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: { id: key.id, add: [channel.id] },
    });
    logger.info(`Linked key ${key.id} to "${channel.name}"`);
  }

  // ---- Regions and a tax region per country ---------------------------------

  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "name", "currency_code", "countries.iso_2"],
  });

  const newRegions: MarketRegion[] = [];

  for (const wanted of MARKET_REGIONS) {
    // Found by its name, or by a country it holds (an admin may have renamed
    // it, and a country can't be in two regions).
    const found = findRegion(regions, wanted);

    if (!found) {
      newRegions.push(wanted);
      continue;
    }

    const drift = countryDrift(
      (found.countries ?? []).flatMap((c) => (c?.iso_2 ? [c.iso_2] : [])),
      wanted.countries,
    );

    if (
      found.name !== wanted.name ||
      found.currency_code !== wanted.currency_code ||
      drift.missing.length ||
      drift.extra.length
    ) {
      logger.warn(
        `Region "${wanted.name}" differs from the seed (found as "${found.name}", currency ${found.currency_code}, ` +
          `missing countries [${drift.missing}], extra [${drift.extra}]). Left as it is.`,
      );
    }
  }

  if (newRegions.length) {
    await createRegionsWorkflow(container).run({
      input: {
        regions: newRegions.map((r) => ({
          name: r.name,
          currency_code: r.currency_code,
          countries: r.countries,
          payment_providers: [PAYMENT_PROVIDER_ID],
        })),
      },
    });
    logger.info(`Created regions: ${newRegions.map((r) => r.name).join(", ")}`);
  } else {
    logger.info(`All ${MARKET_REGIONS.length} regions exist`);
  }

  const { data: taxRegions } = await query.graph({
    entity: "tax_region",
    fields: ["id", "country_code"],
    filters: { parent_id: null },
  });
  const newTaxCountries = missingBy(
    MARKET_REGIONS.flatMap((r) => r.countries),
    taxRegions.map((t) => t.country_code ?? ""),
    (country) => country,
  );

  if (newTaxCountries.length) {
    await createTaxRegionsWorkflow(container).run({
      input: newTaxCountries.map((country_code) => ({
        country_code,
        provider_id: TAX_PROVIDER_ID,
      })),
    });
    logger.info(`Created tax regions: ${newTaxCountries.join(", ")}`);
  } else {
    logger.info("All tax regions exist");
  }

  // ---- Fulfilment: stock location, one service zone and option per region ---

  const { data: profiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
    filters: { type: DEFAULT_SHIPPING_PROFILE_TYPE },
  });

  if (!profiles[0]) {
    // Created by one of Medusa's own migration scripts (`db:migrate`).
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No default shipping profile found. Run `medusa db:migrate` first.",
    );
  }

  const locationFields = [
    "id",
    "name",
    "fulfillment_providers.id",
    "sales_channels.id",
    "fulfillment_sets.id",
    "fulfillment_sets.name",
    "fulfillment_sets.service_zones.id",
    "fulfillment_sets.service_zones.name",
  ];
  // The location that holds the seed's fulfilment set (its name is unique), else
  // the one with the seed's name, so renaming the warehouse in the admin doesn't
  // make the next run create a second one and then fail on the set's name.
  const isSeedSet = (set?: { name?: string } | null) => set?.name === FULFILLMENT_SET_NAME;
  const loadLocation = async () => {
    const { data } = await query.graph({
      entity: "stock_location",
      fields: locationFields,
    });

    return (
      data.find((l) => (l.fulfillment_sets ?? []).some(isSeedSet)) ??
      data.find((l) => l.name === STOCK_LOCATION_NAME)
    );
  };
  // The same lookup after a write, when the location must be there.
  const reloadLocation = async () =>
    required(await loadLocation(), `The stock location "${STOCK_LOCATION_NAME}"`);
  const reloadFulfillmentSet = async () =>
    required(
      ((await reloadLocation()).fulfillment_sets ?? []).find(isSeedSet),
      `The fulfilment set "${FULFILLMENT_SET_NAME}"`,
    );
  let location = await loadLocation();

  if (!location) {
    await createStockLocationsWorkflow(container).run({
      input: {
        locations: [{ name: STOCK_LOCATION_NAME, address: STOCK_LOCATION_ADDRESS }],
      },
    });
    location = await reloadLocation();
    logger.info(`Created stock location "${STOCK_LOCATION_NAME}" (${location.id})`);
  } else {
    logger.info(`Stock location "${location.name}" exists (${location.id})`);
  }

  if (!(location.fulfillment_providers ?? []).some((p) => p?.id === FULFILLMENT_PROVIDER_ID)) {
    await createLinksWorkflow(container).run({
      input: [
        {
          [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
          [Modules.FULFILLMENT]: {
            fulfillment_provider_id: FULFILLMENT_PROVIDER_ID,
          },
        },
      ],
    });
    logger.info(`Linked the stock location to ${FULFILLMENT_PROVIDER_ID}`);
  }

  if (!(location.sales_channels ?? []).some((c) => c?.id === channel.id)) {
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: location.id, add: [channel.id] },
    });
    logger.info(`Linked the stock location to "${channel.name}"`);
  }

  let fulfillmentSet = (location.fulfillment_sets ?? []).find(isSeedSet);

  if (!fulfillmentSet) {
    await createLocationFulfillmentSetWorkflow(container).run({
      input: {
        location_id: location.id,
        fulfillment_set_data: { name: FULFILLMENT_SET_NAME, type: "shipping" },
      },
    });
    fulfillmentSet = await reloadFulfillmentSet();
    logger.info(`Created fulfilment set "${FULFILLMENT_SET_NAME}"`);
  }

  const fulfillmentSetId = fulfillmentSet.id;
  const newZones = missingBy(
    MARKET_REGIONS,
    (fulfillmentSet.service_zones ?? []).flatMap((z) => (z?.name ? [z.name] : [])),
    (r) => r.name,
  );

  if (newZones.length) {
    await createServiceZonesWorkflow(container).run({
      input: {
        data: newZones.map((r) => ({
          name: r.name,
          fulfillment_set_id: fulfillmentSetId,
          geo_zones: r.countries.map((country_code) => ({
            type: "country" as const,
            country_code,
          })),
        })),
      },
    });
    logger.info(`Created service zones: ${newZones.map((r) => r.name).join(", ")}`);
    fulfillmentSet = await reloadFulfillmentSet();
  }

  const zones = fulfillmentSet.service_zones ?? [];
  const { data: options } = await query.graph({
    entity: "shipping_option",
    fields: ["id", "name", "service_zone_id", "type.code"],
    filters: { service_zone_id: zones.flatMap((z) => (z ? [z.id] : [])) },
  });
  // The seed's option is found by its name or by its type code, so an admin
  // renaming it doesn't make the next run add a second "Standard" to the zone.
  const zoneHasOption = new Set(
    options
      .filter((o) => o.name === SHIPPING_OPTION_NAME || o.type?.code === SHIPPING_OPTION_TYPE_CODE)
      .map((o) => o.service_zone_id),
  );
  const newOptions = MARKET_REGIONS.flatMap((region) => {
    const zone = zones.find((z) => z?.name === region.name);

    return zone && !zoneHasOption.has(zone.id) ? [{ region, zone }] : [];
  });

  if (newOptions.length) {
    await createShippingOptionsWorkflow(container).run({
      input: newOptions.map(({ region, zone }) => ({
        name: SHIPPING_OPTION_NAME,
        price_type: "flat" as const,
        provider_id: FULFILLMENT_PROVIDER_ID,
        service_zone_id: zone.id,
        shipping_profile_id: profiles[0].id,
        type: {
          label: "Standard",
          description: "Ships in 3 to 5 working days.",
          code: SHIPPING_OPTION_TYPE_CODE,
        },
        prices: [{ currency_code: region.currency_code, amount: region.standard_shipping }],
        rules: [
          { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
          { attribute: "is_return", value: "false", operator: "eq" as const },
        ],
      })),
    });
    logger.info(
      `Created "${SHIPPING_OPTION_NAME}" shipping options: ${newOptions.map((o) => o.region.name).join(", ")}`,
    );
  } else {
    logger.info(`All "${SHIPPING_OPTION_NAME}" shipping options exist`);
  }

  // ---- Returns (T53): a free return option per zone, and the reasons ----------

  const returnZones = new Set(
    options
      .filter((o) => o.name === RETURN_OPTION_NAME || o.type?.code === RETURN_OPTION_TYPE_CODE)
      .map((o) => o.service_zone_id),
  );
  const newReturns = MARKET_REGIONS.flatMap((region) => {
    const zone = zones.find((z) => z?.name === region.name);

    return zone && !returnZones.has(zone.id) ? [{ region, zone }] : [];
  });

  if (newReturns.length) {
    await createShippingOptionsWorkflow(container).run({
      input: newReturns.map(({ region, zone }) => ({
        name: RETURN_OPTION_NAME,
        price_type: "flat" as const,
        provider_id: FULFILLMENT_PROVIDER_ID,
        service_zone_id: zone.id,
        shipping_profile_id: profiles[0].id,
        type: {
          label: "Return",
          description: "Send items back free of charge.",
          code: RETURN_OPTION_TYPE_CODE,
        },
        prices: [{ currency_code: region.currency_code, amount: 0 }],
        rules: [
          { attribute: "enabled_in_store", value: "true", operator: "eq" as const },
          { attribute: "is_return", value: "true", operator: "eq" as const },
        ],
      })),
    });
    logger.info(
      `Created "${RETURN_OPTION_NAME}" options: ${newReturns.map((o) => o.region.name).join(", ")}`,
    );
  } else {
    logger.info(`All "${RETURN_OPTION_NAME}" options exist`);
  }

  const { data: reasons } = await query.graph({
    entity: "return_reason",
    fields: ["id", "value"],
    filters: { value: RETURN_REASONS.map((reason) => reason.value) },
  });
  const newReasons = missingBy(
    RETURN_REASONS,
    reasons.map((reason) => reason.value),
    (reason) => reason.value,
  );

  if (newReasons.length) {
    await createReturnReasonsWorkflow(container).run({
      input: { data: newReasons.map((reason) => ({ value: reason.value, label: reason.label })) },
    });
    logger.info(`Created return reasons: ${newReasons.map((r) => r.value).join(", ")}`);
  } else {
    logger.info("All return reasons exist");
  }

  // ---- The markets plugin's own rows (M4b, T73) ------------------------------

  await seedMarketsModule(container);

  logger.info("Markets are seeded.");
}

/** The parts of the plugin's `markets` module service that the seed calls. */
type MarketsModule = {
  isEmpty(): Promise<boolean>;
  saveMarkets(rows: { languages: unknown[]; countries: unknown[] }): Promise<unknown>;
  readSettings(): Promise<{ primary_country: string | null; fallback_market: string | null }>;
};

/**
 * Fills the `markets` module from `@shopblok/i18n/markets.json` (via
 * `@shopblok/medusa-markets/lib/default-markets`). The languages and countries are written only
 * while the module has no row at all, so a second run, and an admin's edits, are left alone, and
 * in one transaction (`saveMarkets`), so a failed run leaves none behind. Their `rank` is their
 * place in that default map, which keeps the map's order (the switcher and hreflang). Called last:
 * the countries are in the regions by now, and the store has the locales the languages map to.
 * They go through the service, not the save workflows, because the checks would refuse a first
 * save that names the primary country before the countries are open. The settings go through
 * `saveMarketSettingsWorkflow`, on any run that finds no primary country (a run that stopped
 * before this step), once the default one is open.
 */
async function seedMarketsModule(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const markets = container.resolve<MarketsModule>("markets");
  const map: MarketMap = DEFAULT_MARKET_MAP;

  if (await markets.isEmpty()) {
    await markets.saveMarkets({
      languages: map.languages.map((language, rank) => ({
        code: language.code,
        medusa_locale: language.medusaLocale,
        html_lang: language.htmlLang ?? null,
        rank,
      })),
      countries: map.countries.map((country, rank) => ({
        code: country.code,
        enabled: country.enabled,
        languages: country.languages,
        domain: country.domain ?? null,
        time_zone: country.timeZone ?? null,
        rank,
      })),
    });
    logger.info(
      `Seeded the markets module: ${map.countries.map((country) => country.code).join(", ")}`,
    );
  } else {
    logger.info("The markets module has rows already; its countries and languages are left alone");
  }

  const settings = await markets.readSettings();
  if (settings.primary_country !== null) return;

  // Only what the workflow's checks accept: an admin may have closed a default country since.
  const state = await loadState(container);
  if (!isOpen(state, map.primaryCountry)) {
    logger.info(`"${map.primaryCountry}" is not open; no primary country is set`);
    return;
  }
  const [language = "", country = ""] = map.fallbackMarket.split("-");
  const fallbackIsOpen =
    isOpen(state, country) &&
    state.countries.some((row) => row.code === country && row.languages.includes(language));
  // The primary country and the fallback market through the plugin's workflow: it writes the
  // settings row and sets the store's `default_region_id` to the primary country's region (D91)
  // with the plugin's own rule.
  await saveMarketSettingsWorkflow(container).run({
    input: {
      primary_country: map.primaryCountry,
      ...(settings.fallback_market === null && fallbackIsOpen
        ? { fallback_market: map.fallbackMarket }
        : {}),
    },
  });
  logger.info(`Set the primary country: ${map.primaryCountry}`);
}
