// M7 T118: what Lighthouse CI found, in the job's log and as annotations on the run. `lhci autorun`
// leaves one report per run in `.lighthouseci/lhr-*.json`; for each page this takes the run the
// assertions judge (`aggregationMethod: "median-run"`, `representative` below) and prints its
// scores, LCP with the element that was the largest paint, CLS with the elements that shifted, and
// TBT. The reports themselves are the run's artifact, which the cloud sessions cannot download
// (SETUP.md, T113), so the table and the `::notice` lines are how a session reads a run: the
// annotations come through GitHub's API.
//
//   node lighthouse-summary.cjs [folder]     (default .lighthouseci)
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const folder = path.resolve(process.argv[2] ?? ".lighthouseci");
const files = fs.existsSync(folder)
  ? fs.readdirSync(folder).filter((name) => /^lhr-.*\.json$/.test(name))
  : [];
if (files.length === 0) {
  console.log(`lighthouse-summary: no lhr-*.json in ${folder}`);
  process.exit(0);
}

/** @type {Map<string, any[]>} */
const byUrl = new Map();
for (const name of files) {
  const lhr = JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"));
  const url = lhr.requestedUrl ?? lhr.finalUrl;
  byUrl.set(url, [...(byUrl.get(url) ?? []), lhr]);
}

const score = (lhr, id) => Math.round((lhr.categories?.[id]?.score ?? 0) * 100) / 100;
const numeric = (lhr, id) => lhr.audits?.[id]?.numericValue ?? 0;
/**
 * The selectors of the nodes the first of `ids` that lists any names (the LCP element, the shifted
 * elements). Lighthouse 13 has the LCP element in its insights only (`lcp-breakdown-insight`), no
 * longer in `largest-contentful-paint-element`.
 */
function nodes(lhr, ids) {
  for (const id of ids) {
    const found = nodesOf(lhr.audits?.[id]?.details?.items ?? []);
    if (found.length > 0) return found;
  }
  return [];
}
function nodesOf(items) {
  const found = [];
  const visit = (value) => {
    if (value === null || typeof value !== "object") return;
    if (value.type === "node") {
      const label = (value.nodeLabel ?? "").replace(/\s+/g, " ").slice(0, 40);
      found.push(
        `${(value.selector ?? value.snippet ?? "?").slice(0, 90)}${label ? ` "${label}"` : ""}`,
      );
      return;
    }
    for (const each of Object.values(value)) visit(each);
  };
  visit(items);
  return [...new Set(found)];
}

/**
 * The run Lighthouse CI judges under `aggregationMethod: "median-run"`: the one nearest the median
 * FCP and the median TTI together (`computeRepresentativeRuns` in `@lhci/utils`
 * `representative-runs.js` 0.16.1, which the storefront cannot require: the CLI's own dependency).
 */
function representative(runs) {
  const medianOf = (id) =>
    numeric(
      [...runs].sort((a, b) => numeric(a, id) - numeric(b, id))[Math.floor(runs.length / 2)],
      id,
    );
  const fcp = medianOf("first-contentful-paint");
  const tti = medianOf("interactive");
  const distance = (lhr) =>
    (fcp - numeric(lhr, "first-contentful-paint")) ** 2 + (tti - numeric(lhr, "interactive")) ** 2;
  return [...runs].sort((a, b) => distance(a) - distance(b))[0];
}

const rows = [];
for (const [url, runs] of [...byUrl.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const median = representative(runs);
  const page = new URL(url).pathname;
  rows.push({
    page,
    runs: runs.length,
    perf: score(median, "performance"),
    a11y: score(median, "accessibility"),
    bp: score(median, "best-practices"),
    seo: score(median, "seo"),
    lcp: Math.round(numeric(median, "largest-contentful-paint")),
    cls: Math.round(numeric(median, "cumulative-layout-shift") * 1000) / 1000,
    tbt: Math.round(numeric(median, "total-blocking-time")),
    lcpElement:
      nodes(median, ["lcp-breakdown-insight", "largest-contentful-paint-element"]).join(" | ") ||
      "-",
    shifted: nodes(median, ["layout-shifts", "cls-culprits-insight"]).join(" | ") || "-",
  });
}

console.log(
  "| Page | Runs | Perf. | A11y | Best pr. | SEO | LCP ms | CLS | TBT ms | LCP element | Shifted |",
);
console.log("|---|---|---|---|---|---|---|---|---|---|---|");
for (const row of rows) {
  console.log(
    `| ${row.page} | ${row.runs} | ${row.perf} | ${row.a11y} | ${row.bp} | ${row.seo} | ${row.lcp} | ${row.cls} | ${row.tbt} | ${row.lcpElement} | ${row.shifted} |`,
  );
}
if (process.env.GITHUB_ACTIONS === "true") {
  // GitHub keeps 10 notices a step, so one notice per market, a line per page (`%0A`).
  const markets = new Map();
  for (const row of rows) {
    const market = row.page.startsWith("/us") ? "/us" : "/";
    const text = `${row.page}: perf ${row.perf}, a11y ${row.a11y}, bp ${row.bp}, seo ${row.seo}, LCP ${row.lcp} ms (${row.lcpElement}), CLS ${row.cls} (${row.shifted}), TBT ${row.tbt} ms`;
    markets.set(market, [...(markets.get(market) ?? []), text.replace(/[\r\n%]/g, " ")]);
  }
  for (const [market, lines] of markets)
    console.log(`::notice title=Lighthouse in ${market}::${lines.join("%0A")}`);
}
