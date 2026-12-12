import { defineConfig } from "vitest/config";

// Windows CI runs `pnpm test` across packages in parallel, where spawning Node subprocesses
// (`schema-gate.test.ts`, `sync-env-key.test.ts`) can exceed Vitest's 5 s default timeout.
export default defineConfig({
  test: {
    testTimeout: 20_000,
  },
});
