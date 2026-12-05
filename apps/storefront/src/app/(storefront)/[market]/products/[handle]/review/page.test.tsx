// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const connection = vi.fn(async () => {});
const draftMode = vi.fn(async () => ({ isEnabled: false }));
const getMessages = vi.fn();
const getShellData = vi.fn();
const getCurrentMarket = vi.fn();
const getMarketContext = vi.fn();
const readMarketProduct = vi.fn();
const readFlash = vi.fn();
const getCustomer = vi.fn();
const getOwnReview = vi.fn();

vi.mock("next/headers", () => ({ draftMode: () => draftMode() }));
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("next/server", () => ({ connection: () => connection() }));
vi.mock("next-intl/server", () => ({ getMessages: () => getMessages() }));
vi.mock("../../../../../../components/security/challenge", () => ({
  challengeFor: () => null,
}));
vi.mock("../../../../../../components/shell/shell-data", () => ({
  getShellData: () => getShellData(),
}));
vi.mock("../../../../../../lib/actions/reviews", () => ({
  deleteReviewForm: async () => {},
  submitReviewForm: async () => {},
}));
vi.mock("../../../../../../lib/current-market", () => ({
  getCurrentMarket: () => getCurrentMarket(),
}));
vi.mock("../../../../../../lib/flash", () => ({
  readFlash: (...args: unknown[]) => readFlash(...args),
}));
vi.mock("../../../../../../lib/market-context", () => ({
  getMarketContext: (...args: unknown[]) => getMarketContext(...args),
}));
vi.mock("../../../../../../lib/medusa/customer", () => ({
  getCustomer: () => getCustomer(),
}));
vi.mock("../../../../../../lib/medusa/reviews", () => ({
  getOwnReview: (...args: unknown[]) => getOwnReview(...args),
}));
vi.mock("../../../../../../lib/product-read", () => ({
  readMarketProduct: (...args: unknown[]) => readMarketProduct(...args),
}));

import WriteReviewPage from "./page";

async function renderPage(searchParams: Record<string, string>) {
  const node = await WriteReviewPage({
    params: Promise.resolve({ market: "en-us", handle: "heritage-hoodie" }),
    searchParams: Promise.resolve(searchParams),
  });
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  const screen = host
    .querySelector('[data-slot="write-review-template"]')
    ?.getAttribute("data-screen");
  act(() => {
    root.unmount();
  });
  return screen;
}

describe("/[market]/products/[handle]/review route (T124)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentMarket.mockResolvedValue({ key: "en-us", htmlLang: "en-US" });
    getMessages.mockResolvedValue(catalogs.en);
    getMarketContext.mockResolvedValue({
      market: { key: "en-us", htmlLang: "en-US" },
      url: (path: string) => `/us${path}`,
    });
    getShellData.mockResolvedValue({
      features: { reviews: true },
      reviewsPolicy: { href: "/us/how-we-check-reviews" },
      settings: { seo: {} },
    });
    readMarketProduct.mockResolvedValue({
      product: { id: "prod_1" },
      detail: {
        id: "prod_1",
        title: "Heritage Hoodie",
        handle: "heritage-hoodie",
        href: "/us/products/heritage-hoodie",
        media: [],
      },
    });
    readFlash.mockResolvedValue(null);
    getCustomer.mockResolvedValue({ id: "cust_1", email: "visitor@example.com" });
  });

  it("never renders thanks on crafted ?sent=1 when own.review is null", async () => {
    getOwnReview.mockResolvedValue({ bought: false, review: null });
    expect(await renderPage({ sent: "1" })).toBe("not-bought");

    getOwnReview.mockResolvedValue({ bought: true, review: null });
    expect(await renderPage({ sent: "1" })).toBe("form");
  });

  it("renders thanks on ?sent=1 when own.review is pending", async () => {
    getOwnReview.mockResolvedValue({
      bought: true,
      review: {
        id: "rev_1",
        authorName: "Maria K.",
        rating: 5,
        title: "Great",
        body: "Held up nicely through several washes already.",
        createdAt: "2026-12-01T10:00:00.000Z",
        verified: true,
        language: "en",
        status: "pending",
      },
    });
    expect(await renderPage({ sent: "1" })).toBe("thanks");
  });
});
