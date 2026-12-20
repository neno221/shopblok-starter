import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Table, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { sdk } from "../../../lib/sdk";

type Counts = {
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  failed: number;
};

type SyncRun = {
  kind: "reconcile" | "bulk";
  startedAt: string;
  finishedAt: string;
  collections: Record<"products" | "categories" | "collections", Counts>;
  errors: string[];
};

type Status = { configured: boolean; last_run: SyncRun | null };

const QUERY_KEY = ["payload-sync"];
const COLUMNS: (keyof Counts)[] = ["created", "updated", "deleted", "unchanged", "failed"];

/**
 * Settings → Payload (D75): the Medusa → Payload sync's bulk run, and the counts of the last run
 * (bulk or the ten-minute reconcile) since the server started.
 */
const PayloadSettingsPage = () => {
  const { t, i18n } = useTranslation("reviews", { keyPrefix: "payload" });
  const client = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => sdk.client.fetch<Status>("/admin/payload/sync"),
  });
  const sync = useMutation({
    mutationFn: () => sdk.client.fetch<{ run: SyncRun }>("/admin/payload/sync", { method: "POST" }),
    onSuccess: ({ run }) => {
      client.setQueryData<Status>(QUERY_KEY, { configured: true, last_run: run });
      toast.success(run.errors.length === 0 ? t("synced") : t("syncedWithErrors"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  });
  const run = data?.last_run ?? null;

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">{t("title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("description")}
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          onClick={() => sync.mutate()}
          isLoading={sync.isPending}
          disabled={isLoading || isError || data?.configured === false}
        >
          {t("syncNow")}
        </Button>
      </div>
      <div className="px-6 py-4">
        {isLoading ? (
          <div role="status">
            <Text size="small" className="text-ui-fg-subtle">
              {t("loading")}
            </Text>
          </div>
        ) : isError ? (
          <div role="alert">
            <Text size="small" className="text-ui-fg-error">
              {t("loadError")}
            </Text>
          </div>
        ) : data?.configured === false ? (
          <Text size="small">{t("notConfigured")}</Text>
        ) : run === null ? (
          <Text size="small">{t("noRun")}</Text>
        ) : (
          <div className="flex flex-col gap-y-3">
            <Text size="small">
              {t("lastRun", {
                kind: t(`kind.${run.kind}`),
                finishedAt: new Date(run.finishedAt).toLocaleString(i18n.language),
              })}
            </Text>
            <div
              className="overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label={t("tableLabel")}
            >
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>{t("columns.collection")}</Table.HeaderCell>
                    {COLUMNS.map((column) => (
                      <Table.HeaderCell key={column}>{t(`columns.${column}`)}</Table.HeaderCell>
                    ))}
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {Object.entries(run.collections).map(([collection, counts]) => (
                    <Table.Row key={collection}>
                      <th scope="row" className="h-12 py-0 pl-0 pr-6 text-left font-normal">
                        {t(`collections.${collection}`)}
                      </th>
                      {COLUMNS.map((column) => (
                        <Table.Cell key={column}>{counts[column]}</Table.Cell>
                      ))}
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            </div>
            {run.errors.length > 0 && (
              <div role="alert" className="flex flex-col gap-y-1">
                {run.errors.map((error) => (
                  <Text key={error} size="small" className="text-ui-fg-error">
                    {error}
                  </Text>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Container>
  );
};

export const config = defineRouteConfig({ label: "Payload" });

export default PayloadSettingsPage;
