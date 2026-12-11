import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const srcDir = path.resolve(__dirname, "..", "..");

function walkSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") return [];
      return walkSources(full);
    }
    if (!/\.(?:ts|tsx|mts|js|mjs|cjs)$/.test(entry.name)) return [];
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) return [];
    return [full];
  });
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
}

describe("backend production import guards (ARCH-02)", () => {
  it("prevents production runtime imports of @shopblok/fixtures in apps/backend/src", () => {
    const offenders = walkSources(srcDir)
      .filter((file) =>
        /["']@shopblok\/fixtures(?:\/|["'])/.test(stripComments(readFileSync(file, "utf8"))),
      )
      .map((file) => path.relative(srcDir, file).split(path.sep).join("/"));
    expect(offenders).toEqual([]);
  });
});
