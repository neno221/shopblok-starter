// Ours (M8 T125, D164; WCAG 4.1.3, 2.5.8). A toggle button that saves or removes a product from
// the shopper's wishlist (`aria-pressed`), 44 x 44 px (`Button` `icon` or `default` size), with a
// filled heart when saved, a high-contrast chip over product pictures, and a polite `role="status"`
// live region announcing updates and errors.
"use client";

import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import { Button } from "@shopblok/ui/atoms/button";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { HeartIcon } from "lucide-react";
import { useState } from "react";

type WishlistToggleResult = {
  ok: boolean;
  action?: "added" | "removed";
  reason?: "full" | "error" | "busy";
};

type WishlistToggleProps = {
  productTitle: string;
  pressed: boolean;
  busy?: boolean;
  max?: number;
  /** `"chip"` for product card corners (high-contrast filled circle); `"button"` for BuyBox. */
  appearance?: "chip" | "button";
  /** Adds a high-contrast backdrop when placed over a product picture. */
  overPicture?: boolean;
  /** Initial announcement for design-system states. */
  initialStatus?: "added" | "removed" | "busy" | "full" | "error";
  copy: Messages["molecules"]["wishlistToggle"];
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  onToggle?: () => WishlistToggleResult | Promise<WishlistToggleResult | void> | void;
  className?: string;
};

const DEFAULT_MAX = 100;

function statusMessage(
  status: NonNullable<WishlistToggleProps["initialStatus"]>,
  copy: Messages["molecules"]["wishlistToggle"],
  max: number,
  locale: string,
): string {
  switch (status) {
    case "added":
      return copy.added;
    case "removed":
      return copy.removed;
    case "busy":
      return copy.busy;
    case "full":
      return formatMessage(copy.full, { max }, locale);
    case "error":
      return copy.error;
  }
}

function WishlistToggle({
  productTitle,
  pressed,
  busy = false,
  max = DEFAULT_MAX,
  appearance = "chip",
  overPicture = appearance === "chip",
  initialStatus,
  copy,
  locale,
  onToggle,
  className,
}: WishlistToggleProps) {
  const [announcement, setAnnouncement] = useState<{ text: string; seq: number }>(() => ({
    text: initialStatus === undefined ? "" : statusMessage(initialStatus, copy, max, locale),
    seq: 0,
  }));

  function announce(text: string) {
    setAnnouncement((prev) => ({ text, seq: prev.seq + 1 }));
  }

  function applyResult(result: WishlistToggleResult | void) {
    if (result === undefined) {
      announce(pressed ? copy.removed : copy.added);
      return;
    }
    if (result.ok) {
      const action = result.action ?? (pressed ? "removed" : "added");
      announce(action === "removed" ? copy.removed : copy.added);
      return;
    }
    if (result.reason === "busy") {
      return;
    }
    if (result.reason === "full") {
      announce(formatMessage(copy.full, { max }, locale));
      return;
    }
    announce(copy.error);
  }

  function handleClick() {
    if (busy) return;
    const outcome = onToggle?.();
    if (outcome instanceof Promise) {
      void outcome.then(applyResult, () => announce(copy.error));
      return;
    }
    applyResult(outcome);
  }

  return (
    <div
      data-slot="wishlist-toggle"
      data-appearance={appearance}
      data-state={busy ? "busy" : pressed ? "on" : "off"}
      className={cn("inline-flex min-w-0 items-center", className)}
    >
      {appearance === "chip" ? (
        <Button
          type="button"
          variant={pressed ? "default" : "outline"}
          size="icon"
          aria-pressed={pressed}
          disabled={busy}
          focusableWhenDisabled={busy}
          aria-busy={busy || undefined}
          aria-label={formatMessage(copy.saveLabel, { title: productTitle }, locale)}
          data-slot="wishlist-toggle-button"
          onClick={handleClick}
          className={cn(
            "rounded-full shadow-xs aria-disabled:pointer-events-none aria-disabled:opacity-60",
            !pressed && overPicture && "bg-background hover:bg-muted",
          )}
        >
          <HeartIcon aria-hidden="true" className={cn("size-4", pressed && "fill-current")} />
        </Button>
      ) : (
        <Button
          type="button"
          variant={pressed ? "default" : "outline"}
          aria-pressed={pressed}
          disabled={busy}
          focusableWhenDisabled={busy}
          aria-busy={busy || undefined}
          data-slot="wishlist-toggle-button"
          onClick={handleClick}
          className="max-w-full wrap-anywhere aria-disabled:pointer-events-none aria-disabled:opacity-60"
        >
          <HeartIcon aria-hidden="true" className={cn("size-4", pressed && "fill-current")} />
          <span data-slot="wishlist-toggle-label">{busy ? copy.busy : copy.save}</span>
          <VisuallyHidden>, {productTitle}</VisuallyHidden>
        </Button>
      )}
      <span role="status" aria-live="polite" data-slot="wishlist-toggle-status" className="sr-only">
        {announcement.text ? <span key={announcement.seq}>{announcement.text}</span> : null}
      </span>
    </div>
  );
}

export { WishlistToggle };
export type { WishlistToggleProps, WishlistToggleResult };
