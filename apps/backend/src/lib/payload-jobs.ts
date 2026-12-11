// M7 D148 (1), T111: scheduled publishing on a deployment. Payload publishes a scheduled page or
// post only when something calls `GET /api/payload-jobs/run` (no `autoRun`: a publish must run in a
// Next request, where `revalidateTag` works; SETUP "CMS foundations (T59)"). In development
// `next dev`'s own timer calls it (`apps/storefront/src/lib/cms/jobs-timer.ts`); on a deployment
// Medusa's worker does, every minute (`jobs/payload-jobs-tick.ts`), instead of Vercel Cron, which
// works on every Vercel plan (§0, point b). Payload's access (`cronOrAdmin`) wants
// `Authorization: Bearer <CRON_SECRET>`, the storefront's value.
//
// The endpoint is a GET (Payload made it one for Vercel Cron), not the POST the plan named.

/** Payload's jobs endpoint, on the storefront (where Payload runs). */
export const PAYLOAD_JOBS_PATH = "/api/payload-jobs/run";

/** Payload's default queue: scheduled publishing (fast, 1-minute tick). */
export const DEFAULT_PAYLOAD_QUEUE = "default";

/** Payload's maintenance queue: batched retention and housekeeping (M9 T138, ARCH-04). */
export const MAINTENANCE_PAYLOAD_QUEUE = "maintenance";

/** How long one default-queue call may take before it is given up (the next tick tries again). */
export const TICK_TIMEOUT_MS = 20_000;

/** How long one maintenance-queue call may take (below storefront vercel.json maxDuration: 60s). */
export const MAINTENANCE_TICK_TIMEOUT_MS = 55_000;

/** A failing tick is logged at most this often, not every minute. */
export const FAILURE_LOG_INTERVAL_MS = 10 * 60 * 1000;

const QUEUE_NAME = /^[A-Za-z0-9_-]{1,64}$/;

type Env = Readonly<Record<string, string | undefined>>;

type Logger = {
  info(message: string): void;
  warn(message: string): void;
};

export type TickSettings = { url: string; secret: string; queue: string };

/**
 * Where and with what to call for `queue` (default: `"default"`), or `undefined` (the tick is off)
 * without either variable or with an invalid origin/queue name. The default queue omits `?queue=`
 * because Payload defaults omitted `queue` to `"default"`; the `"maintenance"` queue passes
 * `?queue=maintenance&limit=1` so each 5-minute tick runs at most one bounded batch inside the
 * 55 s / 60 s timeout (M9 T138, Opt-2); other queues pass `?queue=<name>`.
 */
export function tickSettings(
  env: Env,
  queue: string = DEFAULT_PAYLOAD_QUEUE,
): TickSettings | undefined {
  const server = (env.PAYLOAD_SERVER_URL ?? "").trim().replace(/\/+$/, "");
  const secret = (env.CRON_SECRET ?? "").trim();
  const trimmedQueue = queue.trim();
  if (server === "" || secret === "" || !QUEUE_NAME.test(trimmedQueue)) return undefined;
  let origin: URL;
  try {
    origin = new URL(server);
  } catch {
    return undefined;
  }
  if (
    (origin.protocol !== "http:" && origin.protocol !== "https:") ||
    origin.username !== "" ||
    origin.password !== "" ||
    origin.search !== "" ||
    origin.hash !== ""
  ) {
    return undefined;
  }
  const suffix =
    trimmedQueue === DEFAULT_PAYLOAD_QUEUE
      ? ""
      : trimmedQueue === MAINTENANCE_PAYLOAD_QUEUE
        ? `?queue=${encodeURIComponent(trimmedQueue)}&limit=1`
        : `?queue=${encodeURIComponent(trimmedQueue)}`;
  return { url: `${server}${PAYLOAD_JOBS_PATH}${suffix}`, secret, queue: trimmedQueue };
}

export type TickResult = "off" | "ok" | "failed";

export type TickDeps = {
  fetch?: typeof fetch;
  now?: () => number;
  /** Payload queue name (`default` for scheduled publishing; `maintenance` for retention). */
  queue?: string;
  /** Log prefix identifying this scheduled tick. */
  label?: string;
  /** For a test or queue override: `TICK_TIMEOUT_MS` (or `MAINTENANCE_TICK_TIMEOUT_MS`) otherwise. */
  timeoutMs?: number;
};

/**
 * A tick with its own memory of the last failure it logged: each call reads the environment, calls
 * the endpoint once for its queue with the bearer and timeout, and resolves; it never throws, so a
 * broken Payload never fails Medusa's job runner. A failure (no answer, a timeout, any status but
 * 2xx) is logged the first time and then at most once per ten minutes while it lasts, and the first
 * success after it is logged once. Off (one line, once) without `CRON_SECRET` or
 * `PAYLOAD_SERVER_URL`.
 */
export function createPayloadJobsTick(deps: TickDeps = {}) {
  const fetchFn = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const now = deps.now ?? Date.now;
  const queue = deps.queue ?? DEFAULT_PAYLOAD_QUEUE;
  const timeoutMs =
    deps.timeoutMs ??
    (queue === MAINTENANCE_PAYLOAD_QUEUE ? MAINTENANCE_TICK_TIMEOUT_MS : TICK_TIMEOUT_MS);
  const label =
    deps.label ??
    (queue === DEFAULT_PAYLOAD_QUEUE ? "payload-jobs-tick" : `payload-jobs-tick[${queue}]`);
  let lastFailureLog: number | undefined;
  let failing = false;
  let offLogged = false;

  return async function tick(env: Env, logger: Logger): Promise<TickResult> {
    const settings = tickSettings(env, queue);
    if (settings === undefined) {
      if (!offLogged)
        logger.info(
          `${label}: off (CRON_SECRET or PAYLOAD_SERVER_URL is not set; in development next dev runs Payload's jobs itself).`,
        );
      offLogged = true;
      return "off";
    }
    offLogged = false;
    let problem: string | undefined;
    try {
      const response = await fetchFn(settings.url, {
        method: "GET",
        headers: { authorization: `Bearer ${settings.secret}` },
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
      // The body is Payload's short JSON summary; read it so the connection is released.
      await response.text().catch(() => "");
      if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
        problem = `HTTP ${response.status || "redirect"} (redirect refused)`;
      } else if (!response.ok) {
        problem =
          response.status === 401
            ? "HTTP 401: Payload refused CRON_SECRET (it must be the storefront's)"
            : `HTTP ${response.status}`;
      }
    } catch (error) {
      problem = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    }
    if (problem === undefined) {
      if (failing) logger.info(`${label}: ${settings.url} answers again.`);
      failing = false;
      lastFailureLog = undefined;
      return "ok";
    }
    failing = true;
    const at = now();
    if (lastFailureLog === undefined || at - lastFailureLog >= FAILURE_LOG_INTERVAL_MS) {
      lastFailureLog = at;
      const consequence =
        queue === DEFAULT_PAYLOAD_QUEUE
          ? "scheduled pages wait until it answers. Retried every minute, logged every ten."
          : "maintenance jobs wait until it answers. Retried on the next tick, logged every ten minutes.";
      logger.warn(`${label}: ${settings.url} failed (${problem}); ${consequence}`);
    }
    return "failed";
  };
}
