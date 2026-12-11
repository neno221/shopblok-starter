/**
 * T60 (D75, D76): the Medusa → Payload sync against a fake Payload that records every request.
 * The events reach Payload through the subscriber, a category's parent arrives as a Payload id,
 * a deleted record is marked and not removed, the workflow's compensation puts a document back
 * when its second write fails, the bulk route answers an admin only, and whether adding a store
 * locale delivers `store.store-locale.created` to a subscriber, and that regions and store locales
 * are no longer written to Payload (T75, D95: the market map is Medusa's), and that the reconcile
 * reads 450 products in pages of 200 and writes every one (T112, D149). SETUP.md, "The Medusa →
 * Payload sync (T60)", lists a mutation that fails each test; "Caching and the reconcile (T112)"
 * has the pages'.
 *
 * Run (the compose stack up, from the repo root):
 *
 *   pnpm --filter @shopblok/backend test:integration:http payload-sync.spec
 */
import { createServer, type IncomingMessage, type Server } from "node:http";

import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { ContainerRegistrationKeys, generateJwtToken, Modules } from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createProductCategoriesWorkflow,
  deleteProductsWorkflow,
  updateRegionsWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";

import { RECONCILE_PAGE_SIZE, reconcile } from "../../src/lib/payload-sync";
import seedMarkets from "../../src/scripts/seed-markets";
import { syncPayloadDocumentWorkflow } from "../../src/workflows/sync-to-payload";
import {
  addStoreLocales,
  createCollection,
  createProduct,
  createCategory,
  seedStore,
  until,
  LINEN_SHIRT,
  SHIRTS_CATEGORY,
} from "./search-locale.fixtures";

jest.setTimeout(180_000);

// The module reads these when the app loads, before any test: a fixed port for the fake.
const PORT = 39871;
const API_KEY = "test-sync-key";
process.env.PAYLOAD_SERVER_URL = `http://127.0.0.1:${PORT}`;
process.env.PAYLOAD_API_KEY = API_KEY;

type Doc = Record<string, unknown> & { id: number };
type Recorded = { method: string; path: string; auth: string | undefined; body: unknown };

/**
 * Payload's REST API as far as the sync uses it: find by `medusaId` (or a page of everything),
 * create, update and delete. `failWhen` makes a request answer 500.
 */
class FakePayload {
  collections: Record<string, Doc[]> = { products: [], categories: [], collections: [] };
  requests: Recorded[] = [];
  failWhen: ((request: Recorded) => boolean) | undefined;
  private next = 1;
  private server: Server | undefined;

  find(collection: string, medusaId: string): Doc | undefined {
    return this.collections[collection]?.find((doc) => doc.medusaId === medusaId);
  }

  async start() {
    this.server = createServer((req, res) => {
      void this.handle(req).then(
        ({ status, body }) => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(body));
        },
        (error: Error) => {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ errors: [{ message: error.message }] }));
        },
      );
    });
    await new Promise<void>((resolve) => this.server!.listen(PORT, "127.0.0.1", resolve));
  }

  async stop() {
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }

  private async handle(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
    const url = new URL(req.url ?? "/", "http://fake");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw === "" ? undefined : (JSON.parse(raw) as Record<string, unknown>);
    const recorded: Recorded = {
      method: req.method ?? "GET",
      path: url.pathname,
      auth: req.headers.authorization,
      body,
    };
    this.requests.push(recorded);
    if (req.headers.authorization !== `integrations API-Key ${API_KEY}`) {
      return { status: 401, body: { errors: [{ message: "Unauthorized" }] } };
    }
    if (this.failWhen?.(recorded)) {
      return { status: 500, body: { errors: [{ message: "fake failure" }] } };
    }

    const [, , collection, id] = url.pathname.split("/");
    const docs = this.collections[collection!];
    if (docs === undefined) return { status: 404, body: { errors: [{ message: "No such" }] } };
    const doc =
      id === undefined ? undefined : docs.find((candidate) => String(candidate.id) === id);

    if (req.method === "GET") {
      let found = [...docs];
      const medusaId = url.searchParams.get("where[medusaId][equals]");
      if (medusaId !== null) found = found.filter((d) => d.medusaId === medusaId);

      const medusaIdIn: string[] = [];
      const idIn: string[] = [];
      for (const [key, value] of url.searchParams.entries()) {
        if (/^where\[medusaId\]\[in\]\[\d+\]$/.test(key)) medusaIdIn.push(value);
        if (/^where\[id\]\[in\]\[\d+\]$/.test(key)) idIn.push(value);
      }
      if (medusaIdIn.length > 0) {
        found = found.filter((d) => medusaIdIn.includes(String(d.medusaId)));
      }
      if (idIn.length > 0) {
        found = found.filter((d) => idIn.includes(String(d.id)));
      }

      const handle = url.searchParams.get("where[handle][equals]");
      if (handle !== null) found = found.filter((d) => d.handle === handle);

      const deletedInMedusa = url.searchParams.get("where[deletedInMedusa][equals]");
      if (deletedInMedusa !== null) {
        found = found.filter((d) => String(Boolean(d.deletedInMedusa)) === deletedInMedusa);
      }

      const greaterThan = url.searchParams.get("where[id][greater_than]");
      if (greaterThan !== null) {
        found = found.filter((d) => Number(d.id) > Number(greaterThan));
      }

      const sort = url.searchParams.get("sort");
      if (sort === "id") found.sort((a, b) => a.id - b.id);
      else if (sort === "-updatedAt") found.sort((a, b) => b.id - a.id);

      const limitParam = url.searchParams.get("limit");
      const limit = limitParam !== null ? Number(limitParam) : found.length;
      const sliced = found.slice(0, limit);
      return {
        status: 200,
        body: {
          docs: sliced,
          hasNextPage: sliced.length < found.length,
          totalDocs: found.length,
        },
      };
    }
    if (req.method === "POST") {
      if (
        body &&
        typeof body.medusaId === "string" &&
        docs.some((candidate) => candidate.medusaId === body.medusaId)
      ) {
        return { status: 409, body: { errors: [{ message: "medusaId already exists" }] } };
      }
      const created = { ...body, id: this.next++ } as Doc;
      docs.push(created);
      return { status: 201, body: { doc: created } };
    }
    if (doc === undefined) return { status: 404, body: { errors: [{ message: "Not found" }] } };
    if (req.method === "PATCH") {
      Object.assign(doc, body);
      return { status: 200, body: { doc } };
    }
    if (req.method === "DELETE") {
      docs.splice(docs.indexOf(doc), 1);
      return { status: 200, body: { doc } };
    }
    return { status: 405, body: { errors: [{ message: "Method not allowed" }] } };
  }
}

const fake = new FakePayload();

/**
 * The writes Payload has had since `before` (an index into `fake.requests`). Reads are left out:
 * the reconcile that runs once 30 s after the server starts (`payload-reconcile-on-start`) reads
 * products, categories and collections, and in a slow run it lands inside a test's window.
 */
function writesSince(before: number) {
  return fake.requests.slice(before).filter((request) => request.method !== "GET");
}

/** A signed-in admin's token, the way the dashboard's session would carry one. */
async function adminToken(container: MedusaContainer): Promise<string> {
  const users = container.resolve(Modules.USER);
  const auth = container.resolve(Modules.AUTH);
  const user = await users.createUsers({ email: `admin-${Date.now()}@example.com` });
  const identity = await auth.createAuthIdentities({
    provider_identities: [{ provider: "emailpass", entity_id: user.email }],
    app_metadata: { user_id: user.id },
  });
  const { http } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig;
  return generateJwtToken(
    { actor_id: user.id, actor_type: "user", auth_identity_id: identity.id, app_metadata: {} },
    { secret: http.jwtSecret, expiresIn: "1h" },
  );
}

beforeAll(() => fake.start());
afterAll(() => fake.stop());

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("T60: the Medusa → Payload sync", () => {
      beforeEach(() => {
        fake.failWhen = undefined;
      });

      it("writes a new product, category and collection with the key, and a parent as an id", async () => {
        const container = getContainer();
        const seeded = await seedStore(container);
        const parentId = await createCategory(container, SHIRTS_CATEGORY, "sync-tops");
        const { result } = await createProductCategoriesWorkflow(container).run({
          input: {
            product_categories: [
              {
                name: "Linen",
                handle: "sync-linen",
                parent_category_id: parentId,
                is_active: true,
              },
            ],
          },
        });
        const childId = result[0]!.id;
        const collectionId = await createCollection(container, "SyncSummer");
        const productId = await createProduct(container, seeded, {
          handle: "sync-linen-shirt",
          text: LINEN_SHIRT,
          categoryId: childId,
          collectionId,
        });

        const { value: child } = await until(
          async () => {
            const doc = fake.find("categories", childId);
            return doc?.parent !== undefined && doc.parent !== null ? doc : undefined;
          },
          { what: "the child category with its parent" },
        );
        const parent = fake.find("categories", parentId)!;
        expect(child).toMatchObject({ handle: "sync-linen", title: "Linen", parent: parent.id });
        const { value: product } = await until(async () => fake.find("products", productId), {
          what: "the product",
        });
        expect(product).toMatchObject({
          handle: "sync-linen-shirt",
          title: LINEN_SHIRT["en-US"].title,
          deletedInMedusa: false,
        });
        expect(typeof product.syncedAt).toBe("string");
        await until(async () => fake.find("collections", collectionId), { what: "the collection" });

        // Every request signed in as the integration; no query-string flag anywhere.
        expect(fake.requests.length).toBeGreaterThan(0);
        for (const request of fake.requests) {
          expect(request.auth).toBe(`integrations API-Key ${API_KEY}`);
          expect(request.path).not.toContain("is_from_medusa");
        }
      });

      it("marks a deleted product, and keeps the document", async () => {
        const container = getContainer();
        const seeded = await seedStore(container);
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, "sync-deleted-cat");
        const collectionId = await createCollection(container, "SyncDeleted");
        const productId = await createProduct(container, seeded, {
          handle: "sync-deleted",
          text: LINEN_SHIRT,
          categoryId,
          collectionId,
        });
        await until(async () => fake.find("products", productId), { what: "the product" });
        await deleteProductsWorkflow(container).run({ input: { ids: [productId] } });
        await until(async () => fake.find("products", productId)?.deletedInMedusa === true, {
          what: "the product marked deleted",
        });
        expect(fake.find("products", productId)).toMatchObject({ handle: "sync-deleted" });
      });

      it("puts the previous document back when the second write fails (compensation)", async () => {
        const container = getContainer();
        await seedStore(container);
        const parentId = await createCategory(container, SHIRTS_CATEGORY, "sync-comp-parent");
        const { result } = await createProductCategoriesWorkflow(container).run({
          input: { product_categories: [{ name: "Before", handle: "sync-comp", is_active: true }] },
        });
        const id = result[0]!.id;
        const before = await until(
          async () => {
            const doc = fake.find("categories", id);
            return doc?.title === "Before" ? { ...doc } : undefined;
          },
          { what: "the category" },
        );

        // The rename arrives, and linking its new parent (the second write) fails.
        fake.failWhen = (request) =>
          request.method === "PATCH" &&
          typeof request.body === "object" &&
          request.body !== null &&
          "parent" in request.body &&
          !("title" in request.body);
        await expect(
          syncPayloadDocumentWorkflow(container).run({
            input: {
              collection: "categories",
              document: {
                fields: {
                  medusaId: id,
                  title: "After",
                  handle: "sync-comp-renamed",
                  rank: 0,
                  deletedInMedusa: false,
                  medusaUpdatedAt: new Date().toISOString(),
                },
                references: { parent: parentId },
              },
            },
          }),
        ).rejects.toMatchObject({ message: expect.stringContaining("fake failure") });
        fake.failWhen = undefined;
        const after = fake.find("categories", id)!;
        expect(after).toMatchObject({
          title: before.value.title,
          handle: before.value.handle,
          medusaUpdatedAt: before.value.medusaUpdatedAt,
        });

        // A document the failed run created is removed again.
        fake.failWhen = (request) => request.method === "PATCH";
        await expect(
          syncPayloadDocumentWorkflow(container).run({
            input: {
              collection: "categories",
              document: {
                fields: {
                  medusaId: "pcat_never",
                  title: "Never",
                  handle: "never",
                  rank: 0,
                  deletedInMedusa: false,
                  medusaUpdatedAt: new Date().toISOString(),
                },
                references: { parent: parentId },
              },
            },
          }),
        ).rejects.toMatchObject({ message: expect.stringContaining("fake failure") });
        fake.failWhen = undefined;
        expect(fake.find("categories", "pcat_never")).toBeUndefined();
      });

      it("writes nothing to Payload when a region's countries change (T75: the map is Medusa's)", async () => {
        const container = getContainer();
        const seeded = await seedStore(container);
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const { data } = await query.graph({
          entity: "region",
          fields: ["countries.iso_2"],
          filters: { id: seeded.regionId },
        });
        const countries = (data[0]!.countries ?? []).flatMap((c) => (c?.iso_2 ? [c.iso_2] : []));
        await new Promise((resolve) => setTimeout(resolve, 500));
        const before = fake.requests.length;
        await updateRegionsWorkflow(container).run({
          input: {
            selector: { id: seeded.regionId },
            update: { countries: [...countries, "at"] },
          },
        });
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        expect(writesSince(before)).toEqual([]);
      });

      it("reconciles 450 products in pages of 200, none read twice and none left out (T112)", async () => {
        const container = getContainer();
        const products = container.resolve(Modules.PRODUCT);
        const created = await products.createProducts(
          Array.from({ length: 450 }, (_, i) => ({
            title: `Reconcile ${i}`,
            handle: `reconcile-${String(i).padStart(3, "0")}`,
            status: "published" as const,
          })),
        );
        const ids = new Set(created.map((product) => product.id));
        // The subscriber writes each one as its event arrives; wait for that, then lose them all
        // in Payload (and keep one Medusa never had), as a Payload restored from an old backup would.
        await until(async () => [...ids].every((id) => fake.find("products", id) !== undefined), {
          what: "the subscriber's 450 writes",
          timeoutMs: 120_000,
        });
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        fake.collections.products = [
          { id: 999_999, medusaId: "prod_gone", deletedInMedusa: false, medusaUpdatedAt: null },
        ];

        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const graph = query.graph.bind(query);
        const reads: { filters: unknown; pagination: unknown; rows: number; ids: string[] }[] = [];
        const spy = jest.spyOn(query, "graph").mockImplementation(async (input, options) => {
          const result = await graph(input as never, options as never);
          if ((input as { entity: string }).entity === "product") {
            const rows = result.data as { id: string }[];
            reads.push({
              filters: (input as { filters?: unknown }).filters,
              pagination: (input as { pagination?: unknown }).pagination,
              rows: rows.length,
              ids: rows.map((row) => row.id),
            });
          }
          return result;
        });
        let run: Awaited<ReturnType<typeof reconcile>>;
        try {
          run = await reconcile(container, { kind: "reconcile" });
        } finally {
          spy.mockRestore();
        }

        const read = reads.flatMap((each) => each.ids);
        expect(Math.max(...reads.map((each) => each.rows))).toBeLessThanOrEqual(
          RECONCILE_PAGE_SIZE,
        );
        expect(reads.length).toBeGreaterThanOrEqual(3);
        expect(new Set(read).size).toBe(read.length);
        expect([...read].sort()).toEqual(read);
        for (const id of ids) expect(read).toContain(id);
        expect(run?.collections.products).toMatchObject({
          created: read.length,
          deleted: 1,
          failed: 0,
        });
        for (const id of ids) expect(fake.find("products", id)).toBeDefined();
        expect(fake.find("products", "prod_gone")).toMatchObject({ deletedInMedusa: true });
      });

      it("answers the bulk route with 202 Accepted for an admin's token only, and settles status on GET (ARCH-06)", async () => {
        const container = getContainer();
        const anyStatus = { validateStatus: () => true };
        expect((await api.post("/admin/payload/sync", {}, anyStatus)).status).toBe(401);

        const { result } = await createApiKeysWorkflow(container).run({
          input: { api_keys: [{ title: "sync-test", type: "secret", created_by: "" }] },
        });
        const basic = Buffer.from(`${result[0]!.token}:`).toString("base64");
        const withKey = await api.post(
          "/admin/payload/sync",
          {},
          { headers: { authorization: `Basic ${basic}` }, ...anyStatus },
        );
        expect(withKey.status).toBe(401);

        const token = await adminToken(container);
        const response = await api.post(
          "/admin/payload/sync",
          {},
          { headers: { authorization: `Bearer ${token}` } },
        );
        expect(response.status).toBe(202);
        expect(response.data).toMatchObject({
          accepted: true,
          already_running: false,
          status: "queued",
        });
        expect(typeof response.data.run_id).toBe("string");

        const { value: settled } = await until(
          async () => {
            const last = await api.get("/admin/payload/sync", {
              headers: { authorization: `Bearer ${token}` },
            });
            return last.data.status === "idle" && last.data.last_run?.runId === response.data.run_id
              ? last.data
              : undefined;
          },
          { what: "async bulk sync to complete", timeoutMs: 30_000 },
        );
        expect(settled).toMatchObject({
          configured: true,
          status: "idle",
          active_run: null,
          last_run: { kind: "bulk", runId: response.data.run_id },
        });
        expect(settled.last_run).not.toHaveProperty("markets");
        expect(settled.last_run.collections.products).toHaveProperty("relinkFailed", 0);
      });

      it("guards medusaUpdatedAt monotonicity and re-attaches soft-deleted handles preserving CMS content (LOG-06, LOG-18)", async () => {
        const container = getContainer();
        const seeded = await seedStore(container);
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, "reattach-cat");
        const collectionId = await createCollection(container, "ReattachCol");
        const firstId = await createProduct(container, seeded, {
          handle: "reattach-shirt",
          text: LINEN_SHIRT,
          categoryId,
          collectionId,
        });
        const { value: created } = await until(async () => fake.find("products", firstId), {
          what: "initial product sync",
        });
        // Simulate CMS editor content authored on the Payload document.
        created.richDescription = { note: "Keep me across recreate" };

        // Out-of-order stale update must not overwrite the newer title/timestamp.
        const staleAt = new Date(
          Date.parse(String(created.medusaUpdatedAt)) - 60_000,
        ).toISOString();
        const { result: staleResult } = await syncPayloadDocumentWorkflow(container).run({
          input: {
            collection: "products",
            document: {
              fields: {
                medusaId: firstId,
                title: "Stale Title Should Not Win",
                handle: "reattach-shirt",
                thumbnail: null,
                deletedInMedusa: false,
                medusaUpdatedAt: staleAt,
              },
              references: {},
            },
          },
        });
        expect(staleResult.skipped).toBe(true);
        expect(fake.find("products", firstId)?.title).toBe(LINEN_SHIRT["en-US"].title);

        // Delete the product in Medusa -> Payload soft-deletes it and keeps medusaUpdatedAt.
        await deleteProductsWorkflow(container).run({ input: { ids: [firstId] } });
        await until(async () => fake.find("products", firstId)?.deletedInMedusa === true, {
          what: "soft delete before recreate",
        });
        const deletedDoc = fake.find("products", firstId)!;
        expect(typeof deletedDoc.medusaUpdatedAt).toBe("string");

        // Recreate a new product with the same handle -> re-attaches to the existing Payload doc id!
        const secondId = await createProduct(container, seeded, {
          handle: "reattach-shirt",
          text: LINEN_SHIRT,
          categoryId,
          collectionId,
        });
        const { value: reattached } = await until(async () => fake.find("products", secondId), {
          what: "re-attached product sync",
        });
        expect(reattached.id).toBe(created.id);
        expect(reattached.deletedInMedusa).toBe(false);
        expect(reattached.richDescription).toEqual({ note: "Keep me across recreate" });
      });

      it("a new store locale (store.store-locale.created) reaches subscribers, writes nothing to Payload, and the markets seed keeps it", async () => {
        const container = getContainer();
        await seedStore(container);
        const bus = container.resolve(Modules.EVENT_BUS);
        const seen: string[] = [];
        for (const name of [
          "store.store-locale.created",
          "store-locale.created",
          "store.updated",
        ]) {
          bus.subscribe(name, async () => {
            seen.push(name);
          });
        }
        const before = fake.requests.length;
        await addStoreLocales(container, ["it-IT"]);
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        // Recorded in SETUP.md, "The Medusa → Payload sync (T60)": the store module's own event
        // arrives, once per locale the store then has (its update replaces every row); there is
        // no `store.updated` and no unprefixed name.
        expect(new Set(seen)).toEqual(new Set(["store.store-locale.created"]));
        expect(writesSince(before)).toEqual([]);

        // D76: the markets seed (a second `pnpm bootstrap`) adds locales and keeps this one.
        await seedMarkets({ container, args: [] } as never);
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const { data: stores } = await query.graph({
          entity: "store",
          fields: ["supported_locales.locale_code"],
        });
        expect((stores[0]!.supported_locales ?? []).map((locale) => locale?.locale_code)).toContain(
          "it-IT",
        );
      });
    });
  },
});
