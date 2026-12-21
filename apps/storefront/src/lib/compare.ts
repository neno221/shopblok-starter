import "server-only";
import { formatMessage, formatNumber, type Messages } from "@shopblok/i18n";
import type { ComparePage, CompareProduct, RatingOverview } from "@shopblok/registry/contracts";
import {
  comparisonFrom,
  readComparisonTemplate,
  type ComparisonTemplateConfig,
} from "./cms/templates";
import type { MarketContext } from "./market-context";
import { readProductMetadata, readProductsByIds, type ProductDto } from "./medusa/products";
import { readProductRatings } from "./medusa/reviews";
import { MAX_COMPARE } from "./compare-limit";
import { toImages, toPriceSummary } from "./view-models/product";

const COMPARE_ID_PATTERN = /^prod_[A-Za-z0-9]+$/;

/**
 * Parses and validates `?ids=prod_1,prod_2` (or repeated `?ids=...`) strictly against Medusa's
 * product-id shape, deduplicated in order and capped at `MAX_COMPARE` (4).
 */
export function parseCompareIds(raw: string | string[] | undefined): string[] {
  if (raw === undefined) return [];
  const tokens = (Array.isArray(raw) ? raw : [raw]).flatMap((entry) => entry.split(","));
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const token of tokens) {
    const id = token.trim();
    if (!COMPARE_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    valid.push(id);
    if (valid.length >= MAX_COMPARE) break;
  }
  return valid;
}

/** A product's options as comparison rows: one row per option title, values joined. */
export function optionRows(
  products: readonly ProductDto[],
): { label: string; values: (string | null)[] }[] {
  const titles: string[] = [];
  for (const product of products) {
    for (const option of product.options) {
      if (option.values.length > 0 && !titles.includes(option.title)) titles.push(option.title);
    }
  }
  return titles.map((title) => ({
    label: title,
    values: products.map((product) => {
      const option = product.options.find((each) => each.title === title);
      const values = option?.values.map((value) => value.value) ?? [];
      return values.length === 0 ? null : values.join(", ");
    }),
  }));
}

export function buildComparePage({
  context,
  messages,
  config,
  products,
  metadata,
  ratings = {},
  reviewsEnabled = false,
}: {
  context: Pick<MarketContext, "hrefs" | "market" | "url">;
  messages: Pick<Messages, "molecules" | "templates">;
  config: ComparisonTemplateConfig;
  products: readonly ProductDto[];
  metadata: Readonly<Record<string, Readonly<Record<string, string>>>>;
  ratings?: Readonly<Record<string, RatingOverview>>;
  reviewsEnabled?: boolean;
}): ComparePage {
  const title = messages.templates.compare.title;
  const storeHref = context.url("/store");
  const compareBase = context.url("/compare");

  const resolved = products.flatMap((product) => {
    const price = toPriceSummary(product.variants);
    if (price === null) return [];
    const priced = product.variants.filter((variant) => variant.price !== null);
    // Only what has a price in the region can be bought in it (bug audit 2026-12-19, M15).
    const available = priced.some((variant) => variant.available);
    const [only] = priced;
    const image = toImages(product)[0];
    return [{ product, price, priced, available, only, image }];
  });

  if (resolved.length < 2) {
    const columns: CompareProduct[] = resolved.map(
      ({ product, price, priced, available, only, image }) => ({
        id: product.id,
        handle: product.handle,
        title: product.title,
        href: context.hrefs.product(product.handle),
        ...(image === undefined ? {} : { image }),
        price,
        variantCount: priced.length,
        ...(priced.length === 1 && only !== undefined ? { variantId: only.id } : {}),
        available,
        removeHref: compareBase,
      }),
    );
    return { title, products: columns, rows: [], storeHref };
  }

  const allIds = resolved.map(({ product }) => product.id);
  const columns: CompareProduct[] = resolved.map(
    ({ product, price, priced, available, only, image }) => {
      const remaining = allIds.filter((id) => id !== product.id);
      const removeHref =
        remaining.length === 0 ? compareBase : `${compareBase}?ids=${remaining.join(",")}`;
      return {
        id: product.id,
        handle: product.handle,
        title: product.title,
        href: context.hrefs.product(product.handle),
        ...(image === undefined ? {} : { image }),
        price,
        variantCount: priced.length,
        ...(priced.length === 1 && only !== undefined ? { variantId: only.id } : {}),
        available,
        removeHref,
      };
    },
  );

  const orderedDtos = resolved.map(({ product }) => product);
  const locale = context.market.htmlLang;
  const ratingRow =
    reviewsEnabled && config.showRating
      ? [
          {
            label: messages.templates.compare.rating,
            values: orderedDtos.map((product) => {
              const overview = ratings[product.id];
              if (overview === undefined || overview.count <= 0) return null;
              return formatMessage(
                messages.molecules.productCard.rating,
                {
                  average: formatNumber(overview.average, locale, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  }),
                  count: overview.count,
                },
                locale,
              );
            }),
          },
        ]
      : [];

  const rows = [
    ...ratingRow,
    ...(config.showOptions ? optionRows(orderedDtos) : []),
    ...config.rows.map((row) => ({
      label: row.label,
      values: orderedDtos.map((product) => metadata[product.id]?.[row.key] ?? null),
    })),
  ];

  return { title, products: columns, rows, storeHref };
}

/**
 * Loads the `/compare` page view model for a validated `?ids=` parameter: uncached product,
 * metadata, and ratings reads so stock/prices stay current and arbitrary `?ids=` combinations
 * cannot mint unbounded 30-day cache entries (M9 T133, SEC-06).
 */
export async function readComparePage(
  context: MarketContext,
  messages: Messages,
  idsParam: string | string[] | undefined,
  options: { reviewsEnabled?: boolean; draft?: boolean } = {},
): Promise<ComparePage> {
  const ids = parseCompareIds(idsParam);
  if (ids.length < 2) {
    return {
      title: messages.templates.compare.title,
      products: [],
      rows: [],
      storeHref: context.url("/store"),
    };
  }

  const [templateDoc, products] = await Promise.all([
    readComparisonTemplate({ market: context.market, draft: options.draft ?? false }),
    readProductsByIds(ids, {
      regionId: context.region.id,
      locale: context.market.medusaLocale,
    }),
  ]);

  const config = comparisonFrom(templateDoc);
  const keys = config.rows.map((row) => row.key);
  const productIds = products.map((product) => product.id);
  const sortedProductIds = [...productIds].sort();
  const [metadata, ratings] =
    products.length >= 2
      ? await Promise.all([
          keys.length > 0 ? readProductMetadata(sortedProductIds, keys) : Promise.resolve({}),
          options.reviewsEnabled && config.showRating
            ? readProductRatings(productIds)
            : Promise.resolve({}),
        ])
      : [{}, {}];

  return buildComparePage({
    context,
    messages,
    config,
    products,
    metadata,
    ratings,
    reviewsEnabled: options.reviewsEnabled,
  });
}
