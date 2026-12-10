import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Table, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { sdk } from "../../../lib/sdk";

type Counts = {
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  failed: number;
  relinkFailed?: number;
};

type SyncRun = {
  kind: "reconcile" | "bulk";
  runId?: string;
  startedAt: string;
  finishedAt: string;
  collections: Record<"products" | "categories" | "collections", Counts>;
  errors: string[];
};

type SyncState = "idle" | "queued" | "running";

type Status = {
  configured: boolean;
  status: SyncState;
  active_run: { runId: string; startedAt: string } | null;
  last_run: SyncRun | null;
};

type AcceptedResponse = {
  accepted: boolean;
  already_running: boolean;
  status: SyncState;
  run_id: string;
  started_at: string;
};

const QUERY_KEY = ["payload-sync"];
const POLL_INTERVAL_MS = 2_000;
const COLUMNS: { key: keyof Counts; label: string }[] = [
  { key: "created", label: "created" },
  { key: "updated", label: "updated" },
  { key: "deleted", label: "deleted" },
  { key: "unchanged", label: "unchanged" },
  { key: "failed", label: "failed" },
  { key: "relinkFailed", label: "relink failed" },
];

/**
 * Settings → Payload (D75, M9 ARCH-06 & LOG-18): enqueues the Medusa → Payload bulk run on the
 * worker (`202 Accepted`), polls shared status while queued/running, and shows the counts of the
 * last run (bulk or the ten-minute reconcile).
 */
const PayloadSettingsPage = () => {
  const client = useQueryClient();
  const pendingRunId = useRef<string | null>(null);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => sdk.client.fetch<Status>("/admin/payload/sync"),
    refetchInterval: (query) => {
      if (query.state.status === "error") return false;
      const state = query.state.data?.status;
      return state === "queued" || state === "running" ? POLL_INTERVAL_MS : false;
    },
  });
  const sync = useMutation({
    mutationFn: () => sdk.client.fetch<AcceptedResponse>("/admin/payload/sync", { method: "POST" }),
    onSuccess: (accepted) => {
      pendingRunId.current = accepted.run_id;
      client.setQueryData<Status>(QUERY_KEY, (previous) => ({
        configured: true,
        status: accepted.status,
        active_run: { runId: accepted.run_id, startedAt: accepted.started_at },
        last_run: previous?.last_run ?? null,
      }));
      void client.invalidateQueries({ queryKey: QUERY_KEY });
      toast.info(accepted.already_running ? "Sync already in progress" : "Sync started");
    },
    onError: (mutationError) =>
      toast.error(mutationError instanceof Error ? mutationError.message : String(mutationError)),
  });

  const isSyncing = data?.status === "queued" || data?.status === "running";
  const run = data?.last_run ?? null;

  useEffect(() => {
    const tracked = pendingRunId.current;
    if (tracked === null || isSyncing) return;
    if (run?.runId === tracked) {
      pendingRunId.current = null;
      if (run.errors.length === 0) toast.success("Synced to Payload");
      else toast.error("Synced, with errors");
    } else if (data?.status === "idle") {
      toast.error("Sync did not complete — check backend logs");
      pendingRunId.current = null;
    }
  }, [data?.status, isSyncing, run]);

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">Payload</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Products, categories and collections follow Medusa into Payload on every change, and a
            reconcile runs every ten minutes.
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          onClick={() => sync.mutate()}
          isLoading={sync.isPending || isSyncing}
          disabled={isLoading || data?.configured === false || isSyncing}
        >
          {isSyncing ? "Syncing..." : "Sync now"}
        </Button>
      </div>
      <div className="px-6 py-4">
        {isError && (
          <Text size="small" className="mb-3 text-ui-fg-error">
            Could not load Payload sync status:{" "}
            {error instanceof Error ? error.message : String(error)}
          </Text>
        )}
        {isSyncing && (
          <Text size="small" className="mb-3 text-ui-fg-subtle">
            Bulk sync {data?.status === "running" ? "running" : "queued"}
            {data?.active_run?.startedAt
              ? ` (started ${new Date(data.active_run.startedAt).toLocaleString()})`
              : ""}
            ...
          </Text>
        )}
        {isError && data === undefined ? null : data?.configured === false ? (
          <Text size="small">
            The sync is off: set PAYLOAD_SERVER_URL and PAYLOAD_API_KEY in apps/backend/.env (pnpm
            bootstrap writes both) and restart the server.
          </Text>
        ) : run === null ? (
          <Text size="small">No run recorded yet.</Text>
        ) : (
          <div className="flex flex-col gap-y-3">
            <Text size="small">
              Last run: {run.kind === "bulk" ? "bulk" : "reconcile"}, finished{" "}
              {new Date(run.finishedAt).toLocaleString()}.
            </Text>
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>Collection</Table.HeaderCell>
                  {COLUMNS.map(({ key, label }) => (
                    <Table.HeaderCell key={key}>{label}</Table.HeaderCell>
                  ))}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {Object.entries(run.collections).map(([collection, counts]) => (
                  <Table.Row key={collection}>
                    <Table.Cell>{collection}</Table.Cell>
                    {COLUMNS.map(({ key }) => (
                      <Table.Cell key={key}>{counts[key] ?? 0}</Table.Cell>
                    ))}
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
            {run.errors.map((error) => (
              <Text key={error} size="small" className="text-ui-fg-error">
                {error}
              </Text>
            ))}
          </div>
        )}
      </div>
    </Container>
  );
};

export const config = defineRouteConfig({ label: "Payload" });

export default PayloadSettingsPage;
