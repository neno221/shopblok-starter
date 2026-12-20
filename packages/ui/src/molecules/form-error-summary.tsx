// Ours (S6, WCAG 3.3.1, 2.4.3): accessible form error summary shown above invalid forms. Lists each
// field error as an in-page anchor link to the matching input id so navigation works progressively
// without JavaScript, and moves focus to the summary on mount or when `focusKey` / errors change.
// Never imported by PDP or PLP components (first-load JS budget).
"use client";

import { cn } from "@shopblok/ui/lib/utils";
import { useEffect, useRef } from "react";

type FormErrorItem = {
  id: string;
  message: string;
};

type FormErrorSummaryProps = {
  heading: string;
  errors: readonly FormErrorItem[];
  /**
   * Token identifying a validation attempt (for example the `?f=` flash key) so repeated invalid
   * submissions with identical error messages still re-focus the summary.
   */
  focusKey?: string;
  /**
   * Controls automatic focus management. Defaults to `true`. Pass `false` to disable focusing, or
   * `"flash"` to focus only when `focusKey` is set or the URL carries a `?f=` flash parameter
   * (preventing resting design-system error stories from stealing focus).
   */
  autoFocus?: boolean | "flash";
  className?: string;
};

function FormErrorSummary({
  heading,
  errors,
  focusKey,
  autoFocus = true,
  className,
}: FormErrorSummaryProps) {
  const ref = useRef<HTMLDivElement>(null);
  const prevSignature = useRef<string | null>(null);
  const itemsKey = errors.map((error) => `${error.id}:${error.message}`).join("|");

  useEffect(() => {
    if (errors.length === 0 || autoFocus === false) {
      prevSignature.current = null;
      return;
    }
    const urlFlash =
      typeof window !== "undefined"
        ? (new URLSearchParams(window.location.search).get("f") ?? undefined)
        : undefined;
    const activeKey = focusKey ?? (urlFlash === "" ? undefined : urlFlash);
    if (autoFocus === "flash" && (activeKey === undefined || activeKey === "")) {
      return;
    }
    const signature = `${activeKey ?? ""}|${itemsKey}`;
    if (prevSignature.current !== signature) {
      prevSignature.current = signature;
      ref.current?.focus();
    }
  }, [autoFocus, errors.length, focusKey, itemsKey]);

  if (errors.length === 0) return null;

  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      data-slot="form-error-summary"
      className={cn(
        "rounded-md border border-destructive bg-background p-4 text-sm text-destructive outline-hidden focus:ring-3 focus:ring-ring focus-visible:ring-3 focus-visible:ring-ring",
        className,
      )}
    >
      <p className="font-medium wrap-break-word">{heading}</p>
      <ul className="mt-1 list-disc ps-5">
        {errors.map((error) => (
          <li key={`${error.id}:${error.message}`}>
            <a
              href={`#${error.id}`}
              className="inline-flex min-h-11 min-w-11 max-w-full items-center underline underline-offset-4 wrap-break-word outline-hidden focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring"
            >
              {error.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { FormErrorSummary };
export type { FormErrorItem, FormErrorSummaryProps };
