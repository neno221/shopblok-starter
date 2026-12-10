// M9 T133 (ARCH-07): `env.ts` is now strictly `"server-only"` (re-exporting `server-env.ts`).
// Build/CLI callers (`next.config.ts`, `payload.config.ts`) import `./env-shared`, and `proxy.ts`
// (plus its three helper modules) imports `./proxy-env` (restricted via ESLint).
import "server-only";

export * from "./server-env";
