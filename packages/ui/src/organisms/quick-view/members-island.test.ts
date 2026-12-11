import { describe, expect, it, vi } from "vitest";

vi.unmock("@shopblok/ui/organisms/quick-view/members-island");

import {
  preloadQuickViewMember,
  QuickViewCompact,
  QuickViewDefault,
  QuickViewDrawer,
} from "./members-island";

describe("quick-view/members-island (M9 T139 ARCH-08)", () => {
  it("exports real function components rather than raw React.lazy objects (Next.js RSC safety)", () => {
    // Exporting raw `React.lazy(...)` objects from a `"use client"` module triggers React #306
    // when referenced through Next.js RSC client manifests (e.g., design-system frames).
    expect(typeof QuickViewDefault).toBe("function");
    expect(typeof QuickViewDrawer).toBe("function");
    expect(typeof QuickViewCompact).toBe("function");
  });

  it("preloads known variants and falls back to default for undefined or unknown variants", async () => {
    await expect(preloadQuickViewMember("default")).resolves.toBeUndefined();
    await expect(preloadQuickViewMember("drawer")).resolves.toBeUndefined();
    await expect(preloadQuickViewMember("compact")).resolves.toBeUndefined();
    await expect(preloadQuickViewMember(undefined)).resolves.toBeUndefined();
    await expect(preloadQuickViewMember("future-variant")).resolves.toBeUndefined();
    await expect(preloadQuickViewMember("toString")).resolves.toBeUndefined();
  });
});
