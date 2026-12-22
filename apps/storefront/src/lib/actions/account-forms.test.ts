import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));
const leaveFlash = vi.fn(async () => "key");
vi.mock("../flash", () => ({ leaveFlash }));
vi.mock("../market-context", () => ({
  getMarketContext: vi.fn(async () => ({ url: (path: string) => `/us${path}` })),
}));
const transferAction = vi.fn();
vi.mock("./account-handlers", () => ({ ADDRESS_FIELDS: [], transferAction }));

const { transferForm } = await import("./account-forms");

const answer = () => transferForm("en-us", "order_1", "to+ken", new FormData());
const path = "/us/order/order_1/transfer/to%2Bken";

// PR 199 review, 4.
describe("transferForm", () => {
  it.each([{ form: "too-many", retryAfter: 90 }, { form: "unavailable" }])(
    "goes back to the link's page on $form",
    async (refusal) => {
      transferAction.mockResolvedValue({ ok: false, errors: {}, ...refusal });
      await expect(answer()).rejects.toThrow(`redirect ${path}?f=key`);
      expect(leaveFlash).toHaveBeenCalledWith(path, { errors: {}, values: {}, ...refusal });
    },
  );

  it("says failed for anything else", async () => {
    transferAction.mockResolvedValue({ ok: false, errors: {}, form: "rejected" });
    await expect(answer()).rejects.toThrow(`redirect ${path}?done=failed`);
  });
});
