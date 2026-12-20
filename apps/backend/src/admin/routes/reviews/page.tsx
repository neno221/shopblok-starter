import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Badge,
  Button,
  Container,
  DataTable,
  type DataTableFilteringState,
  type DataTablePaginationState,
  type DataTableRowSelectionState,
  Heading,
  StatusBadge,
  Text,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
  toast,
  useDataTable,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { sdk } from "../../lib/sdk";

type ReviewStatus = "pending" | "approved" | "rejected";

type AdminReview = {
  id: string;
  product_id: string;
  rating: number;
  title: string | null;
  body: string;
  language: string;
  author_name: string;
  verified_purchase: boolean;
  status: ReviewStatus;
  featured: boolean;
  created_at: string;
  product?: { id: string; title?: string | null; handle?: string | null } | null;
};

type AdminReviewsResponse = {
  reviews: AdminReview[];
  count: number;
  offset: number;
  limit: number;
};

const PAGE_SIZE = 20;
const columnHelper = createDataTableColumnHelper<AdminReview>();
const filterHelper = createDataTableFilterHelper<AdminReview>();

const statusColor = (status: ReviewStatus): "green" | "orange" | "red" => {
  if (status === "approved") return "green";
  if (status === "rejected") return "red";
  return "orange";
};

const ReviewsPage = () => {
  const { t } = useTranslation("reviews");
  const queryClient = useQueryClient();
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const [filtering, setFiltering] = useState<DataTableFilteringState>({});
  const [rowSelection, setRowSelection] = useState<DataTableRowSelectionState>({});

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    params.set("limit", String(pagination.pageSize));
    params.set("offset", String(pagination.pageIndex * pagination.pageSize));
    const status = filtering.status;
    if (typeof status === "string" && status) params.set("status", status);
    const rating = filtering.rating;
    if (typeof rating === "string" && rating) params.set("rating", rating);
    const language = filtering.language;
    if (typeof language === "string" && language) params.set("language", language);
    const featured = filtering.featured;
    if (typeof featured === "string" && featured) params.set("featured", featured);
    const productId = filtering.product_id;
    if (typeof productId === "string" && productId.trim()) {
      params.set("product_id", productId.trim());
    }
    return params.toString();
  }, [filtering, pagination.pageIndex, pagination.pageSize]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-reviews", queryParams],
    queryFn: () => sdk.client.fetch<AdminReviewsResponse>(`/admin/reviews?${queryParams}`),
  });

  const moderateOne = useMutation({
    mutationFn: ({
      id,
      status,
      featured,
    }: {
      id: string;
      status?: ReviewStatus;
      featured?: boolean;
    }) =>
      sdk.client.fetch<{ review: AdminReview }>(`/admin/reviews/${id}`, {
        method: "POST",
        body: {
          ...(status !== undefined ? { status } : {}),
          ...(featured !== undefined ? { featured } : {}),
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
      toast.success(t("messages.updated"));
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const moderateBatch = useMutation({
    mutationFn: ({
      ids,
      status,
      featured,
    }: {
      ids: string[];
      status?: ReviewStatus;
      featured?: boolean;
    }) =>
      sdk.client.fetch<{ reviews: AdminReview[] }>("/admin/reviews/batch", {
        method: "POST",
        body: {
          ids,
          ...(status !== undefined ? { status } : {}),
          ...(featured !== undefined ? { featured } : {}),
        },
      }),
    onSuccess: (_res, variables) => {
      setRowSelection({});
      void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
      toast.success(t("messages.batchUpdated", { count: variables.ids.length }));
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const columns = useMemo(
    () => [
      columnHelper.select(),
      columnHelper.accessor("product_id", {
        header: t("columns.product"),
        cell: ({ row }) => (
          <div className="flex flex-col">
            <Text size="small" weight="plus">
              {row.original.product?.title ?? row.original.product_id}
            </Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {row.original.product_id}
            </Text>
          </div>
        ),
      }),
      columnHelper.accessor("author_name", {
        header: t("columns.author"),
      }),
      columnHelper.accessor("rating", {
        header: t("columns.rating"),
        cell: ({ getValue }) => <Text size="small">{`${getValue()} / 5`}</Text>,
      }),
      columnHelper.accessor("body", {
        header: t("columns.review"),
        cell: ({ row }) => (
          <div className="max-w-xs">
            {row.original.title && (
              <Text size="small" weight="plus" className="truncate">
                {row.original.title}
              </Text>
            )}
            <Text size="xsmall" className="text-ui-fg-subtle line-clamp-2">
              {row.original.body}
            </Text>
          </div>
        ),
      }),
      columnHelper.accessor("language", {
        header: t("columns.language"),
        cell: ({ getValue }) => (
          <Badge size="2xsmall" color="grey">
            {getValue().toUpperCase()}
          </Badge>
        ),
      }),
      columnHelper.accessor("status", {
        header: t("columns.status"),
        cell: ({ getValue }) => {
          const status = getValue();
          return <StatusBadge color={statusColor(status)}>{t(`status.${status}`)}</StatusBadge>;
        },
      }),
      columnHelper.accessor("featured", {
        header: t("columns.featured"),
        cell: ({ getValue }) => (
          <Badge size="2xsmall" color={getValue() ? "blue" : "grey"}>
            {getValue() ? t("boolean.yes") : t("boolean.no")}
          </Badge>
        ),
      }),
      columnHelper.display({
        id: "actions",
        header: t("columns.actions"),
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="flex items-center gap-x-1">
              {item.status !== "approved" && (
                <Button
                  size="small"
                  variant="secondary"
                  disabled={moderateOne.isPending}
                  aria-label={t("actions.approveFor", { author: item.author_name })}
                  onClick={() => moderateOne.mutate({ id: item.id, status: "approved" })}
                >
                  {t("actions.approve")}
                </Button>
              )}
              {item.status !== "rejected" && (
                <Button
                  size="small"
                  variant="secondary"
                  disabled={moderateOne.isPending}
                  aria-label={t("actions.rejectFor", { author: item.author_name })}
                  onClick={() => moderateOne.mutate({ id: item.id, status: "rejected" })}
                >
                  {t("actions.reject")}
                </Button>
              )}
              {(item.status === "approved" || item.featured) && (
                <Button
                  size="small"
                  variant="transparent"
                  disabled={moderateOne.isPending}
                  aria-label={
                    item.featured
                      ? t("actions.unfeatureFor", { author: item.author_name })
                      : t("actions.featureFor", { author: item.author_name })
                  }
                  onClick={() => moderateOne.mutate({ id: item.id, featured: !item.featured })}
                >
                  {item.featured ? t("actions.unfeature") : t("actions.feature")}
                </Button>
              )}
            </div>
          );
        },
      }),
    ],
    [moderateOne, t],
  );

  const filters = useMemo(
    () => [
      filterHelper.accessor("status", {
        type: "radio",
        label: t("filters.status"),
        options: [
          { label: t("status.pending"), value: "pending" },
          { label: t("status.approved"), value: "approved" },
          { label: t("status.rejected"), value: "rejected" },
        ],
      }),
      filterHelper.accessor("rating", {
        type: "radio",
        label: t("filters.rating"),
        options: ["5", "4", "3", "2", "1"].map((value) => ({
          label: `${value} / 5`,
          value,
        })),
      }),
      filterHelper.accessor("language", {
        type: "radio",
        label: t("filters.language"),
        options: [
          { label: "EN", value: "en" },
          { label: "EL", value: "el" },
          { label: "DE", value: "de" },
          { label: "FR", value: "fr" },
        ],
      }),
      filterHelper.accessor("featured", {
        type: "radio",
        label: t("filters.featured"),
        options: [
          { label: t("boolean.yes"), value: "true" },
          { label: t("boolean.no"), value: "false" },
        ],
      }),
      filterHelper.accessor("product_id", {
        type: "string",
        label: t("filters.productId"),
        placeholder: "prod_...",
      }),
    ],
    [t],
  );

  const selectedIds = useMemo(
    () => Object.keys(rowSelection).filter((id) => rowSelection[id]),
    [rowSelection],
  );

  const hasActiveFilters = useMemo(
    () =>
      Object.values(filtering).some((value) => typeof value === "string" && value.trim() !== ""),
    [filtering],
  );

  const table = useDataTable({
    data: data?.reviews ?? [],
    columns,
    getRowId: (row) => row.id,
    rowCount: data?.count ?? 0,
    isLoading,
    filters,
    pagination: {
      state: pagination,
      onPaginationChange: setPagination,
    },
    filtering: {
      state: filtering,
      onFilteringChange: (next) => {
        setPagination((prev) => ({ ...prev, pageIndex: 0 }));
        setFiltering(next);
      },
    },
    rowSelection: {
      state: rowSelection,
      onRowSelectionChange: setRowSelection,
    },
  });

  const liveStatus =
    isLoading || isError
      ? ""
      : (data?.count ?? 0) === 0
        ? hasActiveFilters
          ? t("messages.filteredEmpty")
          : t("messages.empty")
        : t("messages.showingCount", { count: data?.count ?? 0 });

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h1">{t("title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("description")}
          </Text>
        </div>
      </div>
      <div role="status" aria-live="polite" className="sr-only">
        {liveStatus}
      </div>
      {isError ? (
        <div role="alert" className="px-6 py-4">
          <Text size="small" className="text-ui-fg-error">
            {t("messages.loadError")}
          </Text>
        </div>
      ) : (
        <DataTable instance={table}>
          <DataTable.Toolbar className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
            <DataTable.FilterMenu />
            {selectedIds.length > 0 && (
              <div
                role="region"
                aria-label={t("actions.bulkLabel")}
                className="flex flex-wrap items-center gap-2"
              >
                <Text size="small" weight="plus">
                  {t("messages.selectedCount", { count: selectedIds.length })}
                </Text>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  disabled={moderateBatch.isPending}
                  onClick={() => moderateBatch.mutate({ ids: selectedIds, status: "approved" })}
                >
                  {t("actions.approve")}
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  disabled={moderateBatch.isPending}
                  onClick={() => moderateBatch.mutate({ ids: selectedIds, status: "rejected" })}
                >
                  {t("actions.reject")}
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="secondary"
                  disabled={moderateBatch.isPending}
                  onClick={() => moderateBatch.mutate({ ids: selectedIds, featured: true })}
                >
                  {t("actions.feature")}
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant="transparent"
                  disabled={moderateBatch.isPending}
                  onClick={() => setRowSelection({})}
                >
                  {t("actions.clearSelection")}
                </Button>
              </div>
            )}
          </DataTable.Toolbar>
          <DataTable.Table
            emptyState={{
              empty: { heading: t("title"), description: t("messages.empty") },
              filtered: { heading: t("title"), description: t("messages.filteredEmpty") },
            }}
          />
          <DataTable.Pagination
            translations={{
              of: t("pagination.of"),
              results: t("pagination.results"),
              pages: t("pagination.pages"),
              prev: t("pagination.prev"),
              next: t("pagination.next"),
            }}
          />
        </DataTable>
      )}
    </Container>
  );
};

export const config = defineRouteConfig({ label: "Reviews" });

export default ReviewsPage;
