import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import { enqueueBulkSync, payloadModule } from "../../../../lib/payload-sync";

/**
 * Settings → Payload (D75, M9 ARCH-06 & LOG-18): `GET` answers the last completed run and active
 * bulk sync status from shared state (Redis when configured), `POST` enqueues a single-flight
 * bulk reconciliation on the worker and answers `202 Accepted` immediately. Admin session only
 * (the middleware leaves out secret API keys).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const payload = payloadModule(req.scope);
  if (payload === undefined) {
    res.json({ configured: false, status: "idle", active_run: null, last_run: null });
    return;
  }
  const [lastRun, syncStatus] = await Promise.all([payload.lastRun(), payload.syncStatus()]);
  const active =
    syncStatus.state !== "idle" && syncStatus.runId !== null && syncStatus.startedAt !== null
      ? { runId: syncStatus.runId, startedAt: syncStatus.startedAt }
      : null;
  res.json({
    configured: true,
    status: syncStatus.state,
    active_run: active,
    last_run: lastRun,
  });
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const queued = await enqueueBulkSync(req.scope);
  if (queued === undefined) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The Payload sync is off: set PAYLOAD_SERVER_URL and PAYLOAD_API_KEY in apps/backend/.env (`pnpm bootstrap` writes both).",
    );
  }
  res.status(202).json({
    accepted: queued.accepted,
    already_running: queued.alreadyRunning,
    status: queued.status,
    run_id: queued.runId,
    started_at: queued.startedAt,
  });
}
