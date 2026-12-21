import { MedusaError } from "@medusajs/framework/utils";
import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import {
  ACCESS_FIELD,
  canReadOrder,
  filterBody,
  guardOrderRead,
  ownerOf,
  ownerOfRow,
  paymentSessionFilter,
  targetOf,
} from "../payment-session-filter";
import { CLIENT_HEADER, clientHeader } from "../rate-limit/signature";

// M7 D144 (T109): the parts of the filter the integration spec cannot reach cheaply. The routes
// themselves are `integration-tests/http/payment-session-filter.spec.ts`.

describe("targetOf (D144)", () => {
  it("reads the cart, collection or order a path names", () => {
    expect(targetOf("POST", "/store/carts/cart_1/line-items", undefined)).toEqual({
      kind: "cart",
      id: "cart_1",
    });
    expect(
      targetOf("POST", "/store/payment-collections/pay_1/payment-sessions", undefined),
    ).toEqual({ kind: "collection", id: "pay_1" });
    expect(targetOf("GET", "/store/orders/order_1", undefined)).toEqual({
      kind: "order",
      id: "order_1",
    });
    expect(targetOf("POST", "/store/payment-collections", { cart_id: "cart_2" })).toEqual({
      kind: "cart",
      id: "cart_2",
    });
    expect(targetOf("GET", "/store/products/prod_1", undefined)).toBeUndefined();
  });

  it("matches the fixed segments in any case, as Medusa's router does, and keeps the id as written", () => {
    expect(targetOf("POST", "/store/Carts/cart_AbC/line-items", undefined)).toEqual({
      kind: "cart",
      id: "cart_AbC",
    });
    expect(targetOf("POST", "/STORE/CARTS/cart_1/LINE-ITEMS", undefined)).toEqual({
      kind: "cart",
      id: "cart_1",
    });
    expect(
      targetOf("POST", "/store/Payment-Collections/pay_1/payment-sessions", undefined),
    ).toEqual({ kind: "collection", id: "pay_1" });
    expect(targetOf("POST", "/store/PAYMENT-COLLECTIONS", { cart_id: "cart_3" })).toEqual({
      kind: "cart",
      id: "cart_3",
    });
    expect(targetOf("GET", "/store/Orders/order_1", undefined)).toEqual({
      kind: "order",
      id: "order_1",
    });
  });
});

describe("filterBody and a cart's metadata", () => {
  const metadata = {
    stripe_confirmation_token: "ctoken_1",
    stripe_payment_method: "pm_1",
    payment_preview: { type: "card", brand: "visa", last4: "4242" },
    stripe_setup_future_usage: "off_session",
    note: "gift",
  };

  it("drops the Stripe token, method, card and saving, wherever the metadata sits, not in place", () => {
    const body = { cart: { metadata }, parent: { metadata }, other: { metadata: null } };
    expect(filterBody(body)).toEqual({
      cart: { metadata: { note: "gift" } },
      parent: { metadata: { note: "gift" } },
      other: { metadata: null },
    });
    expect(body.cart.metadata).toHaveProperty("stripe_payment_method", "pm_1");
  });
});

describe("a payment collection's owner", () => {
  const registered = { customer_id: "cus_1", customer: { has_account: true } };
  const guest = { customer_id: "cus_guest", customer: { has_account: false } };
  const owner = (row: object) =>
    ownerOf({ resolve: () => ({ graph: async () => ({ data: [row] }) }) } as never, {
      kind: "collection",
      id: "pay_col_1",
    });

  it("is the order's customer before the cart's, and the cart's without an order", async () => {
    expect(await owner({ order: registered })).toEqual({ owner: "cus_1" });
    expect(await owner({ cart: guest, order: registered })).toEqual({ owner: "cus_1" });
    expect(await owner({ cart: registered, order: null })).toEqual({ owner: "cus_1" });
  });
});

describe("paymentSessionFilter's answer when the owner can't be read (D144)", () => {
  const cart = {
    cart: {
      id: "cart_1",
      payment_collection: {
        payment_sessions: [{ id: "ps_1", data: { client_secret: "pi_1_secret_x", id: "pi_1" } }],
      },
    },
  };

  async function answer(graph: () => Promise<unknown>): Promise<Record<string, unknown>> {
    const req = {
      method: "GET",
      originalUrl: "/store/carts/cart_1",
      url: "/store/carts/cart_1",
      headers: {},
      ip: "203.0.113.9",
      scope: { resolve: () => ({ graph }) },
    } as unknown as MedusaRequest;
    let sent: unknown;
    const done = new Promise<void>((resolve) => {
      const res = {
        json: (body: unknown) => {
          sent = body;
          resolve();
          return res;
        },
      } as unknown as MedusaResponse;
      void paymentSessionFilter(req, res, () => {
        res.json(cart);
      });
    });
    await done;
    return sent as Record<string, unknown>;
  }

  const sessionData = (body: Record<string, unknown>) =>
    (body.cart as { payment_collection: { payment_sessions: { data: object }[] } })
      .payment_collection.payment_sessions[0]!.data;

  it("keeps the secrets out and says no access when the lookup fails (not `other`)", async () => {
    const body = await answer(() => Promise.reject(new Error("pool exhausted")));
    expect(sessionData(body)).toEqual({ id: "pi_1" });
    expect(body.cart).not.toHaveProperty(ACCESS_FIELD);
  });

  it("does the same when the lookup finds no row", async () => {
    const body = await answer(() => Promise.resolve({ data: [] }));
    expect(sessionData(body)).toEqual({ id: "pi_1" });
    expect(body.cart).not.toHaveProperty(ACCESS_FIELD);
  });

  it("says `other` to a stranger on a customer's cart", async () => {
    const body = await answer(() =>
      Promise.resolve({
        data: [{ id: "cart_1", customer_id: "cus_1", customer: { has_account: true } }],
      }),
    );
    expect(sessionData(body)).toEqual({ id: "pi_1" });
    expect((body.cart as Record<string, unknown>)[ACCESS_FIELD]).toBe("other");
  });
});

describe("ownerOfRow, canReadOrder, and guardOrderRead (SEC-03)", () => {
  const SECRET = "unit-test-signing-secret-000000000000000000000000";

  const makeReq = (
    opts: {
      id?: string;
      path?: string;
      actorType?: string;
      actorId?: string;
      signed?: boolean;
      graph?: () => Promise<unknown>;
    } = {},
  ): MedusaRequest => {
    const path = opts.path ?? `/store/orders/${opts.id ?? "order_1"}`;
    const headers: Record<string, string> = {};
    if (opts.signed) {
      headers[CLIENT_HEADER] = clientHeader(SECRET, {
        address: "203.0.113.9",
        time: Math.floor(Date.now() / 1000),
        method: "GET",
        path,
      });
    }
    return {
      method: "GET",
      originalUrl: path,
      url: path,
      params: opts.id !== undefined ? { id: opts.id } : {},
      headers,
      ip: "203.0.113.9",
      auth_context:
        opts.actorType !== undefined
          ? { actor_type: opts.actorType, actor_id: opts.actorId }
          : undefined,
      scope: { resolve: () => ({ graph: opts.graph ?? (async () => ({ data: [] })) }) },
    } as unknown as MedusaRequest;
  };

  it("extracts registered owner only when customer.has_account is true", () => {
    expect(ownerOfRow(undefined)).toBeNull();
    expect(ownerOfRow({ customer_id: "cus_guest", customer: { has_account: false } })).toBeNull();
    expect(ownerOfRow({ customer_id: "cus_guest", customer: null })).toBeNull();
    expect(ownerOfRow({ customer_id: "cus_1", customer: { has_account: true } })).toBe("cus_1");
  });

  it("allows registered orders only for the owning customer", () => {
    const prevSecret = process.env.STOREFRONT_SIGNING_SECRET;
    process.env.STOREFRONT_SIGNING_SECRET = SECRET;
    try {
      expect(canReadOrder(undefined, makeReq({ actorType: "customer", actorId: "cus_1" }))).toBe(
        false,
      );
      expect(
        canReadOrder({ owner: "cus_1" }, makeReq({ actorType: "customer", actorId: "cus_1" })),
      ).toBe(true);
      expect(
        canReadOrder({ owner: "cus_1" }, makeReq({ actorType: "customer", actorId: "cus_2" })),
      ).toBe(false);
      expect(
        canReadOrder({ owner: "cus_1" }, makeReq({ actorType: "user", actorId: "cus_1" })),
      ).toBe(false);
      expect(canReadOrder({ owner: "cus_1" }, makeReq({ signed: true }))).toBe(false);
    } finally {
      if (prevSecret === undefined) delete process.env.STOREFRONT_SIGNING_SECRET;
      else process.env.STOREFRONT_SIGNING_SECRET = prevSecret;
    }
  });

  it("requires a storefront signature for guest orders when signing secret or deploy env is set", () => {
    const prevSecret = process.env.STOREFRONT_SIGNING_SECRET;
    const prevDeployEnv = process.env.DEPLOY_ENV;
    try {
      process.env.STOREFRONT_SIGNING_SECRET = SECRET;
      expect(canReadOrder({ owner: null }, makeReq({ signed: false }))).toBe(false);
      expect(canReadOrder({ owner: null }, makeReq({ signed: true }))).toBe(true);

      delete process.env.STOREFRONT_SIGNING_SECRET;
      delete process.env.DEPLOY_ENV;
      expect(canReadOrder({ owner: null }, makeReq({ signed: false }))).toBe(true);

      process.env.DEPLOY_ENV = "staging";
      expect(canReadOrder({ owner: null }, makeReq({ signed: false }))).toBe(false);
    } finally {
      if (prevSecret === undefined) delete process.env.STOREFRONT_SIGNING_SECRET;
      else process.env.STOREFRONT_SIGNING_SECRET = prevSecret;
      if (prevDeployEnv === undefined) delete process.env.DEPLOY_ENV;
      else process.env.DEPLOY_ENV = prevDeployEnv;
    }
  });

  it("rejects unauthorized or missing orders with NOT_FOUND in guardOrderRead", async () => {
    const prevSecret = process.env.STOREFRONT_SIGNING_SECRET;
    process.env.STOREFRONT_SIGNING_SECRET = SECRET;
    try {
      const next = jest.fn() as unknown as MedusaNextFunction;
      await expect(
        guardOrderRead(makeReq({ id: "order_missing" }), {} as MedusaResponse, next),
      ).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND });

      const foreignReq = makeReq({
        id: "order_1",
        actorType: "customer",
        actorId: "cus_other",
        graph: async () => ({
          data: [{ id: "order_1", customer_id: "cus_1", customer: { has_account: true } }],
        }),
      });
      await expect(guardOrderRead(foreignReq, {} as MedusaResponse, next)).rejects.toMatchObject({
        type: MedusaError.Types.NOT_FOUND,
      });

      const ownerReq = makeReq({
        id: "order_1",
        actorType: "customer",
        actorId: "cus_1",
        graph: async () => ({
          data: [{ id: "order_1", customer_id: "cus_1", customer: { has_account: true } }],
        }),
      });
      await guardOrderRead(ownerReq, {} as MedusaResponse, next);
      expect(next).toHaveBeenCalledTimes(1);
    } finally {
      if (prevSecret === undefined) delete process.env.STOREFRONT_SIGNING_SECRET;
      else process.env.STOREFRONT_SIGNING_SECRET = prevSecret;
    }
  });
});
