// Ours (M8 T126, D164): Shared parts for the wishlist template's two layouts (`grid` and `list`)
// and the account's wishlist tab. Plain `<form>` actions work without JavaScript for signed-in
// shoppers; guests receive a browser-storage notice without scripts and live items via the island.
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import type { WishlistEntry, WishlistPage } from "@shopblok/registry/contracts";
import { Button, buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { StockIndicator } from "@shopblok/ui/atoms/stock-indicator";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { minutesToWait } from "@shopblok/ui/lib/refusal";
import { cn } from "@shopblok/ui/lib/utils";
import { EmptyState } from "@shopblok/ui/molecules/empty-state";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { HeartIcon, ImageOffIcon } from "lucide-react";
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

function WishlistMedia({
  item,
  sizes,
  className,
}: {
  item: WishlistEntry;
  sizes: string;
  className?: string;
}) {
  if (item.image === undefined) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "flex aspect-[4/5] w-full items-center justify-center rounded-lg bg-muted text-muted-foreground",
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
      ratio="portrait"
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
}: {
  item: WishlistEntry;
  copy: WishlistCopy;
  addToCartAction?: FormAction;
  removeAction?: FormAction;
  prefetch?: boolean | null;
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

  return (
    <div data-slot="wishlist-item-actions" className="flex min-w-0 flex-col gap-2">
      {!item.availableInMarket ? (
        <p data-slot="wishlist-unavailable" className="text-sm font-medium text-muted-foreground">
          {words.unavailable}
        </p>
      ) : canAdd ? (
        <form
          action={addToCartAction}
          method={method(addToCartAction)}
          data-slot="wishlist-add-form"
        >
          <input type="hidden" name="variantId" value={directVariantId} />
          <input type="hidden" name="quantity" value="1" />
          <Button type="submit" data-slot="wishlist-add-to-cart" className="w-full">
            {words.addToCart}
            <VisuallyHidden>: {item.title}</VisuallyHidden>
          </Button>
        </form>
      ) : canChoose ? (
        <NextLink
          href={item.href as LinkHref}
          prefetch={prefetch}
          data-slot="wishlist-choose-options"
          className={cn(buttonVariants({ variant: "outline" }), "w-full wrap-anywhere")}
        >
          {words.chooseOptions}
          <VisuallyHidden>: {item.title}</VisuallyHidden>
        </NextLink>
      ) : null}
      <form action={removeAction} method={method(removeAction)} data-slot="wishlist-remove-form">
        <input type="hidden" name="productId" value={item.id} />
        <Button
          type="submit"
          variant={item.availableInMarket ? "ghost" : "outline"}
          data-slot="wishlist-remove"
          className={cn("w-full", item.availableInMarket ? "text-muted-foreground" : undefined)}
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
    <section
      data-slot="wishlist-guest-noscript"
      className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-6 text-card-foreground"
    >
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground wrap-anywhere">
        {copy.wishlist.guestNoScript}
      </p>
      <NextLink
        href={loginHref as LinkHref}
        prefetch={prefetch}
        data-slot="wishlist-guest-signin"
        className={cn(buttonVariants({ variant: "default", size: "lg" }), "self-start")}
      >
        {copy.wishlist.guestSignIn}
      </NextLink>
    </section>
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
      className="grid min-w-0 grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {items.map((item) => (
        <li
          key={item.id}
          data-slot="wishlist-item"
          data-product-id={item.id}
          className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground"
        >
          <WishlistMedia
            item={item}
            sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {item.availableInMarket ? (
              <NextLink
                href={item.href as LinkHref}
                prefetch={prefetch}
                data-slot="wishlist-item-title"
                className="flex min-h-11 items-center text-base leading-snug font-medium text-foreground no-underline hover:underline"
              >
                <span className="wrap-anywhere">{item.title}</span>
              </NextLink>
            ) : (
              <p
                data-slot="wishlist-item-title"
                className="text-base leading-snug font-medium wrap-anywhere"
              >
                {item.title}
              </p>
            )}
            {item.chosenVariantLabel === undefined ? null : (
              <p
                data-slot="wishlist-item-variant"
                className="text-sm text-muted-foreground wrap-anywhere"
              >
                {item.chosenVariantLabel}
              </p>
            )}
            {item.availableInMarket && item.price !== undefined ? (
              <PriceBlock price={item.price} copy={copy.price} locale={locale} size="sm" />
            ) : null}
            {item.availableInMarket ? (
              <StockIndicator
                status={item.inStock ? "in-stock" : "out"}
                text={item.inStock ? copy.stock.inStock : copy.stock.outOfStock}
              />
            ) : null}
            <div className="mt-auto pt-2">
              <WishlistItemActions
                item={item}
                copy={copy}
                addToCartAction={addToCartAction}
                removeAction={removeAction}
                prefetch={prefetch}
              />
            </div>
          </div>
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
      className="flex min-w-0 flex-col divide-y rounded-xl border bg-card text-card-foreground"
    >
      {items.map((item) => (
        <li
          key={item.id}
          data-slot="wishlist-item"
          data-product-id={item.id}
          className="flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <div className="w-20 shrink-0">
              <WishlistMedia item={item} sizes="80px" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {item.availableInMarket ? (
                <NextLink
                  href={item.href as LinkHref}
                  prefetch={prefetch}
                  data-slot="wishlist-item-title"
                  className="inline-flex min-h-11 items-center text-base leading-snug font-medium text-foreground no-underline hover:underline"
                >
                  <span className="wrap-anywhere">{item.title}</span>
                </NextLink>
              ) : (
                <p
                  data-slot="wishlist-item-title"
                  className="text-base leading-snug font-medium wrap-anywhere"
                >
                  {item.title}
                </p>
              )}
              {item.chosenVariantLabel === undefined ? null : (
                <p
                  data-slot="wishlist-item-variant"
                  className="text-sm text-muted-foreground wrap-anywhere"
                >
                  {item.chosenVariantLabel}
                </p>
              )}
              {item.availableInMarket && item.price !== undefined ? (
                <PriceBlock price={item.price} copy={copy.price} locale={locale} size="sm" />
              ) : null}
              {item.availableInMarket ? (
                <StockIndicator
                  status={item.inStock ? "in-stock" : "out"}
                  text={item.inStock ? copy.stock.inStock : copy.stock.outOfStock}
                />
              ) : null}
            </div>
          </div>
          <div className="w-full shrink-0 sm:w-48">
            <WishlistItemActions
              item={item}
              copy={copy}
              addToCartAction={addToCartAction}
              removeAction={removeAction}
              prefetch={prefetch}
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
      tabIndex={Root === "main" ? -1 : undefined}
      data-slot="wishlist-template"
      data-variant={variant}
      className={cn(
        "mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-4 py-6 sm:px-6 md:gap-8 md:py-8 lg:px-8",
        Root === "main" && "focus:outline-none",
        className,
      )}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1
          data-slot="wishlist-title"
          className="text-2xl leading-tight font-semibold wrap-anywhere md:text-3xl"
        >
          {copy.wishlist.title}
        </h1>
        {showCount ? (
          <p data-slot="wishlist-count" className="text-sm text-muted-foreground tabular-nums">
            {formatMessage(copy.wishlist.count, { count: items.length }, locale)}
          </p>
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
