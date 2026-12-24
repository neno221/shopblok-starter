// Ours (T38, SETUP.md "Product-page organisms (T38)"; SPEC §8.4, D41, D44, D49). The part of a
// product page where a shopper decides: the title, the rating with a link to the reviews, the
// price, the options, the stock, the quantity and the button that adds the choice to the cart, in
// one `<form>`. A client component as a whole, as CookieConsent is: it keeps the choice and the
// quantity in state and takes functions (`onSelectionChange`, a server action as `action`).
// - The choice starts from `selection` and follows that prop when it changes (the URL's back and
//   forward; `useChosenSelection`), and every change the shopper makes calls `onSelectionChange`
//   with the whole choice, so M3 writes it into the URL. VariantSelector is controlled, and given
//   `name`, so its radio inputs post as `options.{option id}` without JavaScript; with a full
//   choice the hidden `variantId` input carries the variant, and the quantity field is named
//   `quantity`. Before any script has run the form therefore still posts the options and the
//   quantity as the page was rendered, and the server (M3) checks the choice again: nothing here is
//   the only line of defence.
// - Add to cart is disabled until every option has a value (SPEC §8.4), and it is `aria-disabled`,
//   never `disabled`. A real `disabled` attribute takes the button out of the Tab order, so a
//   keyboard shopper would not find it, and it hides the reason. The button stays focusable and
//   says why in a visible line ("Choose Colour and Size to add it to the cart", the missing
//   options' titles joined by `formatList`) that `aria-describedby` points at. Pressing it, or Enter
//   in the quantity field, does not submit: the form's `onSubmit` cancels the submission and moves
//   focus to the first missing option's radio group, so a shopper who pressed it is taken to what
//   is missing. The same holds for a variant that cannot be bought (`available: false`, or a
//   combination the product does not make): the button says "Sold out" and sends nothing. Because
//   the guard is on the form and not on the button, the sticky bar's button (MobileStickyATC,
//   `form={formId}`) is covered too, and so is a press while a request is already `adding`.
// - `status` is where adding stands, and it is M3's: `adding` puts "Adding to cart…" and a spinner
//   on the button (still `aria-disabled`, so it cannot be sent twice), and `added` and `error` say
//   their words in one polite `role="status"` region that is always in the page, so a screen reader
//   hears the change (WCAG 4.1.3). `idle` leaves it empty. The stock line is a polite live region
//   too: it appears when the last option is chosen, and "Only 3 left" is news.
// - A buy box without an `action` sends nothing (the design system's stories pass none, and a page
//   that reloaded itself with the choice in its query string would be no use to anyone). A shop
//   always passes one.
// - The size guide (SizeGuideDialog, the page's to pass) goes on the size option's label line, at
//   its end (VariantSelector's `labelEnd`); a product with no size option gets it under the options.
//   The quick view never passes one, because a dialog does not open another.
// - Ids: the form, the options' wrapper and the button take the ids a page gives them, so the
//   sticky bar can submit this form (`formId`), link to its options (`optionsId`) and watch its
//   button (`buttonId`); any other falls back to ids made from `useId`, which are unique on a page
//   with several boxes (the design system's states). `titleId` names the heading, so the quick
//   view's dialog can be named by it: one name, not two.
// - Layout: a column that never grows wider than its container (`min-w-0`), with titles and labels
//   that wrap in any language (`wrap-anywhere`) and never truncate. Every control is 44 px: the
//   reviews link, the options (Swatch and SizePill), the stepper and the button.
"use client";

import type { Messages } from "@shopblok/i18n";
import { formatList, formatMessage, formatNumber } from "@shopblok/i18n/format";
import type {
  BuyBox as BuyBoxContent,
  ProductOption,
  VariantSelection,
} from "@shopblok/registry/contracts";
import { Button } from "@shopblok/ui/atoms/button";
import { QuantityStepper } from "@shopblok/ui/atoms/quantity-stepper";
import { Rating } from "@shopblok/ui/atoms/rating";
import { Spinner } from "@shopblok/ui/atoms/spinner";
import { StockIndicator } from "@shopblok/ui/atoms/stock-indicator";
import { cn } from "@shopblok/ui/lib/utils";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { VariantSelector } from "@shopblok/ui/molecules/variant-selector";
import { CheckIcon, CircleAlertIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type * as React from "react";
import { missingOptions, priceFor, stockFor, variantFor } from "./buy-box-choice";
import { useChosenSelection } from "./use-chosen-selection";

/** The wording a buy box draws: its own and its molecules' and atoms'. */
type BuyBoxCopy = {
  buyBox: Messages["organisms"]["buyBox"];
  variantSelector: Messages["molecules"]["variantSelector"];
  priceBlock: Messages["molecules"]["priceBlock"];
  quantityStepper: Messages["atoms"]["quantityStepper"];
  stock: Messages["atoms"]["stock"];
  rating: Messages["atoms"]["rating"];
};

/** Where adding to the cart stands: the button draws it and the box announces it. */
type AddStatus = "idle" | "adding" | "added" | "error";

type BuyBoxProps = BuyBoxContent & {
  copy: BuyBoxCopy;
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /** The form's action: M3's server action, which gets `variantId` and `quantity`. */
  action?: string | ((formData: FormData) => void | Promise<void>);
  /** Called with the whole choice when the visitor changes it (M3 writes it into the URL, SPEC §8.4). */
  onSelectionChange?: (selection: VariantSelection) => void;
  /** Called with the clamped quantity when the visitor changes it (M8 T121). */
  onQuantityChange?: (quantity: number) => void;
  /** Express buy-now buttons under Add to cart (M8 T121); hidden while `data-express="hidden"`. */
  express?: React.ReactNode;
  /** Failure announcement when returning from a declined/unpaid/rejected express buy now (M8 T121). */
  expressError?: string;
  /** Optional interactive action(s) (e.g. compare toggle) placed below the cart/express stack. */
  actions?: React.ReactNode;
  /** Where adding stands (M3's): `adding` while it is sent, then `added` or `error`. */
  status?: AddStatus;
  /** The size guide's trigger (SizeGuideDialog), drawn beside the size option. */
  sizeGuide?: React.ReactNode;
  /**
   * The title's level: 1 on the product page, 2 in the quick view (whose dialog has the title). The
   * design system's states sit under headings of their own, so 3 and 4 are there for it.
   */
  headingLevel?: 1 | 2 | 3 | 4;
  /** Where the rating's link goes: the reviews section's id ("#reviews"). Without it, no link. */
  reviewsHref?: string;
  /** The form's id: MobileStickyATC's button submits this form (`form`). */
  formId?: string;
  /** The id of the options' wrapper: the sticky bar's "Choose options" link goes there. */
  optionsId?: string;
  /** The id of the add-to-cart button: the sticky bar shows once it leaves the window. */
  buttonId?: string;
  /** The id of the title: the quick view's dialog is named by it. */
  titleId?: string;
  className?: string;
};

/** The scale of the rating, as the contract has it. */
const MAX_STARS = 5;

const HEADINGS = ["h1", "h2", "h3", "h4"] as const;

// The classes of a link in a line of its own: for a plain `<a>` (the reviews link is an in-page
// `#` link, so next/link has nothing to do), with a 44 px vertical hit area via `::after`.
const LINK =
  "relative inline-flex min-h-7 items-center rounded-xs text-sm text-muted-foreground underline decoration-border underline-offset-4 transition-colors outline-none after:absolute after:inset-x-0 after:-inset-y-[9px] after:content-[''] hover:text-foreground hover:decoration-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function BuyBox({
  product,
  selection,
  quantity,
  maxQuantity,
  notes,
  copy,
  locale,
  action,
  onSelectionChange,
  onQuantityChange,
  express,
  expressError,
  actions,
  status = "idle",
  sizeGuide,
  headingLevel = 1,
  reviewsHref,
  formId,
  optionsId,
  buttonId,
  titleId,
  className,
}: BuyBoxProps) {
  const base = useId();
  const ids = {
    form: formId ?? `${base}-form`,
    options: optionsId ?? `${base}-options`,
    button: buttonId ?? `${base}-add`,
    title: titleId ?? `${base}-title`,
    choose: `${base}-choose`,
    quantity: `${base}-quantity`,
  };
  const optionsRef = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useChosenSelection(selection);
  // The quantity follows its prop and stays clamped to `maxQuantity` in state so switching to a
  // tighter cap and back does not jump back to the old unclamped number.
  const [amount, setAmount] = useState<number | null>(() => Math.min(quantity, maxQuantity));
  const [followedQuantity, setFollowedQuantity] = useState(quantity);
  if (followedQuantity !== quantity) {
    setFollowedQuantity(quantity);
    setAmount(Math.min(quantity, maxQuantity));
  }
  if (amount !== null && amount > maxQuantity) {
    setAmount(maxQuantity);
  }

  const missing = missingOptions(product, chosen);
  const variant = variantFor(product, chosen);
  const purchasable = variant?.available === true;
  const soldOut = missing.length === 0 && !purchasable;
  const adding = status === "adding";
  // The button works only for a variant that can be bought, and only once at a time.
  const blocked = !purchasable || adding;
  // What the stepper shows: the shopper's number, held to what a line takes now (a variant with
  // three left caps a ten chosen on another one).
  const shownQuantity = amount === null ? null : Math.min(amount, maxQuantity);
  const onQuantityChangeRef = useRef(onQuantityChange);
  const lastQuantityRef = useRef<{ prop: number; effective: number | null } | null>(null);
  useEffect(() => {
    onQuantityChangeRef.current = onQuantityChange;
  });
  useEffect(() => {
    const previous = lastQuantityRef.current;
    lastQuantityRef.current = { prop: quantity, effective: shownQuantity };
    if (shownQuantity === null) return;
    if (previous === null) {
      if (shownQuantity !== quantity) onQuantityChangeRef.current?.(shownQuantity);
      return;
    }
    const propChanged = previous.prop !== quantity;
    if (propChanged) {
      if (shownQuantity !== quantity) onQuantityChangeRef.current?.(shownQuantity);
    } else if (previous.effective !== null && shownQuantity !== previous.effective) {
      onQuantityChangeRef.current?.(shownQuantity);
    }
  }, [quantity, shownQuantity]);
  // "Added to cart" and the error answer the choice and the quantity that were sent. M3's status
  // stays on its last answer until the next submit, so once the shopper moves away from the
  // answered choice or quantity, clear it permanently (`asked: null`) so returning to the original
  // variant does not resurrect a stale status banner.
  const asked = JSON.stringify([
    product.id,
    product.options.map((option) => chosen[option.id] ?? ""),
    shownQuantity,
  ]);
  const [answered, setAnswered] = useState<{ status: AddStatus; asked: string | null }>({
    status,
    asked,
  });
  if (answered.status !== status) {
    setAnswered({ status, asked });
  } else if (answered.asked !== null && answered.asked !== asked) {
    setAnswered({ status, asked: null });
  }
  const answerShown = answered.status === status && answered.asked === asked;

  const Heading = HEADINGS[headingLevel - 1] ?? "h1";
  const { rating } = product;
  // The size guide goes on the size option's label line; a product with no size option has none to
  // go on, and gets it under the options.
  const sizeOption = product.options.find((option) => option.kind === "size");
  const guideOnLabel =
    sizeGuide !== undefined && sizeOption !== undefined
      ? { [sizeOption.id]: sizeGuide }
      : undefined;

  function choose(next: VariantSelection) {
    setChosen(next);
    onSelectionChange?.(next);
  }

  /** Moves focus into the group of an option: its chosen radio, or its first. */
  function focusOption(option: ProductOption) {
    const index = product.options.findIndex((candidate) => candidate.id === option.id);
    const group = optionsRef.current?.querySelectorAll<HTMLElement>(
      '[data-slot="variant-selector-option"]',
    )[index];
    const radio =
      group?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ??
      group?.querySelector<HTMLElement>('[role="radio"]');
    radio?.focus();
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    if (action !== undefined && !blocked && shownQuantity !== null && shownQuantity >= 1) return;
    event.preventDefault();
    const first = missing[0];
    if (first !== undefined && !adding) {
      focusOption(first);
    } else if (!blocked && (shownQuantity === null || shownQuantity < 1)) {
      const input = document.getElementById(ids.quantity);
      if (input instanceof HTMLInputElement) input.focus();
    }
  }

  const shortNotes = notes.length > 1 && notes.every((note) => note.length <= 42);

  return (
    <form
      id={ids.form}
      action={action}
      method={typeof action === "string" ? "post" : undefined}
      onSubmit={submit}
      data-slot="buy-box"
      data-status={status}
      className={cn("flex min-w-0 flex-col gap-5", className)}
    >
      <div className="flex min-w-0 flex-col gap-2.5 border-b border-border pb-5">
        <Heading
          id={ids.title}
          data-slot="buy-box-title"
          className="min-w-0 text-2xl leading-tight font-semibold tracking-tight text-balance wrap-anywhere md:text-3xl"
        >
          {product.title}
        </Heading>
        {rating === undefined || rating.count === 0 ? null : (
          <div
            data-slot="buy-box-rating"
            className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1"
          >
            <Rating
              value={rating.average}
              max={MAX_STARS}
              label={formatMessage(
                copy.rating.label,
                {
                  value: formatNumber(rating.average, locale, { maximumFractionDigits: 1 }),
                  max: formatNumber(MAX_STARS, locale),
                },
                locale,
              )}
              valueText={formatNumber(rating.average, locale, { maximumFractionDigits: 1 })}
            />
            {reviewsHref === undefined ? (
              <span data-slot="buy-box-reviews" className="text-sm text-muted-foreground">
                {formatMessage(copy.buyBox.reviews, { count: rating.count }, locale)}
              </span>
            ) : (
              <a href={reviewsHref} data-slot="buy-box-reviews" className={LINK}>
                {formatMessage(copy.buyBox.reviews, { count: rating.count }, locale)}
              </a>
            )}
          </div>
        )}
        <PriceBlock
          price={priceFor(product, variant)}
          copy={copy.priceBlock}
          locale={locale}
          size="lg"
          className="pt-1"
        />
      </div>
      <div
        id={ids.options}
        ref={optionsRef}
        data-slot="buy-box-options"
        className="flex min-w-0 scroll-mt-24 flex-col"
      >
        <VariantSelector
          options={product.options}
          variants={product.variants}
          value={chosen}
          onValueChange={choose}
          copy={copy.variantSelector}
          locale={locale}
          name="options"
          labelEnd={guideOnLabel}
        />
        {sizeGuide !== undefined && guideOnLabel === undefined ? (
          <div data-slot="buy-box-size-guide" className="mt-4 flex">
            {sizeGuide}
          </div>
        ) : null}
        <div aria-live="polite" data-slot="buy-box-stock">
          {variant === undefined ? null : (
            <StockIndicator {...stockFor(variant, copy.stock, locale)} className="mt-4" />
          )}
        </div>
      </div>
      <input type="hidden" name="variantId" value={variant?.id ?? ""} />
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 flex-col gap-2">
          <label
            htmlFor={ids.quantity}
            className="text-xs font-medium tracking-wide text-muted-foreground uppercase wrap-anywhere"
          >
            {copy.quantityStepper.label}
          </label>
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <div data-slot="buy-box-quantity" className="shrink-0">
              <QuantityStepper
                id={ids.quantity}
                name="quantity"
                value={shownQuantity}
                onValueChange={(next) => {
                  const clamped = next === null ? null : Math.min(next, maxQuantity);
                  setAmount(clamped);
                  if (clamped !== null) {
                    lastQuantityRef.current = { prop: quantity, effective: clamped };
                    onQuantityChange?.(clamped);
                  }
                }}
                // An emptied field is not a quantity: leaving it puts the starting number back.
                onValueCommitted={(next) => {
                  if (next === null) {
                    const restored = Math.min(quantity, maxQuantity);
                    setAmount(restored);
                    lastQuantityRef.current = { prop: quantity, effective: restored };
                    onQuantityChange?.(restored);
                  }
                }}
                min={1}
                max={maxQuantity}
                locale={locale}
                disabled={soldOut}
                label={copy.quantityStepper.label}
                decrementLabel={copy.quantityStepper.decrease}
                incrementLabel={copy.quantityStepper.increase}
              />
            </div>
            <div className="min-w-0 flex-[1_1_12rem]">
              <Button
                id={ids.button}
                type="submit"
                size="lg"
                data-slot="buy-box-add"
                aria-disabled={blocked ? true : undefined}
                aria-describedby={missing.length > 0 ? ids.choose : undefined}
                aria-busy={adding ? true : undefined}
                className="w-full max-w-full wrap-anywhere aria-disabled:pointer-events-auto aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-primary"
              >
                {adding ? <Spinner aria-hidden="true" label={copy.buyBox.adding} /> : null}
                <span data-slot="buy-box-add-label">
                  {adding ? copy.buyBox.adding : soldOut ? copy.buyBox.soldOut : copy.buyBox.add}
                </span>
              </Button>
            </div>
          </div>
        </div>
        {missing.length === 0 ? null : (
          <p
            id={ids.choose}
            data-slot="buy-box-choose"
            className="mt-2 text-sm text-muted-foreground"
          >
            {formatMessage(
              copy.buyBox.choose,
              {
                options: formatList(
                  missing.map((option) => option.title),
                  locale,
                ),
              },
              locale,
            )}
          </p>
        )}
        <div role="status" data-slot="buy-box-status">
          {status === "added" && answerShown ? (
            <p className="mt-2 flex items-start gap-1.5 text-sm font-medium text-success-foreground">
              <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              <span className="wrap-anywhere">{copy.buyBox.added}</span>
            </p>
          ) : null}
          {status === "error" && answerShown ? (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-destructive">
              <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="wrap-anywhere">{copy.buyBox.error}</span>
            </p>
          ) : null}
          {expressError !== undefined && expressError !== "" ? (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-destructive">
              <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="wrap-anywhere">{expressError}</span>
            </p>
          ) : null}
        </div>
        {express === undefined || express === null ? null : (
          <div
            data-slot="buy-box-express"
            className="mt-3 flex min-w-0 flex-col has-[[data-express=hidden]]:hidden"
          >
            {express}
          </div>
        )}
        {actions === undefined ? null : (
          <div
            data-slot="buy-box-actions"
            className="mt-3 flex flex-wrap items-center gap-2 empty:hidden"
          >
            {actions}
          </div>
        )}
      </div>
      {notes.length === 0 ? null : (
        <ul
          role="list"
          aria-label={copy.buyBox.notes}
          data-slot="buy-box-notes"
          className={cn(
            "min-w-0 border-t border-border pt-4 text-sm text-muted-foreground",
            shortNotes ? "grid grid-cols-1 gap-2 sm:grid-cols-2" : "flex flex-col gap-2",
          )}
        >
          {notes.map((note, index) => (
            <li
              key={`${index}-${note}`}
              className={cn(
                "flex min-w-0 items-start gap-2",
                shortNotes && "rounded-lg border border-dashed border-border bg-muted/30 p-2.5 text-xs",
              )}
            >
              <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              <span className="min-w-0 wrap-anywhere">{note}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

export { BuyBox };
export type { AddStatus, BuyBoxCopy, BuyBoxProps };
