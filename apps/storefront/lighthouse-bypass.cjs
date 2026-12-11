// M7 D136 (3), D150 (T113): Lighthouse CI's `puppeteerScript` for a protected Vercel deployment.
// Before Lighthouse opens a page, this makes ONE request to that page's own origin with
// `x-vercel-protection-bypass` (the project's automation bypass secret) and
// `x-vercel-set-bypass-cookie: true`, so Vercel answers with its bypass cookie, which Lighthouse's
// own reset between runs keeps (it clears the cache, never cookies). The secret is in no other
// request: the request is for `/robots.txt` (text, nothing else to load) and every other request
// the tab would make is refused. It goes only to this project's own deployments (PR 157 review,
// item 4): a host named in `LHCI_BYPASS_HOSTS` (comma-separated; CI names the host of the
// deployment Vercel reported) or one that matches `LHCI_BYPASS_PATTERN` whole (a regular
// expression, such as this project's preview addresses); any other host, another Vercel
// customer's `*.vercel.app` included, is sent nothing. The cookie is set once per origin for the
// whole run.
"use strict";

const done = new Set();

const MAX_PATTERN_LENGTH = 256;
const FOREIGN_HOSTS = ["example.com", "evil.vercel.app", "sub.evil.vercel.app", "vercel.app"];

/**
 * Compiles `LHCI_BYPASS_PATTERN` safely (M9 T140 / SEC-22): caps length, rejects invalid syntax,
 * nested quantifiers (ReDoS), unescaped dot quantifiers (`.*`/`.+`), and any pattern broad enough
 * to match foreign or multi-tenant hosts such as `evil.vercel.app`.
 */
function compileBypassPattern(raw) {
  const pattern = (raw ?? "").trim();
  if (pattern === "" || pattern.length > MAX_PATTERN_LENGTH) return null;
  let inClass = false;
  const groupHasQuantifier = [];
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      continue;
    }
    if (
      ch === "." &&
      (pattern[i + 1] === "*" || pattern[i + 1] === "+" || pattern[i + 1] === "{")
    ) {
      return null;
    }
    if (ch === "(") {
      groupHasQuantifier.push(false);
      continue;
    }
    if (ch === ")") {
      if (groupHasQuantifier.length === 0) return null;
      const innerHadQuantifier = groupHasQuantifier.pop();
      const next = pattern[i + 1];
      const quantified = next === "*" || next === "+" || next === "{";
      if (quantified && innerHadQuantifier) return null;
      if ((quantified || innerHadQuantifier) && groupHasQuantifier.length > 0) {
        groupHasQuantifier[groupHasQuantifier.length - 1] = true;
      }
      continue;
    }
    if ((ch === "*" || ch === "+" || ch === "{") && groupHasQuantifier.length > 0) {
      groupHasQuantifier[groupHasQuantifier.length - 1] = true;
    }
  }
  if (inClass || groupHasQuantifier.length !== 0) return null;
  let regex;
  try {
    regex = new RegExp(`^(?:${pattern})$`, "i");
  } catch {
    return null;
  }
  if (FOREIGN_HOSTS.some((host) => regex.test(host))) return null;
  return regex;
}

/** Whether the secret may go to `hostname`: a host named for it, or one its validated pattern matches whole. */
function trusted(hostname, env = process.env) {
  const host = hostname.toLowerCase();
  const named = (env.LHCI_BYPASS_HOSTS ?? "")
    .split(",")
    .map((each) => each.trim().toLowerCase())
    .filter((each) => each !== "");
  if (named.includes(host)) return true;
  const regex = compileBypassPattern(env.LHCI_BYPASS_PATTERN);
  return regex !== null && regex.test(host);
}

/** Whether `cookies` includes a non-empty `_vercel_jwt` protection bypass cookie scoped to `hostname`. */
function hasBypassCookie(cookies, hostname) {
  const host = `.${hostname.toLowerCase()}`;
  return cookies.some((cookie) => {
    if (cookie.name !== "_vercel_jwt") return false;
    if (typeof cookie.value !== "string" || cookie.value.trim() === "") return false;
    if (typeof cookie.domain !== "string") return false;
    const dom = cookie.domain.replace(/^\./, "").trim().toLowerCase();
    if (!dom) return false;
    return host.endsWith(`.${dom}`);
  });
}

/** @param {import('puppeteer-core').Browser} browser @param {{ url: string }} context */
async function lighthouseBypass(browser, context) {
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET ?? "";
  const { origin, hostname } = new URL(context.url);
  if (secret === "" || done.has(origin)) return;
  if (!trusted(hostname)) {
    console.log(
      `lighthouse-bypass: ${hostname} is not named in LHCI_BYPASS_HOSTS or LHCI_BYPASS_PATTERN; no bypass sent.`,
    );
    done.add(origin);
    return;
  }
  const page = await browser.newPage();
  try {
    const target = `${origin}/robots.txt`;
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url() !== target) return void request.abort();
      void request.continue({
        headers: {
          ...request.headers(),
          "x-vercel-protection-bypass": secret,
          "x-vercel-set-bypass-cookie": "true",
        },
      });
    });
    const response = await page.goto(target, { waitUntil: "load" });
    const cookies = await browser.cookies();
    if ((response?.status() ?? 0) >= 400 || !hasBypassCookie(cookies, hostname)) {
      throw new Error(
        `lighthouse-bypass: ${origin} answered ${response?.status() ?? "nothing"} and set no _vercel_jwt bypass cookie; is VERCEL_AUTOMATION_BYPASS_SECRET this project's?`,
      );
    }
    console.log(`lighthouse-bypass: ${origin} set its _vercel_jwt bypass cookie.`);
    done.add(origin);
  } finally {
    await page.close();
  }
}

lighthouseBypass.compileBypassPattern = compileBypassPattern;
lighthouseBypass.trusted = trusted;
lighthouseBypass.hasBypassCookie = hasBypassCookie;
module.exports = lighthouseBypass;
