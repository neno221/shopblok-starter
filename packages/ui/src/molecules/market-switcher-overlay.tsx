// Ours (M9 T136; split out of market-switcher-client.tsx, T33). The Popover and Drawer overlays
// for MarketSwitcher, loaded lazily on pointer/focus/click so Base UI's Drawer and Popover stay
// out of storefront first-load JS bundles (`first-load.ts` `keptOut`). Takes pre-rendered flags
// and formatted strings from the server component; imports no i18n or flag modules (D49).
"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Button, buttonVariants } from "@shopblok/ui/atoms/button";
import { Icon } from "@shopblok/ui/atoms/icon";
import { takesFocusWhenOpenedByAReader } from "@shopblok/ui/lib/reader-focus";
import { cn } from "@shopblok/ui/lib/utils";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@shopblok/ui/primitives/drawer";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
} from "@shopblok/ui/primitives/popover";
import { CheckIcon, XIcon } from "lucide-react";
import { useId, type ReactNode, type RefObject } from "react";

type MarketSwitcherLanguage = {
  /** ISO 639-1, as the contract has it. */
  language: string;
  /** The market's `<html lang>`: the language of `name`, and the link's `hreflang`. */
  htmlLang: string;
  /** The language in its own words ("Ελληνικά"). */
  name: string;
  /** The link's accessible name: the language, then its country. */
  label: string;
  href: string;
  current: boolean;
};

type MarketSwitcherCountry = {
  /** ISO 3166-1 alpha-2: the key. */
  country: string;
  /** In the page's language. */
  name: string;
  currency: string;
  /** The server-rendered flag, named by `name`. */
  flag: ReactNode;
  languages: MarketSwitcherLanguage[];
};

type MarketSwitcherPopupProps = {
  form: "popover" | "drawer";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Stable id matching the trigger's `aria-controls` while open. */
  popupId?: string;
  /** The trigger button element for anchoring the popover. */
  anchor: HTMLElement | null;
  /** Ref to the trigger button so focus returns to the exact same DOM node on close. */
  finalFocus: RefObject<HTMLElement | null>;
  /** True only while open from `defaultOpen` (DS open states suppress stealing focus on mount). */
  openedByDefault: boolean;
  title: string;
  description: string;
  closeLabel: string;
  listLabel: string;
  countries: MarketSwitcherCountry[];
  modal?: boolean;
  popupClassName?: string;
};

const listMaxHeight = "max-h-[min(26rem,calc(100dvh-16rem))]";

/** Every country with its flag and its languages, each language a link; the current one is marked. */
function Countries({
  countries,
  listLabel,
}: Pick<MarketSwitcherPopupProps, "countries" | "listLabel">) {
  const id = useId();
  return (
    <ul
      aria-label={listLabel}
      data-slot="market-switcher-list"
      className={cn(
        "m-0 flex min-h-0 list-none flex-col gap-4 overflow-y-auto overscroll-contain p-1",
        listMaxHeight,
      )}
    >
      {countries.map((country) => {
        const nameId = `${id}-${country.country}`;
        return (
          <li key={country.country} data-country={country.country} className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="shrink-0">
                {country.flag}
              </span>
              <span id={nameId} className="min-w-0 flex-1 font-medium wrap-anywhere">
                {country.name}
              </span>
              <span className="shrink-0 text-muted-foreground">{country.currency}</span>
            </div>
            <ul aria-labelledby={nameId} className="m-0 flex list-none flex-wrap gap-2 p-0">
              {country.languages.map((language) => (
                <li key={language.language} className="max-w-full">
                  <a
                    href={language.href}
                    hrefLang={language.htmlLang}
                    aria-label={language.label}
                    aria-current={language.current ? "true" : undefined}
                    data-slot="market-switcher-link"
                    className={cn(
                      buttonVariants({ variant: language.current ? "default" : "outline" }),
                      "max-w-full wrap-anywhere",
                    )}
                  >
                    {language.current ? <Icon icon={CheckIcon} data-icon="inline-start" /> : null}
                    <span lang={language.htmlLang}>{language.name}</span>
                  </a>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

function MarketSwitcherPopup({
  form,
  open,
  onOpenChange,
  popupId,
  anchor,
  finalFocus,
  openedByDefault,
  title,
  description,
  closeLabel,
  listLabel,
  countries,
  modal,
  popupClassName,
}: MarketSwitcherPopupProps) {
  if (form === "drawer") {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} modal={modal ?? true} showSwipeHandle>
        <DrawerContent
          id={popupId}
          data-slot="market-switcher-popup"
          initialFocus={openedByDefault ? takesFocusWhenOpenedByAReader : undefined}
          finalFocus={finalFocus}
          className={popupClassName}
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <DrawerTitle>{title}</DrawerTitle>
                <DrawerDescription className="text-start">{description}</DrawerDescription>
              </div>
              <DrawerClose
                aria-label={closeLabel}
                render={<Button variant="ghost" size="icon" className="shrink-0" />}
              >
                <XIcon aria-hidden="true" />
              </DrawerClose>
            </div>
            <Countries countries={countries} listLabel={listLabel} />
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange} modal={modal === false ? false : "trap-focus"}>
      <PopoverContent
        id={popupId}
        data-slot="market-switcher-popup"
        anchor={anchor}
        initialFocus={openedByDefault ? takesFocusWhenOpenedByAReader : undefined}
        finalFocus={finalFocus}
        align="start"
        className={cn("w-[min(26rem,calc(100vw-2rem))] max-w-(--available-width)", popupClassName)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <PopoverTitle>{title}</PopoverTitle>
            <PopoverDescription>{description}</PopoverDescription>
          </div>
          <PopoverPrimitive.Close
            aria-label={closeLabel}
            render={<Button variant="ghost" size="icon" className="shrink-0" />}
          >
            <XIcon aria-hidden="true" />
          </PopoverPrimitive.Close>
        </div>
        <Countries countries={countries} listLabel={listLabel} />
      </PopoverContent>
    </Popover>
  );
}

// Marker read by `apps/storefront/scripts/first-load.ts` (`keptOut`) to keep Drawer/Popover out of first-load JS.
MarketSwitcherPopup.displayName = "shopblok:market-switcher-overlay";

export { MarketSwitcherPopup };
export type { MarketSwitcherCountry, MarketSwitcherLanguage, MarketSwitcherPopupProps };
