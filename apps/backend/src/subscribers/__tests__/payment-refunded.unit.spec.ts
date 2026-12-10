import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

const readOrder = jest.fn();
const orderSummary = jest.fn();
const sendOrderEmail = jest.fn();

jest.mock("../../lib/order-email", () => ({
  amountOf: (v: unknown) => Number(v ?? 0),
  readOrder: (...args: unknown[]) => readOrder(...args),
  orderSummary: (...args: unknown[]) => orderSummary(...args),
  sendOrderEmail: (...args: unknown[]) => sendOrderEmail(...args),
}));

import paymentRefunded, { refundsOldestFirst } from "../payment-refunded";

describe("paymentRefunded subscriber (M9 LOG-13)", () => {
  beforeEach(() => {
    readOrder.mockReset();
    orderSummary.mockReset();
    sendOrderEmail.mockReset();
  });

  it("orders refunds oldest-first with deterministic id tie-breaking", () => {
    const ordered = refundsOldestFirst([
      { id: "ref_b", amount: 20, created_at: "2026-12-10T10:00:00Z" },
      null,
      { id: "ref_c", amount: 5, created_at: "2026-12-10T10:05:00Z" },
      { id: "ref_a", amount: 12.5, created_at: "2026-12-10T10:00:00Z" },
    ]);
    expect(ordered.map((r) => r.id)).toEqual(["ref_a", "ref_b", "ref_c"]);
  });

  it("iterates all refunds oldest-first, skips already-notified keys, and retries failed ones", async () => {
    const order = { id: "ord_1", email: "buyer@example.com", currency_code: "eur" };
    readOrder.mockResolvedValue(order);
    orderSummary.mockImplementation(
      async (_container: unknown, _order: unknown, opts: { totals: { refunded: number } }) => ({
        number: "1",
        totals: [{ kind: "refunded", amount: `${opts.totals.refunded} EUR` }],
      }),
    );

    const listNotifications = jest.fn().mockResolvedValue([
      { idempotency_key: "refund-issued-ref_1", status: "success" },
      { idempotency_key: "refund-issued-ref_2", status: "failure" },
    ]);
    const execute = jest.fn(async (_key: string, fn: () => Promise<void>) => fn());
    const logger = { warn: jest.fn() };
    const query = {
      graph: jest.fn().mockResolvedValue({
        data: [
          {
            id: "pay_1",
            payment_collection: { order: { id: "ord_1" } },
            refunds: [
              { id: "ref_3", amount: 30, created_at: "2026-12-10T10:03:00Z" },
              { id: "ref_1", amount: 10, created_at: "2026-12-10T10:01:00Z" },
              { id: "ref_2", amount: 20, created_at: "2026-12-10T10:02:00Z" },
            ],
          },
        ],
      }),
    };
    const container = {
      resolve: (key: string) => {
        if (key === ContainerRegistrationKeys.LOGGER) return logger;
        if (key === ContainerRegistrationKeys.QUERY) return query;
        if (key === Modules.NOTIFICATION) return { listNotifications };
        if (key === Modules.LOCKING) return { execute };
        throw new Error(`unexpected resolve ${key}`);
      },
    };

    await paymentRefunded({ event: { data: { id: "pay_1" } }, container } as never);

    expect(execute).toHaveBeenCalledWith("payment-refunded:pay_1", expect.any(Function), {
      timeout: 10,
    });
    expect(listNotifications).toHaveBeenCalledWith(
      { idempotency_key: ["refund-issued-ref_1", "refund-issued-ref_2", "refund-issued-ref_3"] },
      { select: ["idempotency_key", "status"], take: 3 },
    );
    expect(
      sendOrderEmail.mock.calls.map(
        (call) => call[1] as { idempotencyKey: string; values: { amount: string } },
      ),
    ).toEqual([
      expect.objectContaining({
        idempotencyKey: "refund-issued-ref_2",
        values: { amount: "20 EUR" },
      }),
      expect.objectContaining({
        idempotencyKey: "refund-issued-ref_3",
        values: { amount: "30 EUR" },
      }),
    ]);
  });
});
