import type { PayloadRequest } from "payload";
import { describe, expect, it } from "vitest";
import { keepingRequest } from "./keeping-request";

describe("keepingRequest (bug audit 2026-12-19, M24)", () => {
  it("changes nothing on the shared request, two runs at once included", async () => {
    const context = { kept: true };
    const req = { locale: "el", fallbackLocale: "en", context } as unknown as PayloadRequest;
    const run = (ticks: number) =>
      keepingRequest(req, async (copy) => {
        copy.locale = "all";
        copy.fallbackLocale = "de" as never;
        copy.context = { ...copy.context, mine: ticks };
        for (let tick = 0; tick < ticks; tick++) await Promise.resolve();
        copy.transactionID = `tx-${ticks}`;
        return [copy.locale, copy.context["mine"]];
      });
    expect(await Promise.all([run(1), run(3)])).toEqual([
      ["all", 1],
      ["all", 3],
    ]);
    expect(req.locale).toBe("el");
    expect(req.fallbackLocale).toBe("en");
    expect(req.context).toBe(context);
    expect(context).toEqual({ kept: true });
    // Everything else is the real request's.
    expect(req.transactionID).toBe("tx-3");
  });
});
