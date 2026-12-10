import { medusaEnv } from "../env";
import { CLIENT_HEADER, signedClientHeader } from "../security/client-signature";
import { withTimeout } from "../with-timeout";

// `/next/status` (D58, ADR 0004 reading 5): an uptime monitor's answer, from S4's variant C
// (commit `bbb4045`). Each check gets 2 s and the two run side by side, so the whole answer comes
// in just over 2 s even when a dependency accepts connections and never answers.

/** Each check's budget. `outage.spec.ts` expects the 503 within 2.01 s. */
export const STATUS_CHECK_TIMEOUT_MS = 2_000;

export type CheckResult = "ok" | "down";

export type StatusChecks = {
  medusa: () => Promise<void>;
  payload: () => Promise<void>;
};

/**
 * A Store API read, not `/health`: on Medusa 2.21 `/health` answers 200 while Medusa's Postgres is
 * stopped (S4), so it would miss a database outage. A plain `fetch` with its own timeout rather
 * than the SDK, whose requests wait 10 s. A missing or bad setting throws `EnvError`, which counts
 * as down: the storefront could not read the catalog either.
 */
export async function checkMedusa(): Promise<void> {
  const { backendUrl, publishableKey } = await medusaEnv();
  const url = new URL(`${backendUrl}/store/regions?limit=1&fields=id`);
  // M7 D142 (T108): signed for the visitor asking, as the SDK's calls are, so a monitor's polling
  // counts against its own address in Medusa's `/store/*` limit, not this server's.
  const signature = signedClientHeader({ method: "GET", path: url.pathname });
  const response = await fetch(url, {
    headers: {
      "x-publishable-api-key": publishableKey,
      ...(signature === undefined ? {} : { [CLIENT_HEADER]: signature }),
    },
    signal: AbortSignal.timeout(STATUS_CHECK_TIMEOUT_MS),
    cache: "no-store",
  });
  // Only the status matters; the body is dropped so the connection is not held open.
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Store API answered ${response.status}`);
}

/** A real query, not a ping: it goes through the pool to the `payload` database. */
export async function checkPayload(): Promise<void> {
  const { getPayloadClient } = await import("../cms/payload");
  const payload = await getPayloadClient();
  await payload.count({ collection: "pages", overrideAccess: true });
}

async function check(name: string, run: () => Promise<void>): Promise<CheckResult> {
  try {
    await withTimeout(run(), STATUS_CHECK_TIMEOUT_MS);
    return "ok";
  } catch (error) {
    // The reason goes to the server log only: the body is public and names no URL or stack.
    console.warn(`[status] ${name} down:`, error instanceof Error ? error.message : String(error));
    return "down";
  }
}

/** Short single-flight TTL so concurrent/rapid health probes coalesce without masking outages. */
export const STATUS_CACHE_TTL_MS = 2_000;

type StatusSnapshot = { medusa: CheckResult; payload: CheckResult };

const DEFAULT_CHECKS: StatusChecks = { medusa: checkMedusa, payload: checkPayload };

let cachedSnapshot: { value: StatusSnapshot; expiresAt: number } | null = null;
let inFlight: Promise<StatusSnapshot> | null = null;

/** For tests: drops any cached or in-flight status probe snapshot. */
export function resetStatusCache(): void {
  cachedSnapshot = null;
  inFlight = null;
}

async function runChecks(checks: StatusChecks): Promise<StatusSnapshot> {
  const [medusa, payload] = await Promise.all([
    check("medusa", checks.medusa),
    check("payload", checks.payload),
  ]);
  return { medusa, payload };
}

function toResponse({ medusa, payload }: StatusSnapshot): Response {
  const ok = medusa === "ok" && payload === "ok";
  return Response.json(
    { status: ok ? "ok" : "unavailable", checks: { medusa, payload } },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * 200 when both answer, 503 when either does not; never HTTP-cached. Default production probes
 * share a 2 s single-flight in-memory snapshot so concurrent callers cannot amplify backend/DB load.
 */
export async function statusResponse(
  checks?: StatusChecks,
  options?: { cache?: boolean; now?: () => number },
): Promise<Response> {
  const resolved = checks ?? DEFAULT_CHECKS;
  const useCache = options?.cache ?? checks === undefined;
  if (!useCache) return toResponse(await runChecks(resolved));

  const now = options?.now ?? (() => performance.now());
  if (cachedSnapshot !== null && cachedSnapshot.expiresAt > now()) {
    return toResponse(cachedSnapshot.value);
  }
  if (inFlight === null) {
    inFlight = runChecks(resolved)
      .then((value) => {
        cachedSnapshot = { value, expiresAt: now() + STATUS_CACHE_TTL_MS };
        return value;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return toResponse(await inFlight);
}
