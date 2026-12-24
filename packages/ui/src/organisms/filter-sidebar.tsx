// Ours (T37, SETUP.md "Listing organisms (T37)"; SPEC §8.4: filters live in the URL, D42; ReUI Nova
// overhaul). The filters of a listing as a framed panel (matching ReUI Nova `filter-sidebar-2` /
// `card` option): an outer header with the heading and active count badge, the chosen filters as
// chips with their way off ("Clear all" among them), every facet's group in an accordion, and a
// footer holding "Apply filters" (plus "Clear all" when chips are rendered outside the sidebar).
// One GET form to the listing's `action`: the groups' fields are the query, the listing's other
// parameters (the sort) ride along as hidden inputs without the page, so a new filter starts at
// the first page, and the whole form works without JavaScript. The page decides where it stands
// (beside the products from `lg`; below `lg` it puts FilterDrawer, which holds the same fields);
// this is the panel alone, as tall as its content, with no scroll of its own. A server component.
// - It does NOT submit when a box is ticked. SortSelect submits on change because it has one
//   control and a choice made with a pointer is a whole decision; here a visitor ticks several boxes
//   and moves a price range, and a page load after each tick would drop the keyboard reader's place
//   (the focus returns to the top of a new page), re-draw the listing under a hand that has not
//   finished, and is a change of context on input (WCAG 3.2.2). "Apply filters" is the one
//   submit, so a visitor changes as much as they like and applies once. The counts beside the
//   options are the listing's as it was drawn, so they would be stale after the first tick anyway.
// - The form is a landmark named by the heading (`aria-labelledby`), so a reader of the page finds
//   the filters by their name. A page has one of them in view at a time (the drawer's form is in a
//   dialog that exists only while it is open), and the design system names each state's apart.
// - The sections' headings are one level under the panel's (`headingLevel`, 2 by default, so 3).
import type { Messages } from "@shopblok/i18n";
import { formatNumber } from "@shopblok/i18n/format";
import type { FilterPanel } from "@shopblok/registry/contracts";
import { Badge } from "@shopblok/ui/atoms/badge";
import { Button, buttonVariants } from "@shopblok/ui/atoms/button";
import { cn } from "@shopblok/ui/lib/utils";
import { ActiveFilterChips } from "@shopblok/ui/molecules/active-filter-chips";
import { Card, CardContent, CardFooter, CardHeader } from "@shopblok/ui/primitives/card";
import {
  Frame,
  FrameFooter,
  FrameHeader,
  FramePanel,
} from "@shopblok/ui/primitives/frame";
import NextLink from "next/link";
import { useId } from "react";
import type * as React from "react";
import { FilterFields } from "./filter-fields";

// `next/link` takes whatever an app with typed routes narrows its `href` to; ours is a string the
// app built.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

type FilterSidebarProps = Omit<
  React.ComponentProps<"form">,
  "children" | "action" | "method" | "aria-label" | "aria-labelledby"
> &
  FilterPanel & {
    /** The wording, from the catalog's `organisms.filterSidebar`. */
    copy: Messages["organisms"]["filterSidebar"];
    /** FilterGroup's wording, from the catalog's `molecules.filterGroup`. */
    groupCopy: Messages["molecules"]["filterGroup"];
    /** ActiveFilterChips' wording, from the catalog's `molecules.activeFilterChips`. */
    chipsCopy: Messages["molecules"]["activeFilterChips"];
    /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
    locale: string;
    /** The chips' links' `prefetch` (next/link); the design system passes `false`. */
    prefetch?: boolean | null;
    /** The panel's heading level; its sections sit one level under it. Default 2. */
    headingLevel?: 2 | 3 | 4;
    /** Which groups start open (FilterFields' `open`): every one, or the first (T84). */
    open?: "all" | "first";
    /** `false` leaves the chosen filters' chips out: the page draws them above its products (T84). */
    chips?: boolean;
    /** Outer shell style: ReUI Nova muted tray (`frame`, default) or ringed surface (`card`). */
    framing?: "frame" | "card";
  };

function FilterSidebar({
  action,
  groups,
  params,
  active,
  // The drawer's "show N results" is the only place that count is drawn.
  resultCount: _resultCount,
  copy,
  groupCopy,
  chipsCopy,
  locale,
  prefetch,
  headingLevel = 2,
  open = "all",
  chips = true,
  framing = "frame",
  className,
  ...props
}: FilterSidebarProps) {
  const headingId = useId();
  const Heading = `h${headingLevel}` as const;
  const activeCount = active?.filters.length ?? 0;
  const heading = (
    <Heading
      id={headingId}
      className="min-w-0 text-sm leading-snug font-semibold tracking-tight text-foreground wrap-anywhere"
    >
      {copy.title}
    </Heading>
  );
  const countBadge =
    activeCount > 0 ? (
      <Badge
        variant="secondary"
        size="sm"
        aria-hidden="true"
        data-slot="filter-sidebar-count"
        className="min-h-5 shrink-0 px-1.5 text-[0.625rem] leading-none tabular-nums"
      >
        {formatNumber(activeCount, locale)}
      </Badge>
    ) : null;
  const chipsBlock =
    active === undefined || !chips || activeCount === 0 ? null : (
      <div className="border-b border-border pb-3">
        <ActiveFilterChips active={active} copy={chipsCopy} locale={locale} prefetch={prefetch} />
      </div>
    );
  const fieldsNode = (
    <FilterFields
      groups={groups}
      params={params}
      copy={groupCopy}
      locale={locale}
      headingLevel={(headingLevel + 1) as 3 | 4 | 5}
      open={open}
    />
  );
  const applyButton = (
    <Button type="submit" size="default" data-slot="filter-sidebar-apply" className="w-full">
      {copy.apply}
    </Button>
  );
  // Avoid duplicating "Clear all" when ActiveFilterChips already renders it inside the panel.
  const clearFooterLink =
    active === undefined || chips || activeCount === 0 ? null : (
      <NextLink
        href={active.clearHref as LinkHref}
        prefetch={prefetch}
        data-slot="filter-sidebar-clear"
        aria-label={chipsCopy.clearAllLabel}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "w-full max-w-full text-muted-foreground hover:text-foreground",
        )}
      >
        <span className="min-w-0 wrap-anywhere">{chipsCopy.clearAll}</span>
      </NextLink>
    );

  return (
    <form
      action={action}
      method="get"
      aria-labelledby={headingId}
      data-slot="filter-sidebar"
      data-framing={framing}
      className={cn("min-w-0", className)}
      {...props}
    >
      {framing === "card" ? (
        <Card size="sm" className="min-w-0 gap-0 p-0">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
            {heading}
            {countBadge}
          </CardHeader>
          <CardContent className="flex min-w-0 flex-col gap-3 p-4">
            {chipsBlock}
            {fieldsNode}
          </CardContent>
          <CardFooter className="flex-col items-stretch gap-3.5 px-3 py-2.5">
            {applyButton}
            {clearFooterLink}
          </CardFooter>
        </Card>
      ) : (
        <Frame spacing="default" className="min-w-0">
          <FrameHeader className="flex-row items-center justify-between gap-2 px-3 py-2">
            {heading}
            {countBadge}
          </FrameHeader>
          <FramePanel className="flex min-w-0 flex-col gap-3 p-4 [--frame-panel-px:1rem] [--frame-panel-py:1rem]">
            {chipsBlock}
            {fieldsNode}
          </FramePanel>
          <FrameFooter className="gap-3.5 px-2.5 py-2">
            {applyButton}
            {clearFooterLink}
          </FrameFooter>
        </Frame>
      )}
    </form>
  );
}

export { FilterSidebar };
export type { FilterSidebarProps };
