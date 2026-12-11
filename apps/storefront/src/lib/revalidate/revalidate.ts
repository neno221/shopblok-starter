import { createHash, timingSafeEqual } from "node:crypto";
import { env, type RawEnv } from "../env";
import { expireMarketMap } from "../markets/shared-source";
import { readCappedText } from "../security/read-capped";

// `/api/revalidate` (D58, SPEC §6.2 and §8.3): Medusa's subscriber and its ten-minute job POST
// `{ tags, expire? }` here with `Authorization: Bearer <REVALIDATE_SECRET>`. Prices and stock come
// with `expire: 0` (fresh on the next request), everything else with `"max"` (the old page is
// served while the new one renders, so a refresh during an outage never meets an expired entry).

/** Maximum payload accepted by `/api/revalidate` (100 tags × 200 chars fits comfortably under 32 KB). */
export const MAX_REVALIDATE_BODY_BYTES = 32 * 1024;
export const REVALIDATE_READ_TIMEOUT_MS = 5_000;

/**
 * The catalog's tags (D58): the ones the data layer's `cached()` reads carry, and the per-handle
 * ones, and `medusa:markets` (the market map, D94). A handle is Medusa's (lowercase, digits, `-`
 * and `_`); a category's may be nested (`men/shirts`). Nothing else is accepted, so a leaked
 * secret cannot reach the CMS's tags. It can expire the market map, as it can already expire
 * `medusa:regions`, but never write it: the next read asks Medusa again (D94).
 */
const ALLOWED_TAG =
  /^(?:medusa:(?:products|regions|markets|categories|collections)|search|navigation|reviews|(?:product|category|collection):[a-z0-9][\w-]*(?:\/[a-z0-9][\w-]*)*)$/;

const MARKETS_TAG = "medusa:markets";

/** One event names a handful of tags; a request with more than this is not one of Medusa's. */
const MAX_TAGS = 100;
const MAX_TAG_LENGTH = 200;

export type Expire = 0 | "max";
export type Revalidate = (tag: string, profile: "max" | { expire: 0 }) => void;

export type RevalidateBody = { tags: string[]; skipped: string[]; expire: Expire };

/**
 * The request's body, or the reason it is refused. A tag outside the list is skipped, not fatal:
 * a product whose handle Medusa allows but the pattern does not (a `.`, a non-ASCII letter) still
 * gets the catalog-wide tags sent beside its own. A body with no allowed tag at all is refused.
 */
export function parseBody(body: unknown): RevalidateBody | { error: string } {
  if (typeof body !== "object" || body === null) return { error: "body must be an object" };
  const { tags, expire = "max" } = body as { tags?: unknown; expire?: unknown };
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > MAX_TAGS) {
    return { error: `tags must be a list of 1 to ${MAX_TAGS} tags` };
  }
  if (expire !== 0 && expire !== "max") return { error: 'expire must be 0 or "max"' };
  const allowed = new Set<string>();
  const skipped: string[] = [];
  for (const tag of tags) {
    if (typeof tag === "string" && tag.length <= MAX_TAG_LENGTH && ALLOWED_TAG.test(tag)) {
      allowed.add(tag);
    } else {
      skipped.push(String(tag).slice(0, MAX_TAG_LENGTH));
    }
  }
  if (allowed.size === 0) return { error: `unknown tags: ${skipped.join(", ")}` };
  return { tags: [...allowed], skipped, expire };
}

const digest = (value: string) => createHash("sha256").update(value).digest();

function revalidateSecrets(source: RawEnv): string[] {
  const unique = new Set<string>();
  for (const candidate of [source.REVALIDATE_SECRET, source.REVALIDATE_SECRET_PREVIOUS]) {
    const trimmed = candidate?.trim();
    if (trimmed) unique.add(trimmed);
  }
  return [...unique];
}

/**
 * Whether the request carries the shared secret (current or previous during zero-downtime rotation,
 * M9 T141 / GAP-02). Both sides are hashed first, so the comparison runs on two buffers of one
 * length (`timingSafeEqual` throws on unequal lengths, which would tell a caller the secret's
 * length) and checks every configured candidate without short-circuiting.
 */
export function hasSecret(request: Request, source: RawEnv = env): boolean {
  const secrets = revalidateSecrets(source);
  if (secrets.length === 0) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  const givenDigest = digest(given);
  let matched = false;
  for (const secret of secrets) {
    if (timingSafeEqual(givenDigest, digest(secret))) matched = true;
  }
  return matched;
}

/**
 * `expireMarkets` is for the test. `medusa:markets` also marks the process's in-memory market map
 * stale (`expireMarketMap`): the tag reaches Next's `use cache` entry only, and Payload's admin
 * reads the in-memory map, which would otherwise show a save up to 30 s late (T75 review, item 1).
 * The map held stays the last good one; the next read asks Medusa again.
 */
export async function revalidateResponse(
  request: Request,
  revalidate: Revalidate,
  source: RawEnv = env,
  expireMarkets: () => void = expireMarketMap,
): Promise<Response> {
  if (revalidateSecrets(source).length === 0) {
    console.error("[revalidate] REVALIDATE_SECRET is not set: every call is refused");
  }
  if (!hasSecret(request, source)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const raw = await readCappedText(request, MAX_REVALIDATE_BODY_BYTES, REVALIDATE_READ_TIMEOUT_MS);
  if (!raw.ok) {
    if (raw.reason === "too-large")
      return Response.json({ error: "body too large" }, { status: 413 });
    if (raw.reason === "timeout")
      return Response.json({ error: "request timeout" }, { status: 408 });
    return Response.json({ error: "body must be JSON" }, { status: 400 });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw.body);
  } catch {
    return Response.json({ error: "body must be JSON" }, { status: 400 });
  }
  const body = parseBody(json);
  if ("error" in body) return Response.json({ error: body.error }, { status: 400 });
  const profile = body.expire === 0 ? { expire: 0 as const } : "max";
  for (const tag of body.tags) revalidate(tag, profile);
  if (body.tags.includes(MARKETS_TAG)) expireMarkets();
  if (body.skipped.length > 0) {
    console.warn(`[revalidate] skipped unknown tags: ${body.skipped.join(", ")}`);
  }
  return Response.json({ revalidated: body.tags, skipped: body.skipped, expire: body.expire });
}
