import { spawnSync } from "node:child_process";
import path from "node:path";
import { appEnv } from "./app-env";
import { medusaIsUp, stopMedusa, waitUntilDown } from "./medusa-process";
import { isRemote } from "./remote";

// M7 T118 (ADR 0004): how the outage spec stops the backend. In the usual local run (e2e-smoke),
// by the PID file of the Medusa `start-medusa` started (`medusa-process.ts`, T42). In the remote
// mode, through `.github/scripts/e2e-backend.sh stop`, the one step that is `docker compose` here
// (Medusa's image in the stack) and Railway's API in T116 (`E2E_BACKEND=railway`); then until the
// target's Medusa (MEDUSA_BACKEND_URL) refuses `/health`. Starting it again is the workflow's step
// (`e2e-backend.sh start`, or the `start-medusa` action), never the spec's, as before.

const script = path.resolve(import.meta.dirname, "../../../../.github/scripts/e2e-backend.sh");

export async function stopBackend(): Promise<{ output: string; waitedMs: number }> {
  if (!isRemote()) return stopMedusa();
  const result = spawnSync("bash", [script, "stop"], { encoding: "utf8" });
  const output =
    `${result.stdout ?? ""}${result.stderr ?? ""}${result.error?.message ?? ""}`.trim();
  if (result.status !== 0)
    throw new Error(`e2e-backend.sh stop exited ${result.status}:\n${output}`);
  const health = `${appEnv("storefront", "MEDUSA_BACKEND_URL").replace(/\/+$/, "")}/health`;
  const waitedMs = await waitUntilDown(() => medusaIsUp(health), { timeoutMs: 30_000 });
  return { output, waitedMs };
}
