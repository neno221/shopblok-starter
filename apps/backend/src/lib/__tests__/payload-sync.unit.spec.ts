import { readFileSync } from "node:fs";

import { createPayloadClient, PayloadRequestError, toQuery } from "../../modules/payload/client";
import {
  categoryDocument,
  collectionDocument,
  parentsFirst,
  productDocument,
  SYNCED_FIELDS,
  type MedusaCategory,
  type MedusaCollection,
  type MedusaProduct,
  type SyncDocument,
} from "../../modules/payload/mapping";
import PayloadModuleService, { isStaleUpdate, type Listed } from "../../modules/payload/service";
import { MemorySyncStateStore } from "../../modules/payload/state";
import { needsWrite } from "../payload-sync";
import { PAYLOAD_SYNC_EVENTS } from "../../subscribers/payload-sync";

/**
 * T60 (D75): the mapping against the shared fixture, which the storefront's collection test reads
 * too (`apps/storefront/src/payload/collections/synced.test.ts`). A field renamed or left out here
 * fails this test; the same change on the Payload side fails that one.
 */
const fixture = JSON.parse(
  readFileSync(require.resolve("@shopblok/fixtures/sync/documents.json"), "utf8"),
) as {
  medusa: {
    products: MedusaProduct[];
    categories: MedusaCategory[];
    collections: MedusaCollection[];
  };
  documents: Record<"products" | "categories" | "collections", SyncDocument[]>;
};

describe("the mapping (shared fixture)", () => {
  it("makes the fixture's products, categories and collections of Medusa's records", () => {
    expect(fixture.medusa.products.map(productDocument)).toEqual(fixture.documents.products);
    expect(fixture.medusa.categories.map(categoryDocument)).toEqual(fixture.documents.categories);
    expect(fixture.medusa.collections.map(collectionDocument)).toEqual(
      fixture.documents.collections,
    );
  });

  it("writes exactly the synced fields each collection lists", () => {
    for (const [collection, documents] of Object.entries(fixture.documents)) {
      for (const document of documents) {
        expect(
          [...Object.keys(document.fields), ...Object.keys(document.references)].sort(),
        ).toEqual([...SYNCED_FIELDS[collection as keyof typeof SYNCED_FIELDS]].sort());
      }
    }
  });

  it("carries no market data: the market map is Medusa's, not Payload's (D95)", () => {
    expect(Object.keys(fixture)).toEqual(["$comment", "medusa", "documents"]);
    expect(Object.keys(fixture.medusa).sort()).toEqual(["categories", "collections", "products"]);
  });

  it("reads timestamps as Medusa's modules return them (Date) and as HTTP does (string)", () => {
    const [record] = fixture.medusa.products;
    expect(productDocument({ ...record, updated_at: new Date(record.updated_at) })).toEqual(
      productDocument(record),
    );
  });

  it("puts parents before their children", () => {
    const [tops, shirts] = fixture.documents.categories;
    const tees: SyncDocument = {
      fields: { ...shirts.fields, medusaId: "pcat_tees" },
      references: { parent: shirts.fields.medusaId },
    };
    expect(parentsFirst([tees, shirts, tops]).map((document) => document.fields.medusaId)).toEqual([
      tops.fields.medusaId,
      shirts.fields.medusaId,
      "pcat_tees",
    ]);
  });
});

describe("needsWrite (the reconcile's comparison)", () => {
  const [shirt] = fixture.documents.products;
  const [, shirts] = fixture.documents.categories;
  const stored: Listed = {
    id: 12,
    medusaId: shirts.fields.medusaId,
    title: shirts.fields.title as string,
    handle: shirts.fields.handle as string,
    rank: shirts.fields.rank as number,
    medusaUpdatedAt: "2026-10-21T10:00:00.000Z",
    deletedInMedusa: false,
    parent: 11,
  };
  const storedProduct: Listed = {
    id: 21,
    medusaId: shirt.fields.medusaId,
    title: shirt.fields.title as string,
    handle: shirt.fields.handle as string,
    thumbnail: shirt.fields.thumbnail as string | null,
    medusaUpdatedAt: shirt.fields.medusaUpdatedAt as string | null,
    deletedInMedusa: false,
    parent: null,
  };
  const ids = new Map([["11", "pcat_01SYNCTOPS"]]);

  it("creates a record Payload lacks and leaves a matching one", () => {
    expect(needsWrite(shirts, undefined, ids)).toBe("create");
    expect(needsWrite(shirts, stored, ids)).toBeNull();
    expect(needsWrite(shirt, storedProduct, ids)).toBeNull();
  });

  it("updates a record changed since (by time, not text), deleted or restored, or moved", () => {
    expect(
      needsWrite(shirts, { ...stored, medusaUpdatedAt: "2026-10-21T10:00:01.000Z" }, ids),
    ).toBe("update");
    expect(needsWrite(shirts, { ...stored, medusaUpdatedAt: "2026-10-21T10:00:00Z" }, ids)).toBe(
      null,
    );
    expect(needsWrite(shirts, { ...stored, medusaUpdatedAt: null }, ids)).toBe("update");
    expect(needsWrite(shirts, { ...stored, deletedInMedusa: true }, ids)).toBe("update");
    expect(needsWrite(shirts, { ...stored, parent: null }, ids)).toBe("update");
    expect(needsWrite(shirts, { ...stored, parent: 99 }, ids)).toBe("update");
  });

  it("heals field drift in title, handle, thumbnail, and rank even when medusaUpdatedAt matches (LOG-06)", () => {
    expect(needsWrite(shirts, { ...stored, title: "Drifted" }, ids)).toBe("update");
    expect(needsWrite(shirts, { ...stored, handle: "drifted-handle" }, ids)).toBe("update");
    expect(needsWrite(shirts, { ...stored, rank: 99 }, ids)).toBe("update");
    expect(needsWrite(shirt, { ...storedProduct, title: "Old title" }, ids)).toBe("update");
    expect(needsWrite(shirt, { ...storedProduct, handle: "old-handle" }, ids)).toBe("update");
    expect(needsWrite(shirt, { ...storedProduct, thumbnail: null }, ids)).toBe("update");
    expect(
      needsWrite(shirt, { ...storedProduct, thumbnail: "https://cdn.example.com/other.webp" }, ids),
    ).toBe("update");
  });
});

describe("the subscriber's events (D75)", () => {
  it("covers create, update and delete of each synced type", () => {
    for (const prefix of ["product", "product-category", "product-collection"]) {
      for (const action of ["created", "updated", "deleted"]) {
        expect(PAYLOAD_SYNC_EVENTS[`${prefix}.${action}`]).toBeDefined();
      }
    }
  });

  it("does not follow regions or store locales into Payload any more (D95)", () => {
    expect(
      Object.keys(PAYLOAD_SYNC_EVENTS).filter((name) => /^(region|store)\./.test(name)),
    ).toEqual([]);
    expect(new Set(Object.values(PAYLOAD_SYNC_EVENTS))).toEqual(
      new Set(["products", "categories", "collections"]),
    );
  });
});

describe("the Payload client", () => {
  const ok = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

  it("writes `where` and `select` as Payload's query string", () => {
    expect(toQuery({ where: { medusaId: { equals: "prod_1" } }, select: { a: true } })).toEqual([
      "where%5BmedusaId%5D%5Bequals%5D=prod_1",
      "select%5Ba%5D=true",
    ]);
  });

  it("signs in with the integration's API key, never a query flag", async () => {
    const send = jest.fn(() => ok({ docs: [], hasNextPage: false, totalDocs: 0 }));
    const client = createPayloadClient({
      serverUrl: "http://payload.test/",
      apiKey: "key-1",
      fetch: send as unknown as typeof fetch,
    });
    await client.find("products", { where: { medusaId: { equals: "prod_1" } }, limit: 1 });
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "http://payload.test/api/products?depth=0&where%5BmedusaId%5D%5Bequals%5D=prod_1&limit=1",
    );
    expect(init.headers).toEqual({ Authorization: "integrations API-Key key-1" });
    expect(init.redirect).toBe("manual");
    expect(url).not.toContain("is_from_medusa");
  });

  it("names Payload's own error, and refuses an answer of the wrong shape", async () => {
    const failing = createPayloadClient({
      serverUrl: "http://payload.test",
      apiKey: "key-1",
      fetch: (() => ok({ errors: [{ message: "You are not allowed" }] }, 403)) as typeof fetch,
    });
    await expect(failing.create("products", {})).rejects.toThrow(
      "POST /products: Payload answered 403: You are not allowed",
    );
    const odd = createPayloadClient({
      serverUrl: "http://payload.test",
      apiKey: "key-1",
      fetch: (() => ok({ nothing: true })) as typeof fetch,
    });
    await expect(odd.update("products", 1, {})).rejects.toBeInstanceOf(PayloadRequestError);
  });

  it("rejects non-http(s) serverUrls, path traversal, and redirects (SEC-23)", async () => {
    expect(() => createPayloadClient({ serverUrl: "ftp://payload.test", apiKey: "k" })).toThrow(
      /http\(s\) URL/,
    );
    expect(() =>
      createPayloadClient({ serverUrl: "https://user:pass@payload.test", apiKey: "k" }),
    ).toThrow(/without credentials/);
    expect(() =>
      createPayloadClient({ serverUrl: "https://payload.test?token=1", apiKey: "k" }),
    ).toThrow(/without credentials, query, or fragment/);
    expect(() =>
      createPayloadClient({ serverUrl: "https://payload.test#frag", apiKey: "k" }),
    ).toThrow(/without credentials, query, or fragment/);

    const send = jest.fn(() => Promise.resolve(new Response(null, { status: 302 })));
    const client = createPayloadClient({
      serverUrl: "http://payload.test",
      apiKey: "key-1",
      fetch: send as unknown as typeof fetch,
    });
    await expect(client.find("../users")).rejects.toThrow(/Invalid Payload collection/);
    await expect(client.update("products", "1/../../users", {})).rejects.toThrow(
      /Invalid Payload id/,
    );
    expect(send).not.toHaveBeenCalled();

    await expect(client.find("products")).rejects.toThrow(/refused redirect \(302\)/);
    expect((send.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe("manual");
  });
});

describe("PayloadModuleService (LOG-06, LOG-18, ARCH-06)", () => {
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as never;

  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

  const makeService = (send: jest.Mock) =>
    new PayloadModuleService(
      { logger },
      {
        serverUrl: "http://payload.test",
        apiKey: "key-1",
        fetch: send as unknown as typeof fetch,
      },
    );

  const [shirt] = fixture.documents.products;

  it("skips stale out-of-order writes and allows equal or newer medusaUpdatedAt (LOG-06)", async () => {
    expect(isStaleUpdate("2026-10-28T10:00:00.000Z", "2026-10-28T09:59:59.000Z")).toBe(true);
    expect(isStaleUpdate("2026-10-28T10:00:00.000Z", "2026-10-28T10:00:00.000Z")).toBe(false);
    expect(isStaleUpdate("2026-10-28T10:00:00.000Z", "2026-10-28T10:00:01.000Z")).toBe(false);
    expect(isStaleUpdate(null, "2026-10-28T09:00:00.000Z")).toBe(false);

    const send = jest.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "GET") {
        return json({
          docs: [
            {
              id: 7,
              ...shirt.fields,
              title: "Newer title",
              medusaUpdatedAt: "2026-10-28T12:00:00.000Z",
            },
          ],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      throw new Error(`unexpected ${init?.method}`);
    });
    const service = makeService(send);
    const written = await service.writeDocument("products", shirt);
    expect(written).toEqual({ id: 7, previous: null, skipped: true });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("retries 409 and 400 unique collisions as update while checking monotonicity (LOG-06)", async () => {
    for (const collisionStatus of [409, 400] as const) {
      let reads = 0;
      const methods: string[] = [];
      const send = jest.fn(async (_url: string, init?: RequestInit) => {
        methods.push(init?.method ?? "GET");
        if (init?.method === "GET") {
          reads++;
          // First GET (findByMedusaId) and second GET (findSoftDeletedByHandle) return empty;
          // third GET after collision returns the concurrently created doc.
          if (reads < 3) {
            return json({ docs: [], hasNextPage: false, totalDocs: 0 });
          }
          return json({
            docs: [
              {
                id: 42,
                ...shirt.fields,
                title: "Initial",
                medusaUpdatedAt: "2026-10-28T09:00:00.000Z",
              },
            ],
            hasNextPage: false,
            totalDocs: 1,
          });
        }
        if (init?.method === "POST") {
          return json({ errors: [{ message: "medusaId must be unique" }] }, collisionStatus);
        }
        if (init?.method === "PATCH") {
          return json({ doc: { id: 42, ...shirt.fields } });
        }
        throw new Error(`unexpected ${init?.method}`);
      });

      const service = makeService(send);
      const written = await service.writeDocument("products", shirt);
      expect(written.id).toBe(42);
      expect(written.skipped).toBe(false);
      expect(written.previous).toMatchObject({ title: "Initial" });
      expect(methods).toEqual(["GET", "GET", "POST", "GET", "PATCH"]);
    }
  });

  it("re-attaches a live document to a soft-deleted doc sharing its handle (LOG-18)", async () => {
    const patches: Record<string, unknown>[] = [];
    const send = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "GET" && url.includes("medusaId")) {
        return json({ docs: [], hasNextPage: false, totalDocs: 0 });
      }
      if (init?.method === "GET" && url.includes("deletedInMedusa")) {
        return json({
          docs: [
            {
              id: 55,
              medusaId: "prod_OLD",
              title: "Old linen shirt",
              handle: shirt.fields.handle,
              thumbnail: null,
              deletedInMedusa: true,
              medusaUpdatedAt: "2026-10-20T00:00:00.000Z",
              syncedAt: "2026-10-20T00:00:00.000Z",
            },
          ],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      if (init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return json({ doc: { id: 55, ...shirt.fields } });
      }
      throw new Error(`unexpected ${init?.method} ${url}`);
    });
    const service = makeService(send);
    const written = await service.writeDocument("products", shirt);
    expect(written.id).toBe(55);
    expect(written.skipped).toBe(false);
    expect(written.previous).toMatchObject({ medusaId: "prod_OLD", deletedInMedusa: true });
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({
      medusaId: shirt.fields.medusaId,
      handle: shirt.fields.handle,
      deletedInMedusa: false,
    });
  });

  it("persists medusaUpdatedAt on markDeleted and skips stale deletes (LOG-06)", async () => {
    const patches: Record<string, unknown>[] = [];
    let storedUpdatedAt = "2026-10-28T09:00:00.000Z";
    const send = jest.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "GET") {
        return json({
          docs: [
            {
              id: 88,
              medusaId: "prod_del",
              title: "Del",
              handle: "del",
              thumbnail: null,
              deletedInMedusa: false,
              medusaUpdatedAt: storedUpdatedAt,
            },
          ],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      if (init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return json({ doc: { id: 88, deletedInMedusa: true } });
      }
      throw new Error(`unexpected ${init?.method}`);
    });
    const service = makeService(send);

    // Stale delete is skipped.
    const stale = await service.markDeleted("products", "prod_del", "2026-10-28T08:00:00.000Z");
    expect(stale).toEqual({ id: 88, previous: null, skipped: true });
    expect(patches).toHaveLength(0);

    // Fresh delete writes deletedInMedusa + medusaUpdatedAt.
    storedUpdatedAt = "2026-10-28T09:00:00.000Z";
    const fresh = await service.markDeleted("products", "prod_del", "2026-10-28T10:00:00.000Z");
    expect(fresh?.skipped).toBe(false);
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({
      deletedInMedusa: true,
      medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
    });
  });

  it("captures previous references in linkReferences and skips stale link writes (LOG-06)", async () => {
    const patches: Record<string, unknown>[] = [];
    const send = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "GET" && url.includes("pcat_child")) {
        return json({
          docs: [
            {
              id: 12,
              medusaId: "pcat_child",
              parent: 10,
              medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
            },
          ],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      if (init?.method === "GET" && url.includes("pcat_new_parent")) {
        return json({
          docs: [{ id: 11, medusaId: "pcat_new_parent" }],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      if (init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return json({ doc: { id: 12, parent: 11 } });
      }
      throw new Error(`unexpected ${init?.method} ${url}`);
    });
    const service = makeService(send);

    const stale = await service.linkReferences(
      "categories",
      12,
      { parent: "pcat_new_parent" },
      { medusaId: "pcat_child", medusaUpdatedAt: "2026-10-28T09:00:00.000Z" },
    );
    expect(stale).toEqual({ missing: [], previous: null, skipped: true });
    expect(patches).toHaveLength(0);

    const linked = await service.linkReferences(
      "categories",
      12,
      { parent: "pcat_new_parent" },
      { medusaId: "pcat_child", medusaUpdatedAt: "2026-10-28T10:00:00.000Z" },
    );
    expect(linked).toEqual({ missing: [], previous: { parent: 10 }, skipped: false });
    expect(patches).toEqual([{ parent: 11 }]);
  });

  it("streams listDocumentPages by keyset with all SYNCED_FIELDS selected (ARCH-06)", async () => {
    const urls: string[] = [];
    const send = jest.fn(async (url: string) => {
      urls.push(url);
      if (url.includes("greater_than")) {
        return json({
          docs: [
            {
              id: 3,
              medusaId: "prod_3",
              title: "Three",
              handle: "three",
              thumbnail: null,
              deletedInMedusa: false,
              medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
            },
          ],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      return json({
        docs: [
          {
            id: 1,
            medusaId: "prod_1",
            title: "One",
            handle: "one",
            thumbnail: "https://cdn.example.com/1.webp",
            deletedInMedusa: false,
            medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
          },
          {
            id: 2,
            medusaId: "prod_2",
            title: "Two",
            handle: "two",
            thumbnail: null,
            deletedInMedusa: false,
            medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
          },
        ],
        hasNextPage: true,
        totalDocs: 3,
      });
    });
    const service = makeService(send);
    const pages: Listed[][] = [];
    for await (const page of service.listDocumentPages("products", 2)) {
      pages.push(page);
    }
    expect(pages).toHaveLength(2);
    expect(pages[0]![0]).toMatchObject({
      medusaId: "prod_1",
      title: "One",
      handle: "one",
      thumbnail: "https://cdn.example.com/1.webp",
    });
    expect(urls[0]).toContain("select%5Btitle%5D=true");
    expect(urls[0]).toContain("select%5Bhandle%5D=true");
    expect(urls[0]).toContain("select%5Bthumbnail%5D=true");
    expect(urls[1]).toContain("where%5Bid%5D%5Bgreater_than%5D=2");
  });

  it("tracks syncStatus TTL expiration and scoped clearStatus in MemorySyncStateStore (LOG-18)", async () => {
    let clock = 1_000_000;
    const store = new MemorySyncStateStore(() => clock);
    expect(await store.getStatus()).toEqual({ state: "idle", runId: null, startedAt: null });

    await store.setStatus(
      { state: "queued", runId: "run_1", startedAt: "2026-10-28T10:00:00.000Z" },
      5_000,
    );
    expect(await store.getStatus()).toMatchObject({ state: "queued", runId: "run_1" });

    // Wrong runId does not clear another run's status.
    await store.clearStatus("run_other");
    expect((await store.getStatus()).state).toBe("queued");

    // Non-positive or fractional TTL clamps to at least 1 ms (O7).
    await store.setStatus(
      { state: "running", runId: "run_clamped", startedAt: "2026-10-28T10:00:00.000Z" },
      0,
    );
    expect((await store.getStatus()).runId).toBe("run_clamped");
    clock += 1;
    expect(await store.getStatus()).toEqual({ state: "idle", runId: null, startedAt: null });

    // Expired status resets to idle automatically.
    await store.setStatus(
      { state: "queued", runId: "run_2", startedAt: "2026-10-28T10:00:00.000Z" },
      5_000,
    );
    clock += 5_001;
    expect(await store.getStatus()).toEqual({ state: "idle", runId: null, startedAt: null });
  });

  it("accepts Date instances in isStaleUpdate (O5)", () => {
    const older = new Date("2026-10-28T09:00:00.000Z");
    const newer = new Date("2026-10-28T10:00:00.000Z");
    expect(isStaleUpdate(newer, older)).toBe(true);
    expect(isStaleUpdate(older, newer)).toBe(false);
    expect(isStaleUpdate(newer, newer)).toBe(false);
    expect(isStaleUpdate("2026-10-28T10:00:00.000Z", older)).toBe(true);
    expect(isStaleUpdate(newer, new Date("not-a-date"))).toBe(false);
  });

  it("skips client.update in linkReferences when stored references already match (O9)", async () => {
    const patches: unknown[] = [];
    const send = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "GET" && url.includes("pcat_child")) {
        return json({
          docs: [
            {
              id: 12,
              medusaId: "pcat_child",
              parent: 11,
              medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
            },
          ],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      if (init?.method === "GET" && url.includes("pcat_same_parent")) {
        return json({
          docs: [{ id: 11, medusaId: "pcat_same_parent" }],
          hasNextPage: false,
          totalDocs: 1,
        });
      }
      if (init?.method === "PATCH") {
        patches.push(init.body);
        return json({ doc: { id: 12, parent: 11 } });
      }
      throw new Error(`unexpected ${init?.method} ${url}`);
    });
    const service = makeService(send);
    const result = await service.linkReferences(
      "categories",
      12,
      { parent: "pcat_same_parent" },
      { medusaId: "pcat_child", medusaUpdatedAt: "2026-10-28T10:00:00.000Z" },
    );
    expect(result).toEqual({ missing: [], previous: null, skipped: false });
    expect(patches).toHaveLength(0);
  });
});
