// Ours (M8 T126, D164): Shared parts for the wishlist template's two layouts (`grid` and `list`)
// and the account's wishlist tab. Plain `<form>` actions work without JavaScript for signed-in
// shoppers; guests receive a browser-storage notice without scripts and live items via the island.
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import type { WishlistEntry, WishlistPage } from "@shopblok/registry/contracts";
import { Badge } from "@shopblok/ui/atoms/badge";
import { Button, buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { minutesToWait } from "@shopblok/ui/lib/refusal";
import { cn } from "@shopblok/ui/lib/utils";
import { EmptyState } from "@shopblok/ui/molecules/empty-state";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { Card } from "@shopblok/ui/primitives/card";
import { CircleCheckIcon, HeartIcon, ImageOffIcon, TriangleAlertIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import { FormAlert } from "../form-parts";

type LinkHref = React.ComponentProps<typeof NextLink>["href"];
type FormAction = React.ComponentProps<"form">["action"];

type WishlistErrors = {
  form?: keyof Messages["templates"]["account"]["formErrors"];
  /** With `too-many` (M7 D142): the seconds to wait, said in whole minutes. */
  retryAfter?: number;
};

type WishlistCopy = {
  wishlist: Messages["templates"]["wishlist"];
  price: Messages["molecules"]["priceBlock"];
  stock: Messages["atoms"]["stock"];
  formErrors: Messages["templates"]["account"]["formErrors"];
  cartErrors: Pick<
    Messages["templates"]["cart"]["errors"],
    "not-found" | "rejected" | "unavailable"
  >;
};

function wishlistCopy(messages: Messages): WishlistCopy {
  return {
    wishlist: messages.templates.wishlist,
    price: messages.molecules.priceBlock,
    stock: messages.atoms.stock,
    formErrors: messages.templates.account.formErrors,
    cartErrors: {
      "not-found": messages.templates.cart.errors["not-found"],
      rejected: messages.templates.cart.errors.rejected,
      unavailable: messages.templates.cart.errors.unavailable,
    },
  };
}

function formatWishlistError(
  errors: WishlistErrors | undefined,
  copy: Pick<WishlistCopy, "formErrors">,
  locale: string,
): string | undefined {
  if (errors?.form === undefined) return undefined;
  if (errors.form === "too-many") {
    return formatMessage(
      copy.formErrors["too-many"],
      { minutes: minutesToWait(errors.retryAfter) },
      locale,
    );
  }
  return copy.formErrors[errors.form];
}

type WishlistTemplateProps = WishlistPage & {
  copy: WishlistCopy;
  locale: string;
  addToCartAction?: FormAction;
  removeAction?: FormAction;
  errors?: WishlistErrors;
  /** Renders the browser-storage notice for guests without JavaScript. */
  noScriptGuest?: boolean;
  /** Replaces the body in guest mode with the client-side island. */
  slots?: { body?: React.ReactNode };
  prefetch?: boolean | null;
  mainId?: string;
  as?: "main" | "div";
  className?: string;
};

type WishlistItemsProps = {
  items: readonly WishlistEntry[];
  copy: WishlistCopy;
  locale: string;
  addToCartAction?: FormAction;
  removeAction?: FormAction;
  prefetch?: boolean | null;
};

type WishlistContentProps = WishlistItemsProps & {
  variant: WishlistPage["variant"];
  continueHref: string;
  loginHref?: string;
  noScriptGuest?: boolean;
  errorMessage?: string;
  headingLevel?: 2 | 3;
};

const method = (action: FormAction) => (typeof action === "function" ? undefined : "post");

function WishlistStockBadge({ inStock, copy }: { inStock: boolean; copy: WishlistCopy["stock"] }) {
  const IconGlyph = inStock ? CircleCheckIcon : TriangleAlertIcon;
  return (
    <Badge
      data-slot="stock-indicator"
      data-status={inStock ? "in-stock" : "out"}
      variant={inStock ? "success-light" : "warning-light"}
      radius="full"
      size="sm"
    >
      <IconGlyph aria-hidden="true" className="size-3 shrink-0" />
      <span>{inStock ? copy.inStock : copy.outOfStock}</span>
    </Badge>
  );
}

function WishlistMedia({
  item,
  sizes,
  ratio = "portrait",
  className,
}: {
  item: WishlistEntry;
  sizes: string;
  ratio?: "portrait" | "square";
  className?: string;
}) {
  if (item.image === undefined) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "flex w-full items-center justify-center rounded-lg bg-muted text-muted-foreground",
          ratio === "square" ? "aspect-square" : "aspect-[4/5]",
          className,
        )}
      >
        <ImageOffIcon className="size-6" />
      </div>
    );
  }
  return (
    <Image
      src={item.image.src}
      alt=""
      sizes={sizes}
      ratio={ratio}
      radius="lg"
      className={className}
    />
  );
}

function WishlistItemActions({
  item,
  copy,
  addToCartAction,
  removeAction,
  prefetch,
  buttonSize = "default",
  layout = "stack",
}: {
  item: WishlistEntry;
  copy: WishlistCopy;
  addToCartAction?: FormAction;
  removeAction?: FormAction;
  prefetch?: boolean | null;
  buttonSize?: "default" | "sm";
  layout?: "stack" | "row";
}) {
  const words = copy.wishlist;
  const directVariantId =
    item.chosenVariantId ?? (item.choices.length === 1 ? item.choices[0]?.variantId : undefined);
  const canAdd =
    item.availableInMarket &&
    item.inStock &&
    directVariantId !== undefined &&
    addToCartAction !== undefined;
  const canChoose =
    item.availableInMarket &&
    item.inStock &&
    directVariantId === undefined &&
    item.choices.length > 1;
  const isRow = layout === "row";

  return (
    <div
      data-slot="wishlist-item-actions"
      className={cn("flex min-w-0 gap-2", isRow ? "flex-col sm:flex-row sm:items-center" : "flex-col")}
    >
      {!item.availableInMarket ? (
        <p data-slot="wishlist-unavailable" className="text-xs font-medium text-muted-foreground">
          {words.unavailable}
        </p>
      ) : canAdd ? (
        <form
          action={addToCartAction}
          method={method(addToCartAction)}
          data-slot="wishlist-add-form"
          className={isRow ? "sm:shrink-0" : undefined}
        >
          <input type="hidden" name="variantId" value={directVariantId} />
          <input type="hidden" name="quantity" value="1" />
          <Button type="submit" size={buttonSize} data-slot="wishlist-add-to-cart" className="w-full">
            {words.addToCart}
            <VisuallyHidden>: {item.title}</VisuallyHidden>
          </Button>
        </form>
      ) : canChoose ? (
        <NextLink
          href={item.href as LinkHref}
          prefetch={prefetch}
          data-slot="wishlist-choose-options"
          className={cn(
            buttonVariants({ variant: "outline", size: buttonSize }),
            "relative wrap-anywhere",
            isRow ? "w-full sm:w-auto sm:shrink-0" : "w-full",
          )}
        >
          {words.chooseOptions}
          <VisuallyHidden>: {item.title}</VisuallyHidden>
        </NextLink>
      ) : null}
      <form
        action={removeAction}
        method={method(removeAction)}
        data-slot="wishlist-remove-form"
        className={isRow ? "sm:shrink-0" : undefined}
      >
        <input type="hidden" name="productId" value={item.id} />
        <Button
          type="submit"
          size={buttonSize}
          variant={item.availableInMarket ? "ghost" : "outline"}
          data-slot="wishlist-remove"
          className={cn(
            isRow ? "w-full sm:w-auto" : "w-full",
            item.availableInMarket ? "text-muted-foreground" : undefined,
          )}
        >
          {words.remove}
          <VisuallyHidden>: {item.title}</VisuallyHidden>
        </Button>
      </form>
    </div>
  );
}

function WishlistEmptyState({
  continueHref,
  copy,
  headingLevel = 2,
  prefetch,
}: {
  continueHref: string;
  copy: WishlistCopy;
  headingLevel?: 2 | 3;
  prefetch?: boolean | null;
}) {
  return (
    <EmptyState
      data-slot="wishlist-empty"
      icon={HeartIcon}
      title={copy.wishlist.emptyTitle}
      text={copy.wishlist.emptyText}
      action={{ label: copy.wishlist.emptyAction, href: continueHref }}
      headingLevel={headingLevel}
      prefetch={prefetch}
    />
  );
}

function WishlistGuestNoScript({
  loginHref,
  copy,
  prefetch,
}: {
  loginHref: string;
  copy: WishlistCopy;
  prefetch?: boolean | null;
}) {
  return (
    <Card
      data-slot="wishlist-guest-noscript"
      className="min-w-0 gap-4 rounded-xl p-6 ring-1 ring-foreground/10"
    >
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground wrap-anywhere">
        {copy.wishlist.guestNoScript}
      </p>
      <NextLink
        href={loginHref as LinkHref}
        prefetch={prefetch}
        data-slot="wishlist-guest-signin"
        className={cn(buttonVariants({ variant: "default", size: "lg" }), "relative self-start")}
      >
        {copy.wishlist.guestSignIn}
      </NextLink>
    </Card>
  );
}

function WishlistGridItems({
  items,
  copy,
  locale,
  addToCartAction,
  removeAction,
  prefetch,
}: WishlistItemsProps) {
  return (
    <ul
      role="list"
      data-slot="wishlist-grid"
      className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {items.map((item) => (
        <li
          key={item.id}
          data-slot="wishlist-item"
          data-product-id={item.id}
          className="flex min-w-0"
        >
          <Card className="w-full min-w-0 gap-3 rounded-xl p-3 ring-1 ring-foreground/10">
            <WishlistMedia
              item={item}
              sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw"
              ratio="portrait"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              {item.availableInMarket ? (
                <NextLink
                  href={item.href as LinkHref}
                  prefetch={prefetch}
                  data-slot="wishlist-item-title"
                  className="relative inline-flex min-h-8 items-center text-sm leading-snug font-medium text-foreground no-underline after:absolute after:inset-x-0 after:-inset-y-[6px] after:content-[''] hover:underline"
                >
                  <span className="wrap-anywhere">{item.title}</span>
                </NextLink>
              ) : (
                <p
                  data-slot="wishlist-item-title"
                  className="text-sm leading-snug font-medium wrap-anywhere"
                >
                  {item.title}
                </p>
              )}
              {item.chosenVariantLabel === undefined ? null : (
                <p
                  data-slot="wishlist-item-variant"
                  className="text-xs text-muted-foreground wrap-anywhere"
                >
                  {item.chosenVariantLabel}
                </p>
              )}
              {item.availableInMarket && item.price !== undefined ? (
                <PriceBlock
                  price={item.price}
                  copy={copy.price}
                  locale={locale}
                  size="sm"
                  className="tabular-nums"
                />
              ) : null}
              {item.availableInMarket ? (
                <WishlistStockBadge inStock={item.inStock} copy={copy.stock} />
              ) : null}
              <div className="mt-auto pt-2">
                <WishlistItemActions
                  item={item}
                  copy={copy}
                  addToCartAction={addToCartAction}
                  removeAction={removeAction}
                  prefetch={prefetch}
                  buttonSize="default"
                  layout="stack"
                />
              </div>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function WishlistListItems({
  items,
  copy,
  locale,
  addToCartAction,
  removeAction,
  prefetch,
}: WishlistItemsProps) {
  return (
    <ul
      role="list"
      data-slot="wishlist-list"
      className="flex min-w-0 flex-col divide-y divide-border border-y border-border"
    >
      {items.map((item) => (
        <li
          key={item.id}
          data-slot="wishlist-item"
          data-product-id={item.id}
          className="flex min-w-0 flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <div className="w-20 shrink-0">
              <WishlistMedia item={item} sizes="80px" ratio="square" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {item.availableInMarket ? (
                <NextLink
                  href={item.href as LinkHref}
                  prefetch={prefetch}
                  data-slot="wishlist-item-title"
                  className="relative inline-flex min-h-8 items-center text-sm leading-snug font-medium text-foreground no-underline after:absolute after:inset-x-0 after:-inset-y-[6px] after:content-[''] hover:underline"
                >
                  <span className="wrap-anywhere">{item.title}</span>
                </NextLink>
              ) : (
                <p
                  data-slot="wishlist-item-title"
                  className="text-sm leading-snug font-medium wrap-anywhere"
                >
                  {item.title}
                </p>
              )}
              {item.chosenVariantLabel === undefined ? null : (
                <p
                  data-slot="wishlist-item-variant"
                  className="text-xs text-muted-foreground wrap-anywhere"
                >
                  {item.chosenVariantLabel}
                </p>
              )}
              {item.availableInMarket && item.price !== undefined ? (
                <PriceBlock
                  price={item.price}
                  copy={copy.price}
                  locale={locale}
                  size="sm"
                  className="tabular-nums"
                />
              ) : null}
              {item.availableInMarket ? (
                <WishlistStockBadge inStock={item.inStock} copy={copy.stock} />
              ) : null}
            </div>
          </div>
          <div className="w-full shrink-0 sm:w-auto">
            <WishlistItemActions
              item={item}
              copy={copy}
              addToCartAction={addToCartAction}
              removeAction={removeAction}
              prefetch={prefetch}
              buttonSize="sm"
              layout="row"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function WishlistContent({
  variant,
  items,
  continueHref,
  loginHref,
  noScriptGuest = false,
  errorMessage,
  copy,
  locale,
  addToCartAction,
  removeAction,
  headingLevel = 2,
  prefetch,
}: WishlistContentProps) {
  if (noScriptGuest && loginHref !== undefined) {
    return <WishlistGuestNoScript loginHref={loginHref} copy={copy} prefetch={prefetch} />;
  }
  const alert =
    errorMessage === undefined ? null : <FormAlert slot="wishlist-error">{errorMessage}</FormAlert>;
  const body =
    items.length === 0 ? (
      <WishlistEmptyState
        continueHref={continueHref}
        copy={copy}
        headingLevel={headingLevel}
        prefetch={prefetch}
      />
    ) : variant === "list" ? (
      <WishlistListItems
        items={items}
        copy={copy}
        locale={locale}
        addToCartAction={addToCartAction}
        removeAction={removeAction}
        prefetch={prefetch}
      />
    ) : (
      <WishlistGridItems
        items={items}
        copy={copy}
        locale={locale}
        addToCartAction={addToCartAction}
        removeAction={removeAction}
        prefetch={prefetch}
      />
    );
  if (alert === null) return body;
  return (
    <>
      {alert}
      {body}
    </>
  );
}

function WishlistFrame({
  variant,
  items,
  continueHref,
  loginHref,
  copy,
  locale,
  addToCartAction,
  removeAction,
  errors,
  noScriptGuest = false,
  slots,
  prefetch,
  mainId = "main",
  as: Root = "main",
  className,
}: WishlistTemplateProps) {
  const showCount = !noScriptGuest && slots?.body === undefined && items.length > 0;
  const errorMessage = formatWishlistError(errors, copy, locale);
  return (
    <Root
      id={mainId}
      data-slot="wishlist-template"
      data-variant={variant}
      className={cn(
        "mx-auto flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6 md:gap-8 md:py-8 lg:px-8",
        variant === "list" ? "max-w-5xl" : "max-w-6xl",
        className,
      )}
    >
      <header className="flex flex-wrap items-center gap-2.5">
        <h1
          data-slot="wishlist-title"
          className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere"
        >
          {copy.wishlist.title}
        </h1>
        {showCount ? (
          <Badge
            data-slot="wishlist-count"
            variant="default"
            size="sm"
            radius="full"
            className="tabular-nums"
          >
            {formatMessage(copy.wishlist.count, { count: items.length }, locale)}
          </Badge>
        ) : null}
      </header>
      {slots?.body !== undefined && errorMessage !== undefined ? (
        <FormAlert slot="wishlist-error">{errorMessage}</FormAlert>
      ) : null}
      {slots?.body ?? (
        <WishlistContent
          variant={variant}
          items={items}
          continueHref={continueHref}
          loginHref={loginHref}
          noScriptGuest={noScriptGuest}
          errorMessage={errorMessage}
          copy={copy}
          locale={locale}
          addToCartAction={addToCartAction}
          removeAction={removeAction}
          prefetch={prefetch}
        />
      )}
    </Root>
  );
}

export { WishlistContent, WishlistFrame, wishlistCopy };
export type { WishlistContentProps, WishlistCopy, WishlistErrors, WishlistTemplateProps };
