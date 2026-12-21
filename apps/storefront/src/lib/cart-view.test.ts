import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./medusa/products", () => ({}));

const { promoErrorOf } = await import("./cart-view");

describe("promoErrorOf", () => {
  it("calls a code invalid only when it was checked (bug audit 2026-12-19, M12)", () => {
    expect(promoErrorOf("rejected")).toBe("invalid");
    expect(promoErrorOf("unavailable")).toBe("failed");
    expect(promoErrorOf("too-many")).toBe("failed");
  });
});
