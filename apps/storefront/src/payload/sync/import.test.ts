import fixture from "@shopblok/fixtures/sync/documents.json";
import type { Payload, TypedUser } from "payload";
import { describe, expect, it } from "vitest";
import { importFromMedusa, type SyncDocument, type SyncExport } from "./import";

type WhereClause = Record<string, unknown>;
type FindArgs = {
  collection: string;
  where?: WhereClause;
  limit?: number;
  page?: number;
  pagination?: boolean;
  sort?: string;
  select?: Record<string, boolean>;
  overrideAccess?: unknown;
  user?: unknown;
};

function matchesWhere(row: Record<string, unknown>, where: WhereClause | undefined): boolean {
  if (!where) return true;
  if (Array.isArray(where.and)) {
    return where.and.every((clause) => matchesWhere(row, clause as WhereClause));
  }
  return Object.entries(where).every(([field, condition]) => {
    if (condition === null || typeof condition !== "object") return true;
    const ops = condition as Record<string, unknown>;
    const value = row[field];
    if ("equals" in ops) return value === ops.equals;
    if ("not_equals" in ops) return value !== ops.not_equals;
    if ("in" in ops && Array.isArray(ops.in)) return ops.in.includes(value);
    if ("greater_than" in ops) return Number(value) > Number(ops.greater_than);
    return true;
  });
}

function projectRow(
  row: Record<string, unknown> & { id: number },
  select?: Record<string, boolean>,
): Record<string, unknown> & { id: number } {
  if (!select) return { ...row };
  const projected: Record<string, unknown> & { id: number } = { id: row.id };
  for (const [key, include] of Object.entries(select)) {
    if (include && key in row) projected[key] = row[key];
  }
  return projected;
}

/** Payload's Local API as far as the import uses it, in memory, recording each call's access and query shape. */
function fakePayload() {
  const rows: Record<string, (Record<string, unknown> & { id: number })[]> = {
    products: [],
    categories: [],
    collections: [],
  };
  let next = 1;
  const calls: ({ op: string; overrideAccess?: unknown; user?: unknown } & Partial<FindArgs>)[] =
    [];
  const record = (op: string, args: object) => calls.push({ op, ...(args as Partial<FindArgs>) });
  const payload = {
    find: async (args: FindArgs) => {
      record("find", args);
      let matched = rows[args.collection]!.filter((row) => matchesWhere(row, args.where));
      if (args.sort === "id") {
        matched = [...matched].sort((a, b) => a.id - b.id);
      } else if (args.sort === "-updatedAt") {
        matched = [...matched].sort((a, b) => b.id - a.id);
      }
      const limit = args.limit ?? matched.length;
      const page = args.page ?? 1;
      const start = (page - 1) * limit;
      const slice = matched.slice(start, start + limit);
      return {
        docs: slice.map((row) => projectRow(row, args.select)),
        hasNextPage: start + slice.length < matched.length,
        totalDocs: matched.length,
      };
    },
    create: async (args: { collection: string; data: Record<string, unknown> }) => {
      record("create", args);
      const row = { ...args.data, id: next++ };
      rows[args.collection]!.push(row);
      return { ...row };
    },
    update: async (args: { collection: string; id: number; data: Record<string, unknown> }) => {
      record("update", args);
      const row = rows[args.collection]!.find((candidate) => candidate.id === args.id)!;
      Object.assign(row, args.data);
      return { ...row };
    },
  };
  return { payload: payload as unknown as Payload, rows, calls };
}

const sync = { collection: "integrations", id: 1, role: "medusa-sync" } as unknown as TypedUser;
const exported: SyncExport = {
  exportedAt: "2026-10-28T12:00:00.000Z",
  documents: fixture.documents as SyncExport["documents"],
};

describe("importFromMedusa (bootstrap's first sync)", () => {
  it("writes the fixture's documents, the parents as Payload ids", async () => {
    const fake = fakePayload();
    const counts = await importFromMedusa(fake.payload, sync, exported);
    expect(counts).toEqual({
      created: 5,
      updated: 0,
      deleted: 0,
      unchanged: 0,
    });
    const tops = fake.rows.categories!.find((row) => row.medusaId === "pcat_01SYNCTOPS")!;
    const shirts = fake.rows.categories!.find((row) => row.medusaId === "pcat_01SYNCSHIRTS")!;
    expect(shirts.parent).toBe(tops.id);
    expect(tops.parent).toBeUndefined();
    expect(fake.rows.products!.map((row) => row.handle)).toEqual(["linen-shirt", "wool-scarf"]);
  });

  it("does not touch Payload's globals: the market map is Medusa's (D95)", async () => {
    const fake = fakePayload();
    await importFromMedusa(fake.payload, sync, exported);
    expect(fake.calls.map((call) => call.op)).not.toContain("findGlobal");
    expect(fake.calls.map((call) => call.op)).not.toContain("updateGlobal");
  });

  it("writes as the integration, with access control on", async () => {
    const fake = fakePayload();
    await importFromMedusa(fake.payload, sync, exported);
    for (const call of fake.calls)
      expect(call).toMatchObject({ overrideAccess: false, user: sync });
  });

  it("never uses pagination: false and always passes select projections (ARCH-06)", async () => {
    const fake = fakePayload();
    await importFromMedusa(fake.payload, sync, exported);
    const finds = fake.calls.filter((call) => call.op === "find");
    expect(finds.length).toBeGreaterThan(0);
    for (const find of finds) {
      expect(find.pagination).not.toBe(false);
      expect(find.select).toBeDefined();
      expect(find.select).not.toHaveProperty("richDescription");
      expect(find.select).not.toHaveProperty("sections");
    }
  });

  it("changes nothing on a second run", async () => {
    const fake = fakePayload();
    await importFromMedusa(fake.payload, sync, exported);
    expect(await importFromMedusa(fake.payload, sync, exported)).toEqual({
      created: 0,
      updated: 0,
      deleted: 0,
      unchanged: 5,
    });
  });

  it("marks what Medusa no longer has, and writes a rename", async () => {
    const fake = fakePayload();
    await importFromMedusa(fake.payload, sync, exported);
    const [shirt] = exported.documents.products;
    const renamed: SyncExport = {
      ...exported,
      documents: {
        ...exported.documents,
        products: [{ ...shirt!, fields: { ...shirt!.fields, title: "Linen shirt II" } }],
      },
    };
    expect(await importFromMedusa(fake.payload, sync, renamed)).toMatchObject({
      updated: 1,
      deleted: 0,
      unchanged: 3,
    });
    // The scarf was deleted in Medusa already; a product missing from the export is marked.
    const gone: SyncExport = { ...exported, documents: { ...exported.documents, products: [] } };
    expect((await importFromMedusa(fake.payload, sync, gone)).deleted).toBe(1);
    expect(fake.rows.products!.every((row) => row.deletedInMedusa === true)).toBe(true);
    expect(fake.rows.products).toHaveLength(2);
  });

  it("paginates upserts and keyset-paginated deletes across multiple pages without skipping rows (ARCH-06)", async () => {
    const fake = fakePayload();
    const products: SyncDocument[] = Array.from({ length: 5 }, (_, i) => ({
      fields: {
        medusaId: `prod_${i}`,
        title: `Product ${i}`,
        handle: `product-${i}`,
        thumbnail: null,
        deletedInMedusa: false,
        medusaUpdatedAt: "2026-10-28T10:00:00.000Z",
      },
      references: {},
    }));
    const initial = await importFromMedusa(
      fake.payload,
      sync,
      { documents: { products, categories: [], collections: [] } },
      2,
    );
    expect(initial).toEqual({ created: 5, updated: 0, deleted: 0, unchanged: 0 });

    // Remove all 5 across 3 pages of size 2 — keyset pagination must mark every single row deleted.
    const cleared = await importFromMedusa(
      fake.payload,
      sync,
      { documents: { products: [], categories: [], collections: [] } },
      2,
    );
    expect(cleared).toEqual({ created: 0, updated: 0, deleted: 5, unchanged: 0 });
    expect(fake.rows.products!.every((row) => row.deletedInMedusa === true)).toBe(true);
  });

  it("re-attaches a recreated product to a soft-deleted doc with the same handle, preserving CMS content (LOG-18)", async () => {
    const fake = fakePayload();
    fake.rows.products!.push({
      id: 99,
      medusaId: "prod_OLD",
      title: "Linen shirt",
      handle: "linen-shirt",
      thumbnail: null,
      deletedInMedusa: true,
      medusaUpdatedAt: "2026-10-20T00:00:00.000Z",
      richDescription: { root: { children: ["authored copy"] } },
    });

    const counts = await importFromMedusa(fake.payload, sync, {
      documents: {
        products: [exported.documents.products[0]!],
        categories: [],
        collections: [],
      },
    });
    expect(counts).toEqual({ created: 0, updated: 1, deleted: 0, unchanged: 0 });
    expect(fake.rows.products).toHaveLength(1);
    expect(fake.rows.products![0]).toMatchObject({
      id: 99,
      medusaId: "prod_01SYNCSHIRT",
      handle: "linen-shirt",
      deletedInMedusa: false,
      richDescription: { root: { children: ["authored copy"] } },
    });
  });
});
