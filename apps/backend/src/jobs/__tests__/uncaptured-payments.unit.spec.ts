import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import { STRIPE_PROVIDER_ID } from "../../config/modules";
import uncapturedPayments, {
  staleUncaptured,
  UNCAPTURED_AFTER_MS,
  UNCAPTURED_PAGE_SIZE,
} from "../uncaptured-payments";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const CUTOFF = new Date(NOW.getTime() - UNCAPTURED_AFTER_MS).toISOString();
const OLD = new Date(NOW.getTime() - UNCAPTURED_AFTER_MS - 60_000).toISOString();
const RECENT = new Date(NOW.getTime() - 60_000).toISOString();

function payment(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    provider_id: STRIPE_PROVIDER_ID,
    created_at: OLD,
    captured_at: null,
    canceled_at: null,
    payment_collection: { order: { id: `ord_${id}`, display_id: Number(id.replace(/\D/g, "")) } },
    ...overrides,
  };
}

describe("uncapturedPayments (M6 D118, M9 T138 / ARCH-09)", () => {
  it("filters only Stripe payments at or past the 6-day cutoff that are neither captured nor canceled", () => {
    const kept = payment("pay_1");
    const exactBoundary = payment("pay_2", { created_at: CUTOFF });
    const rows = [
      kept,
      exactBoundary,
      payment("pay_3", { created_at: RECENT }),
      payment("pay_4", { captured_at: NOW.toISOString() }),
      payment("pay_5", { canceled_at: NOW.toISOString() }),
      payment("pay_6", { provider_id: "pp_system_default" }),
    ];
    expect(staleUncaptured(rows, NOW).map((row) => row.id)).toEqual(["pay_1", "pay_2"]);
  });

  it("pushes created_at <= cutoff to SQL and walks keyset pages ordered by id ASC", async () => {
    expect(UNCAPTURED_PAGE_SIZE).toBe(100);
    const warn = jest.fn();
    const graph = jest
      .fn()
      .mockResolvedValueOnce({ data: [payment("pay_01"), payment("pay_02")] })
      .mockResolvedValueOnce({
        data: [payment("pay_03", { payment_collection: { order: { id: "ord_no_display" } } })],
      });

    const container = {
      resolve: (key: string) => {
        if (key === ContainerRegistrationKeys.LOGGER) return { warn };
        if (key === ContainerRegistrationKeys.QUERY) return { graph };
        throw new Error(`Unexpected key: ${key}`);
      },
    };

    await uncapturedPayments(container as never, { now: NOW, pageSize: 2 });

    expect(graph).toHaveBeenCalledTimes(2);
    expect(graph.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        entity: "payment",
        filters: {
          provider_id: STRIPE_PROVIDER_ID,
          captured_at: null,
          canceled_at: null,
          created_at: { $lte: CUTOFF },
        },
        pagination: { take: 2, order: { id: "ASC" } },
      }),
    );
    expect(graph.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        filters: {
          provider_id: STRIPE_PROVIDER_ID,
          captured_at: null,
          canceled_at: null,
          created_at: { $lte: CUTOFF },
          id: { $gt: "pay_02" },
        },
        pagination: { take: 2, order: { id: "ASC" } },
      }),
    );
    expect(warn).toHaveBeenCalledTimes(3);
    expect(warn.mock.calls[0]?.[0]).toContain("Order 1: its Stripe payment pay_01");
    expect(warn.mock.calls[1]?.[0]).toContain("Order 2: its Stripe payment pay_02");
    expect(warn.mock.calls[2]?.[0]).toContain("Order ord_no_display: its Stripe payment pay_03");
  });

  it("stops safely if the final cursor does not advance", async () => {
    const warn = jest.fn();
    const graph = jest
      .fn()
      .mockResolvedValueOnce({ data: [payment("pay_1"), payment("pay_2")] })
      .mockResolvedValueOnce({ data: [payment("pay_1"), payment("pay_2")] });

    const container = {
      resolve: (key: string) => (key === ContainerRegistrationKeys.LOGGER ? { warn } : { graph }),
    };

    await uncapturedPayments(container as never, { now: NOW, pageSize: 2 });

    expect(graph).toHaveBeenCalledTimes(2);
  });

  it("falls back to UNCAPTURED_PAGE_SIZE for non-finite or < 1 pageSize and floors fractions (Opt-5)", async () => {
    for (const invalid of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const graph = jest.fn().mockResolvedValueOnce({ data: [] });
      const container = {
        resolve: (key: string) =>
          key === ContainerRegistrationKeys.LOGGER ? { warn: jest.fn() } : { graph },
      };
      await uncapturedPayments(container as never, { now: NOW, pageSize: invalid });
      expect(graph).toHaveBeenCalledWith(
        expect.objectContaining({
          pagination: { take: UNCAPTURED_PAGE_SIZE, order: { id: "ASC" } },
        }),
      );
    }

    const fractionalGraph = jest.fn().mockResolvedValueOnce({ data: [] });
    const fractionalContainer = {
      resolve: (key: string) =>
        key === ContainerRegistrationKeys.LOGGER ? { warn: jest.fn() } : { graph: fractionalGraph },
    };
    await uncapturedPayments(fractionalContainer as never, { now: NOW, pageSize: 2.9 });
    expect(fractionalGraph).toHaveBeenCalledWith(
      expect.objectContaining({
        pagination: { take: 2, order: { id: "ASC" } },
      }),
    );
  });
});
