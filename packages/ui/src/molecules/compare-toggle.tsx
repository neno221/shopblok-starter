// Ours (M8 T123, D165; WCAG 4.1.3, 2.5.8). A toggle button that adds or removes a product from
// the shopper's comparison list (`aria-pressed`), visually 28 x 28 px (`icon-sm`) or 28 px (`sm`)
// with a 44 px `::after` hit area, and a polite `role="status"` live region that announces
// additions (including the first one, since `CompareTray`'s status region arrives already filled),
// removals, and the 4-item limit.
// - A client component, whole: keeps the last announcement in state so screen readers hear every
//   press, and formats messages at run time with `@shopblok/i18n/format` (never importing the
//   four catalogs).
"use client";

import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import { Button } from "@shopblok/ui/atoms/button";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { ScaleIcon } from "lucide-react";
import { useState } from "react";

type CompareToggleResult = {
  ok: boolean;
  reason?: "full" | "duplicate";
  count?: number;
};

type CompareToggleProps = {
  productTitle: string;
  pressed: boolean;
  /** Current count in the market's compare list. */
  count?: number;
  /** Maximum products the comparison takes (default 4). */
  max?: number;
  /** Whether the list is already at `max` and this product is not in it. */
  full?: boolean;
  /** `"chip"` for product card corners (high-contrast filled circle); `"button"` for BuyBox. */
  appearance?: "chip" | "button";
  /** Initial announcement for design-system states. */
  initialStatus?: "added" | "removed" | "full";
  copy: Messages["molecules"]["compareToggle"];
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  onToggle?: () => CompareToggleResult | void;
  className?: string;
};

const DEFAULT_MAX = 4;

function statusMessage(
  status: "added" | "removed" | "full",
  copy: Messages["molecules"]["compareToggle"],
  count: number,
  max: number,
  locale: string,
): string {
  if (status === "removed") return copy.removed;
  if (status === "full") return formatMessage(copy.full, { max }, locale);
  return formatMessage(copy.added, { count, max }, locale);
}

function CompareToggle({
  productTitle,
  pressed,
  count = 0,
  max = DEFAULT_MAX,
  full = false,
  appearance = "chip",
  initialStatus,
  copy,
  locale,
  onToggle,
  className,
}: CompareToggleProps) {
  const [announcement, setAnnouncement] = useState<string>(() =>
    initialStatus === undefined ? "" : statusMessage(initialStatus, copy, count, max, locale),
  );

  function handleClick() {
    const result = onToggle?.();
    if (result !== undefined) {
      if (result.ok) {
        setAnnouncement(
          pressed
            ? copy.removed
            : formatMessage(copy.added, { count: result.count ?? count + 1, max }, locale),
        );
      } else if (result.reason === "full") {
        setAnnouncement(formatMessage(copy.full, { max }, locale));
      }
      return;
    }
    if (!pressed && full) {
      setAnnouncement(formatMessage(copy.full, { max }, locale));
    } else if (pressed) {
      setAnnouncement(copy.removed);
    } else {
      setAnnouncement(formatMessage(copy.added, { count: Math.min(count + 1, max), max }, locale));
    }
  }

  return (
    <div
      data-slot="compare-toggle"
      data-appearance={appearance}
      data-state={pressed ? "on" : full ? "full" : "off"}
      className={cn("inline-flex min-w-0 items-center", className)}
    >
      {appearance === "chip" ? (
        <Button
          type="button"
          variant={pressed ? "default" : "outline"}
          size="icon-sm"
          aria-pressed={pressed}
          aria-label={formatMessage(
            pressed ? copy.removeLabel : copy.addLabel,
            { title: productTitle },
            locale,
          )}
          data-slot="compare-toggle-button"
          onClick={handleClick}
          className={cn(
            "relative rounded-full shadow-xs",
            !pressed && "bg-background/90 backdrop-blur-sm hover:bg-muted",
          )}
        >
          <ScaleIcon aria-hidden="true" className="size-3.5" />
        </Button>
      ) : (
        <Button
          type="button"
          variant={pressed ? "default" : "outline"}
          size="sm"
          aria-pressed={pressed}
          data-slot="compare-toggle-button"
          onClick={handleClick}
          className="relative max-w-full wrap-anywhere"
        >
          <ScaleIcon aria-hidden="true" className="size-3.5" />
          <span data-slot="compare-toggle-label">{pressed ? copy.comparing : copy.add}</span>
          <VisuallyHidden>, {productTitle}</VisuallyHidden>
        </Button>
      )}
      <span role="status" aria-live="polite" data-slot="compare-toggle-status" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}

export { CompareToggle };
export type { CompareToggleProps, CompareToggleResult };
