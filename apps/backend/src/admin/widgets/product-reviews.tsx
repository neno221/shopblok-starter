import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { Badge, Button, Container, Heading, StatusBadge, Table, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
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
};

const statusColor = (status: ReviewStatus): "green" | "orange" | "red" => {
  if (status === "approved") return "green";
  if (status === "rejected") return "red";
  return "orange";
};

const ProductReviewsWidget = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const { t } = useTranslation("reviews");
  const queryClient = useQueryClient();
  const queryKey = ["product-reviews-widget", product.id];

  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () =>
      sdk.client.fetch<ProductReviewsResponse>(
        `/admin/reviews?product_id=${encodeURIComponent(product.id)}&limit=100`,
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
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
      toast.success(t("messages.updated"));
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const summary = useMemo(() => {
    const approved = (data?.reviews ?? []).filter((review) => review.status === "approved");
    if (approved.length === 0) return { average: "0.00", count: 0 };
    const total = approved.reduce((sum, review) => sum + review.rating, 0);
    return {
      average: (total / approved.length).toFixed(2),
      count: approved.length,
    };
  }, [data?.reviews]);

  const reviews = data?.reviews ?? [];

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
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            ...
          </Text>
        </div>
      ) : isError ? (
        <div className="px-6 py-4">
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
        <div className="overflow-x-auto">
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
                  <Table.Cell>{review.author_name}</Table.Cell>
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
                          onClick={() => moderate.mutate({ id: review.id, status: "rejected" })}
                        >
                          {t("actions.reject")}
                        </Button>
                      )}
                      <Button
                        size="small"
                        variant="transparent"
                        disabled={moderate.isPending}
                        onClick={() =>
                          moderate.mutate({ id: review.id, featured: !review.featured })
                        }
                      >
                        {review.featured ? t("actions.unfeature") : t("actions.feature")}
                      </Button>
                    </div>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>
      )}
    </Container>
  );
};

export const config = defineWidgetConfig({
  zone: "product.details.after",
});

export default ProductReviewsWidget;
