import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readCurrentRequestHeaders } from "./next-request-headers";

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    if (!/\.(?:ts|tsx|mts|js|mjs|cjs)$/.test(entry.name)) return [];
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) return [];
    return [full];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("readCurrentRequestHeaders (DEP-06)", () => {
  it("verifies Next.js still exports workUnitAsyncStorage with getStore and run", () => {
    expect(typeof workUnitAsyncStorage?.getStore).toBe("function");
    expect(typeof workUnitAsyncStorage?.run).toBe("function");
  });

  it("returns undefined outside any work-unit store", () => {
    expect(readCurrentRequestHeaders()).toBeUndefined();
  });

  it.each(["request", "private-cache"] as const)(
    "returns headers inside a %s work-unit store",
    (type) => {
      const headers = new Headers({ "x-real-ip": "203.0.113.7" });
      vi.spyOn(workUnitAsyncStorage, "getStore").mockReturnValue({ type, headers } as never);
      const result = readCurrentRequestHeaders();
      expect(result).toBe(headers);
      expect(result?.get("x-real-ip")).toBe("203.0.113.7");
    },
  );

  it.each(["prerender", "cache", "unstable-cache", "prerender-client"] as const)(
    "returns undefined inside a %s work-unit store",
    (type) => {
      vi.spyOn(workUnitAsyncStorage, "getStore").mockReturnValue({
        type,
        headers: new Headers({ "x-real-ip": "203.0.113.7" }),
      } as never);
      expect(readCurrentRequestHeaders()).toBeUndefined();
    },
  );

  it("returns undefined defensively when headers are missing or malformed", () => {
    const spy = vi.spyOn(workUnitAsyncStorage, "getStore");
    spy.mockReturnValue({ type: "request", headers: null } as never);
    expect(readCurrentRequestHeaders()).toBeUndefined();
    spy.mockReturnValue({ type: "request", headers: {} } as never);
    expect(readCurrentRequestHeaders()).toBeUndefined();
  });

  it("is the sole non-test file in apps/storefront/src importing from next/dist/", () => {
    const srcDir = path.resolve(import.meta.dirname, "..", "..");
    const offenders = walk(srcDir)
      .filter((file) => {
        const content = stripComments(readFileSync(file, "utf8"));
        return /(?:from|import(?:\s*\()?|require\s*\()\s*["']next\/dist\//.test(content);
      })
      .map((file) => path.relative(srcDir, file).split(path.sep).join("/"));
    expect(offenders).toEqual(["lib/security/next-request-headers.ts"]);
  });
});
