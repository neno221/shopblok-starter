import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk";

import {
  NON_BUYER_MESSAGE,
  defaultReviewLanguage,
  formatAuthorName,
  hasPurchasedProduct,
  normalizeReviewLanguage,
  type OrderForPurchaseCheck,
} from "../../lib/reviews";
import { REVIEWS_MODULE, type ReviewsModuleService } from "../../modules/reviews";
import { storeLocales } from "../../search/helpers/translations";

export type CreateReviewWorkflowInput = {
  product_id: string;
  customer_id: string;
  sales_channel_ids?: string[];
  rating: number;
  title?: string | null;
  body: string;
  language?: string;
  request_locale?: string;
};

type PreparedReview = {
  product_id: string;
  customer_id: string;
  rating: number;
  title: string | null;
  body: string;
  language: string;
  author_name: string;
  verified_purchase: true;
  status: "pending";
  featured: false;
};

const validateAndPrepareReviewStep = createStep(
  "validate-and-prepare-review",
  async (input: CreateReviewWorkflowInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);

    const { data: products } = (await query.graph({
      entity: "product",
      fields: ["id", "status", "sales_channels.id", "variants.id"],
      filters: { id: input.product_id },
    })) as {
      data: {
        id: string;
        status?: string;
        sales_channels?: ({ id?: string } | null)[] | null;
        variants?: ({ id?: string } | null)[] | null;
      }[];
    };

    const product = products[0];
    if (!product || product.status !== "published") {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Product with id: ${input.product_id} was not found`,
      );
    }

    if (input.sales_channel_ids && input.sales_channel_ids.length > 0) {
      const allowedChannels = new Set(input.sales_channel_ids);
      const inChannel = (product.sales_channels ?? []).some(
        (channel) => channel?.id && allowedChannels.has(channel.id),
      );
      if (!inChannel) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          `Product with id: ${input.product_id} was not found`,
        );
      }
    }

    const locales = await storeLocales(query);
    let language: string;
    if (input.language !== undefined) {
      const normalized = normalizeReviewLanguage(input.language, locales);
      if (!normalized) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Unsupported review language "${input.language}".`,
        );
      }
      language = normalized;
    } else {
      language = defaultReviewLanguage(input.request_locale, locales);
    }

    const existing = await reviewsService.listReviews(
      { product_id: input.product_id, customer_id: input.customer_id },
      { take: 1, select: ["id"] },
    );
    if (existing.length > 0) {
      throw new MedusaError(MedusaError.Types.CONFLICT, "You have already reviewed this product.");
    }

    const { data: orders } = (await query.graph({
      entity: "order",
      fields: [
        "id",
        "status",
        "is_draft_order",
        "canceled_at",
        "items.product_id",
        "items.variant_id",
      ],
      filters: { customer_id: input.customer_id },
    })) as { data: OrderForPurchaseCheck[] };

    const variantIds = new Set(
      (product.variants ?? []).flatMap((variant) => (variant?.id ? [variant.id] : [])),
    );
    if (!hasPurchasedProduct(orders, input.product_id, variantIds)) {
      throw new MedusaError(MedusaError.Types.FORBIDDEN, NON_BUYER_MESSAGE);
    }

    const customerModule = container.resolve(Modules.CUSTOMER);
    const customer = await customerModule
      .retrieveCustomer(input.customer_id, { select: ["id", "first_name", "last_name"] })
      .catch(() => null);
    if (!customer) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Customer with id: ${input.customer_id} was not found`,
      );
    }

    const prepared: PreparedReview = {
      product_id: input.product_id,
      customer_id: input.customer_id,
      rating: input.rating,
      title: input.title?.trim() || null,
      body: input.body.trim(),
      language,
      author_name: formatAuthorName(customer.first_name, customer.last_name),
      verified_purchase: true,
      status: "pending",
      featured: false,
    };

    return new StepResponse(prepared);
  },
);

const createReviewStep = createStep(
  "create-review",
  async (prepared: PreparedReview, { container }) => {
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    try {
      const created = await reviewsService.createReviews(prepared);
      return new StepResponse(created, created.id);
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code === "23505") {
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "You have already reviewed this product.",
        );
      }
      throw error;
    }
  },
  async (createdId, { container }) => {
    if (!createdId) return;
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    await reviewsService.deleteReviews([createdId]);
  },
);

export const createReviewWorkflow = createWorkflow(
  "create-review",
  (input: CreateReviewWorkflowInput) => {
    const prepared = validateAndPrepareReviewStep(input);
    const created = createReviewStep(prepared);
    return new WorkflowResponse(created);
  },
);
