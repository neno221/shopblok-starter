import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketContext } from "../market-context";
import { ActionError, TooManyError } from "./action";

const {
  updateTag,
  getCustomer,
  createCustomerReview,
  deleteOwnReview,
  getMarketContext,
  requireChallenge,
  features,
} = vi.hoisted(() => ({
  updateTag: vi.fn(),
  getCustomer: vi.fn(),
  createCustomerReview: vi.fn(),
  deleteOwnReview: vi.fn(),
  getMarketContext: vi.fn(),
  requireChallenge: vi.fn(),
  features: vi.fn(),
}));

vi.mock("../cms/features", () => ({ features }));

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), updateTag }));
vi.mock("../medusa/customer", () => ({ getCustomer }));
vi.mock("../medusa/reviews", () => ({ createCustomerReview, deleteOwnReview }));
vi.mock("../market-context", () => ({ getMarketContext }));
vi.mock("../security/turnstile", () => ({
  TURNSTILE_FIELD: "cf-turnstile-response",
  requireChallenge,
}));

const { MedusaRequestError } = await import("../medusa/sdk");
const { classifyReviewErrors, createReviewAction, deleteReviewAction, reviewErrorsOf } =
  await import("./reviews-handlers");

const context = {
  market: { key: "de-de", language: "de" },
  map: {},
} as unknown as MarketContext;

const validInput = {
  market: "de-de",
  productId: "prod_1",
  rating: "4",
  title: "Warm fabric",
  body: "Great heavyweight hoodie that keeps its shape after washing.",
};

beforeEach(() => {
  vi.clearAllMocks();
  getCustomer.mockResolvedValue({ id: "cust_1", email: "buyer@example.com" });
  getMarketContext.mockResolvedValue(context);
  requireChallenge.mockResolvedValue(undefined);
  features.mockResolvedValue({ reviews: true, wishlist: true, compare: true });
});

describe("createReviewAction", () => {
  it("runs Turnstile first and posts to Medusa with the market language", async () => {
    createCustomerReview.mockResolvedValue({ id: "rev_1", status: "pending" });
    const result = await createReviewAction({ ...validInput, "cf-turnstile-response": "tok" });
    expect(result).toEqual({ ok: true, data: { id: "rev_1", status: "pending" } });
    expect(requireChallenge).toHaveBeenCalledWith("tok");
    expect(requireChallenge.mock.invocationCallOrder[0]).toBeLessThan(
      createCustomerReview.mock.invocationCallOrder[0]!,
    );
    expect(createCustomerReview).toHaveBeenCalledWith({
      productId: "prod_1",
      rating: 4,
      title: "Warm fabric",
      body: "Great heavyweight hoodie that keeps its shape after washing.",
      language: "de",
    });
  });

  it("refuses signed-out callers before Turnstile or Medusa", async () => {
    getCustomer.mockResolvedValue(null);
    const result = await createReviewAction(validInput);
    expect(result).toEqual({ ok: false, errors: {}, form: "unauthorized" });
    expect(requireChallenge).not.toHaveBeenCalled();
    expect(createCustomerReview).not.toHaveBeenCalled();
  });

  it("maps Turnstile challenge and no-script rate limit refusals", async () => {
    requireChallenge.mockRejectedValue(new ActionError("challenge", "failed"));
    expect(await createReviewAction(validInput)).toMatchObject({ ok: false, form: "challenge" });
    expect(createCustomerReview).not.toHaveBeenCalled();

    requireChallenge.mockRejectedValue(new TooManyError(120));
    expect(await createReviewAction(validInput)).toMatchObject({
      ok: false,
      form: "too-many",
      retryAfter: 120,
    });
  });

  it("maps Medusa 403 (not bought), 409 (duplicate), and 429 (D170 rate limit)", async () => {
    createCustomerReview.mockRejectedValue(new MedusaRequestError("403", "rejected", 403));
    expect(await createReviewAction(validInput)).toMatchObject({
      ok: false,
      form: "rejected",
      reason: "not-bought",
    });

    createCustomerReview.mockRejectedValue(new MedusaRequestError("409", "rejected", 409));
    expect(await createReviewAction(validInput)).toMatchObject({
      ok: false,
      form: "rejected",
      reason: "duplicate",
    });

    createCustomerReview.mockRejectedValue(
      new MedusaRequestError("Too many requests; retry after 300 s.", "rejected", 429),
    );
    expect(await createReviewAction(validInput)).toMatchObject({
      ok: false,
      form: "too-many",
      retryAfter: 300,
    });
  });

  it("validates rating and body length before calling Turnstile or Medusa", async () => {
    expect(await createReviewAction({ ...validInput, rating: "0", body: "short" })).toMatchObject({
      ok: false,
      errors: { rating: "invalid", body: "invalid" },
    });
    expect(requireChallenge).not.toHaveBeenCalled();
    expect(createCustomerReview).not.toHaveBeenCalled();
  });
});

describe("deleteReviewAction", () => {
  it("deletes own review and revalidates product and reviews tags unconditionally", async () => {
    deleteOwnReview.mockResolvedValue(undefined);
    expect(
      await deleteReviewAction({
        market: "de-de",
        handle: "heritage-hoodie",
        reviewId: "rev_1",
      }),
    ).toEqual({ ok: true, data: { deleted: true } });
    expect(deleteOwnReview).toHaveBeenCalledWith("rev_1");
    expect(updateTag).toHaveBeenCalledTimes(2);
    expect(updateTag).toHaveBeenCalledWith("product:heritage-hoodie");
    expect(updateTag).toHaveBeenCalledWith("reviews");
  });

  it("does not revalidate tags when deletion fails or caller is signed out", async () => {
    getCustomer.mockResolvedValue(null);
    expect(
      await deleteReviewAction({
        market: "de-de",
        handle: "heritage-hoodie",
        reviewId: "rev_1",
      }),
    ).toEqual({ ok: false, errors: {}, form: "unauthorized" });
    expect(deleteOwnReview).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();

    getCustomer.mockResolvedValue({ id: "cust_1", email: "buyer@example.com" });
    deleteOwnReview.mockRejectedValue(
      new MedusaRequestError("Too many requests; retry after 120 s.", "rejected", 429),
    );
    expect(
      await deleteReviewAction({
        market: "de-de",
        handle: "heritage-hoodie",
        reviewId: "rev_1",
      }),
    ).toMatchObject({ ok: false, form: "too-many", retryAfter: 120 });
    expect(updateTag).not.toHaveBeenCalled();
  });
});

describe("classifyReviewErrors and reviewErrorsOf", () => {
  it("classifies short vs long body from FormData and maps flash into ReviewFormErrors", () => {
    const fd = new FormData();
    fd.set("body", "too short");
    fd.set("title", "x".repeat(121));
    const classified = classifyReviewErrors(
      { rating: "invalid", title: "invalid", body: "invalid" },
      fd,
    );
    expect(classified).toEqual({ rating: "required", title: "long", body: "short" });

    expect(
      reviewErrorsOf({
        form: "too-many",
        retryAfter: 90,
        errors: classified,
      }),
    ).toEqual({
      form: "too-many",
      retryAfter: 90,
      fields: { rating: "required", title: "long", body: "short" },
    });
  });
});

describe("reviews switched off (bug audit 2026-12-19, H10)", () => {
  beforeEach(() => features.mockResolvedValue({ reviews: false, wishlist: true, compare: true }));

  it("creates nothing", async () => {
    expect(await createReviewAction(validInput)).toMatchObject({ ok: false, form: "not-found" });
    expect(createCustomerReview).not.toHaveBeenCalled();
    expect(features).toHaveBeenCalledWith({ market: context.market, draft: false });
  });

  it("deletes nothing", async () => {
    const result = await deleteReviewAction({ market: "de-de", handle: "hoodie", reviewId: "r1" });
    expect(result).toMatchObject({ ok: false, form: "not-found" });
    expect(deleteOwnReview).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });
});
