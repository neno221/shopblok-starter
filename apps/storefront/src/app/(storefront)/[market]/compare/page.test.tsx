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
const getShellData = vi.fn();
const getCurrentMarket = vi.fn();
const getMessages = vi.fn();
const getMarketContext = vi.fn();
const readComparePage = vi.fn();

vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("next/server", () => ({ connection: () => connection() }));
vi.mock("next-intl/server", () => ({ getMessages: () => getMessages() }));
vi.mock("../../../../components/shell/shell-data", () => ({
  getShellData: () => getShellData(),
}));
vi.mock("../../../../lib/current-market", () => ({
  getCurrentMarket: () => getCurrentMarket(),
}));
vi.mock("../../../../lib/market-context", () => ({
  getMarketContext: (...args: unknown[]) => getMarketContext(...args),
}));
vi.mock("../../../../lib/compare", () => ({
  readComparePage: (...args: unknown[]) => readComparePage(...args),
}));
vi.mock("../../../../lib/actions/checkout", () => ({
  addPickFromCart: async () => {},
}));

import ComparePage, { generateMetadata } from "./page";

describe("/[market]/compare route (T123)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentMarket.mockResolvedValue({ key: "en-us", htmlLang: "en" });
    getMessages.mockResolvedValue(catalogs.en);
    getMarketContext.mockResolvedValue({ market: { key: "en-us" } });
    getShellData.mockResolvedValue({
      features: { compare: true },
      url: (p: string) => `/en-us${p}`,
    });
  });

  it("calls notFound() when features.compare is false", async () => {
    getShellData.mockResolvedValue({
      features: { compare: false },
      url: (p: string) => `/en-us${p}`,
    });
    await expect(generateMetadata()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(
      ComparePage({ searchParams: Promise.resolve({ ids: "prod_1,prod_2" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(connection).toHaveBeenCalledTimes(1);
  });

  it("sets noindex, follow metadata and renders empty state when <2 items", async () => {
    const meta = await generateMetadata();
    expect(meta.robots).toEqual({ index: false, follow: true });

    readComparePage.mockResolvedValue({
      title: catalogs.en.templates.compare.title,
      products: [],
      rows: [],
      storeHref: "/en-us/store",
    });

    const node = await ComparePage({ searchParams: Promise.resolve({ ids: "prod_1" }) });
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => {
      root.render(node);
    });
    expect(connection).toHaveBeenCalledTimes(1);
    expect(host.querySelector("h1")?.textContent).toBe(catalogs.en.templates.compare.empty.title);
    act(() => {
      root.unmount();
    });
  });
});
