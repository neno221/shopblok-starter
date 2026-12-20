import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { Badge, Button, Container, Heading, StatusBadge, Table, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { sdk } from "../lib/sdk";

type ReviewStatus = "pending" | "approved" | "rejected";

type ProductReviewRow = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  language: string;
  author_name: string;
  status: ReviewStatus;
  featured: boolean;
  created_at: string;
};

type ProductReviewsResponse = {
  reviews: ProductReviewRow[];
  count: number;
  summary?: {
    average: number;
    count: number;
  };
};

const PAGE_SIZE = 20;

const statusColor = (status: ReviewStatus): "green" | "orange" | "red" => {
  if (status === "approved") return "green";
  if (status === "rejected") return "red";
  return "orange";
};

const ProductReviewsContent = ({ productId }: { productId: string }) => {
  const { t } = useTranslation("reviews");
  const queryClient = useQueryClient();
  const [pageIndex, setPageIndex] = useState(0);
  const queryKey = ["product-reviews-widget", productId, pageIndex];

  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () =>
      sdk.client.fetch<ProductReviewsResponse>(
        `/admin/reviews?product_id=${encodeURIComponent(productId)}&limit=${PAGE_SIZE}&offset=${pageIndex * PAGE_SIZE}`,
      ),
  });

  const moderate = useMutation({
    mutationFn: ({
      id,
      status,
      featured,
    }: {
      id: string;
      status?: ReviewStatus;
      featured?: boolean;
    }) =>
      sdk.client.fetch(`/admin/reviews/${id}`, {
        method: "POST",
        body: {
          ...(status !== undefined ? { status } : {}),
          ...(featured !== undefined ? { featured } : {}),
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["product-reviews-widget", productId] });
      void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
      toast.success(t("messages.updated"));
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const summary = {
    average: (data?.summary?.average ?? 0).toFixed(2),
    count: data?.summary?.count ?? 0,
  };

  const reviews = data?.reviews ?? [];
  const totalCount = data?.count ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h2">{t("widget.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("widget.summary", { average: summary.average, count: summary.count })}
          </Text>
        </div>
      </div>
      {isLoading ? (
        <div role="status" className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("messages.loading")}
          </Text>
        </div>
      ) : isError ? (
        <div role="alert" className="px-6 py-4">
          <Text size="small" className="text-ui-fg-error">
            {t("messages.loadError")}
          </Text>
        </div>
      ) : reviews.length === 0 ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("widget.noReviews")}
          </Text>
        </div>
      ) : (
        <>
          <div
            className="overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label={t("widget.title")}
          >
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>{t("columns.author")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("columns.rating")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("columns.review")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("columns.language")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("columns.status")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("columns.featured")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("columns.actions")}</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {reviews.map((review) => (
                  <Table.Row key={review.id}>
                    <th scope="row" className="h-12 py-0 pl-0 pr-6 text-left font-normal">
                      {review.author_name}
                    </th>
                    <Table.Cell>{`${review.rating} / 5`}</Table.Cell>
                    <Table.Cell>
                      <div className="max-w-xs">
                        {review.title && (
                          <Text size="small" weight="plus" className="truncate">
                            {review.title}
                          </Text>
                        )}
                        <Text size="xsmall" className="text-ui-fg-subtle line-clamp-2">
                          {review.body}
                        </Text>
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <Badge size="2xsmall" color="grey">
                        {review.language.toUpperCase()}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell>
                      <StatusBadge color={statusColor(review.status)}>
                        {t(`status.${review.status}`)}
                      </StatusBadge>
                    </Table.Cell>
                    <Table.Cell>
                      <Badge size="2xsmall" color={review.featured ? "blue" : "grey"}>
                        {review.featured ? t("boolean.yes") : t("boolean.no")}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex items-center gap-x-1">
                        {review.status !== "approved" && (
                          <Button
                            size="small"
                            variant="secondary"
                            disabled={moderate.isPending}
                            aria-label={t("actions.approveFor", { author: review.author_name })}
                            onClick={() => moderate.mutate({ id: review.id, status: "approved" })}
                          >
                            {t("actions.approve")}
                          </Button>
                        )}
                        {review.status !== "rejected" && (
                          <Button
                            size="small"
                            variant="secondary"
                            disabled={moderate.isPending}
                            aria-label={t("actions.rejectFor", { author: review.author_name })}
                            onClick={() => moderate.mutate({ id: review.id, status: "rejected" })}
                          >
                            {t("actions.reject")}
                          </Button>
                        )}
                        {(review.status === "approved" || review.featured) && (
                          <Button
                            size="small"
                            variant="transparent"
                            disabled={moderate.isPending}
                            aria-label={
                              review.featured
                                ? t("actions.unfeatureFor", { author: review.author_name })
                                : t("actions.featureFor", { author: review.author_name })
                            }
                            onClick={() =>
                              moderate.mutate({ id: review.id, featured: !review.featured })
                            }
                          >
                            {review.featured ? t("actions.unfeature") : t("actions.feature")}
                          </Button>
                        )}
                      </div>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
          {pageCount > 1 && (
            <nav
              aria-label={t("pagination.label")}
              className="flex items-center justify-end gap-x-2 border-t px-6 py-3"
            >
              <Button
                size="small"
                variant="secondary"
                disabled={pageIndex === 0}
                onClick={() => setPageIndex((prev) => Math.max(0, prev - 1))}
              >
                {t("actions.previous")}
              </Button>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t("pagination.pageOf", { page: pageIndex + 1, total: pageCount })}
              </Text>
              <Button
                size="small"
                variant="secondary"
                disabled={pageIndex + 1 >= pageCount}
                onClick={() => setPageIndex((prev) => prev + 1)}
              >
                {t("actions.next")}
              </Button>
            </nav>
          )}
        </>
      )}
    </Container>
  );
};

const ProductReviewsWidget = ({ data: product }: DetailWidgetProps<AdminProduct>) => (
  <ProductReviewsContent key={product.id} productId={product.id} />
);

export const config = defineWidgetConfig({
  zone: "product.details.after",
});

export default ProductReviewsWidget;
