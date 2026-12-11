import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcDir = path.resolve(import.meta.dirname, "..", "..");

function walkSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkSources(full);
    if (!/\.(?:ts|tsx|mts|js|mjs|cjs)$/.test(entry.name)) return [];
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) return [];
    return [full];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
}

function rel(file: string): string {
  return path.relative(srcDir, file).split(path.sep).join("/");
}

describe("storefront production import guards (DEP-02, ARCH-02)", () => {
  const productionSources = walkSources(srcDir);

  it("prevents @lexical/headless, convertHTMLToLexical, and happy-dom in storefront source (DEP-02)", () => {
    // `@payloadcms/richtext-lexical` pulls `@lexical/headless -> happy-dom` transitively; keep
    // untrusted HTML completely away from headless Lexical/happy-dom across all storefront routes
    // and server modules.
    const forbidden = [
      /@lexical\/headless/,
      /\bconvertHTMLToLexical\b/,
      /\bcreateHeadlessEditor\b/,
      /(?:from|import\s*\(|require\s*\()\s*["']happy-dom(?:\/|["'])/,
    ];
    const offenders: string[] = [];
    for (const file of productionSources) {
      const code = stripComments(readFileSync(file, "utf8"));
      if (forbidden.some((pattern) => pattern.test(code))) offenders.push(rel(file));
    }
    expect(offenders).toEqual([]);
  });

  it("prevents production runtime imports of @shopblok/fixtures outside dev/DS tooling (ARCH-02)", () => {
    // Only dev-only design-system stories (`src/design-system/**`) and test support helpers
    // (`src/lib/markets/test-maps.ts`, `src/test-support/**`) may import `@shopblok/fixtures`.
    const allowedPrefixes = ["design-system/", "test-support/"];
    const allowedFiles = new Set(["lib/markets/test-maps.ts"]);
    const offenders: string[] = [];
    for (const file of productionSources) {
      const relative = rel(file);
      if (allowedFiles.has(relative) || allowedPrefixes.some((p) => relative.startsWith(p))) {
        continue;
      }
      const code = stripComments(readFileSync(file, "utf8"));
      if (/["']@shopblok\/fixtures(?:\/|["'])/.test(code)) {
        offenders.push(relative);
      }
    }
    expect(offenders).toEqual([]);
  });
});
