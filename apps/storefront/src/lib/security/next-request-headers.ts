import "server-only";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";

/** Minimal header reader shared by request-scoped security helpers. */
export type RequestHeaderReader = { get(name: string): string | null };

/**
 * Isolated boundary around Next.js's private `workUnitAsyncStorage` internal (M9 T139 DEP-06).
 *
 * Next's public `headers()` throws during prerenders, `"use cache"`, and build/background jobs.
 * Reading the active work unit lets outbound Medusa calls sign the visitor's address during a
 * request or `"use cache: private"` and cleanly fall back to `undefined` (signed as `server`)
 * everywhere else. Keeping the `next/dist/*` import confined to this single tested module ensures
 * any Next.js upgrade that moves or alters the internal API fails fast in unit tests.
 */
export function readCurrentRequestHeaders(): RequestHeaderReader | undefined {
  if (typeof workUnitAsyncStorage?.getStore !== "function") return undefined;
  const store = workUnitAsyncStorage.getStore();
  if (store === undefined || store === null || typeof store !== "object") return undefined;
  switch (store.type) {
    case "request":
    case "private-cache": {
      const headers = (store as { headers?: unknown }).headers;
      if (
        headers !== null &&
        typeof headers === "object" &&
        typeof (headers as RequestHeaderReader).get === "function"
      ) {
        return headers as RequestHeaderReader;
      }
      return undefined;
    }
    default:
      return undefined;
  }
}
