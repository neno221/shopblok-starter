import {
  ChangeActionType,
  MedusaError,
  OrderChangeStatus,
  OrderStatus,
} from "@medusajs/framework/utils";

import { POST } from "../route";

describe("POST /store/orders/:id/transfer/preview unit edge cases (SEC-03)", () => {
  const callPreview = async ({
    order,
    changes = [],
    body,
    validatedBody,
  }: {
    order?: Record<string, unknown>;
    changes?: Record<string, unknown>[];
    body?: unknown;
    validatedBody?: { token: string };
  }) => {
    const graph = jest.fn(async ({ entity }: { entity: string }) => {
      if (entity === "order") return { data: order ? [order] : [] };
      if (entity === "order_change") return { data: changes };
      return { data: [] };
    });

    const req = {
      params: { id: "order_1" },
      body,
      validatedBody,
      scope: { resolve: () => ({ graph }) },
    } as unknown as Parameters<typeof POST>[0];

    let statusCode: number | undefined;
    let jsonBody: unknown;
    const res = {
      status(code: number) {
        statusCode = code;
        return res;
      },
      json(payload: unknown) {
        jsonBody = payload;
        return res;
      },
    } as unknown as Parameters<typeof POST>[1];

    await POST(req, res);
    return { statusCode, jsonBody };
  };

  const validOrder = {
    id: "order_1",
    display_id: 42,
    status: OrderStatus.PENDING,
    canceled_at: null,
    is_draft_order: false,
  };

  const validChange = (overrides: Record<string, unknown> = {}) => ({
    id: "oc_1",
    status: OrderChangeStatus.REQUESTED,
    change_type: "transfer",
    canceled_at: null,
    confirmed_at: null,
    declined_at: null,
    actions: [{ action: ChangeActionType.TRANSFER_CUSTOMER, details: { token: "tok_secret" } }],
    ...overrides,
  });

  it("rejects missing, empty, or oversized request tokens with INVALID_DATA", async () => {
    for (const badBody of [undefined, {}, { token: "" }, { token: "a".repeat(2049) }]) {
      await expect(
        callPreview({ order: validOrder, changes: [validChange()], body: badBody }),
      ).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA });
    }
  });

  it("rejects missing, draft, or canceled orders with NOT_FOUND", async () => {
    for (const badOrder of [
      undefined,
      { ...validOrder, is_draft_order: true },
      { ...validOrder, status: OrderStatus.CANCELED },
      { ...validOrder, canceled_at: "2026-01-01T00:00:00Z" },
    ]) {
      await expect(
        callPreview({
          order: badOrder,
          changes: [validChange()],
          validatedBody: { token: "tok_secret" },
        }),
      ).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND });
    }
  });

  it("rejects declined, canceled, confirmed, non-transfer, or action-less order changes", async () => {
    const badChanges = [
      [],
      [validChange({ declined_at: "2026-01-01T00:00:00Z" })],
      [validChange({ canceled_at: "2026-01-01T00:00:00Z" })],
      [validChange({ confirmed_at: "2026-01-01T00:00:00Z" })],
      [validChange({ change_type: "edit" })],
      [
        validChange({
          actions: [{ action: ChangeActionType.ITEM_ADD, details: { token: "tok_secret" } }],
        }),
      ],
      [
        validChange({
          actions: [{ action: ChangeActionType.TRANSFER_CUSTOMER, details: { token: "" } }],
        }),
      ],
      [
        validChange({
          actions: [{ action: ChangeActionType.TRANSFER_CUSTOMER, details: { token: 123 } }],
        }),
      ],
      [validChange({ actions: [{ action: ChangeActionType.TRANSFER_CUSTOMER, details: null }] })],
    ];

    for (const changes of badChanges) {
      await expect(
        callPreview({
          order: validOrder,
          changes,
          validatedBody: { token: "tok_secret" },
        }),
      ).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND });
    }
  });

  it("rejects mismatched token and returns display_id (or null) when active transfer matches", async () => {
    await expect(
      callPreview({
        order: validOrder,
        changes: [validChange()],
        validatedBody: { token: "tok_wrong" },
      }),
    ).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND });

    expect(
      await callPreview({
        order: validOrder,
        changes: [validChange()],
        validatedBody: { token: "tok_secret" },
      }),
    ).toEqual({ statusCode: 200, jsonBody: { order: { id: "order_1", display_id: 42 } } });

    expect(
      await callPreview({
        order: { ...validOrder, display_id: undefined },
        changes: [validChange()],
        body: { token: "tok_secret" },
      }),
    ).toEqual({ statusCode: 200, jsonBody: { order: { id: "order_1", display_id: null } } });
  });
});
