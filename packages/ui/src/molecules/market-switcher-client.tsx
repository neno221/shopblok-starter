// Ours (T33, SETUP.md "Discovery and site-wide molecules (T33)"; split in M9 T136). MarketSwitcher's
// trigger shell: renders the button(s) on the server and browser with zero Popover/Drawer code in
// the first-load bundle, then lazily fetches `market-switcher-overlay.tsx` on pointer-enter,
// pointer-down, focus, or click (`first-load.ts` `keptOut`). Takes everything formatted and each
// flag pre-rendered from the server component, so no i18n or flag modules reach a client chunk
// (D49). From `md` up the overlay is a popover, below it a bottom sheet (SPEC §9.4): both triggers
// sit in the markup and CSS hides one per breakpoint (`max-md:hidden`, `md:hidden`), so the server
// and browser agree on first render with no `matchMedia`.
"use client";

import { Button } from "@shopblok/ui/atoms/button";
import { Icon } from "@shopblok/ui/atoms/icon";
import { cn } from "@shopblok/ui/lib/utils";
import {
  getLoadedMarketSwitcherPopup,
  loadMarketSwitcherPopup,
  MarketSwitcherPopupContext,
  type MarketSwitcherPopupComponent,
} from "@shopblok/ui/molecules/market-switcher-overlay-loader";
import { ChevronDownIcon } from "lucide-react";
import {
  createElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { MarketSwitcherCountry, MarketSwitcherLanguage } from "./market-switcher-overlay";

type MarketSwitcherClientProps = {
  /** What the trigger shows: the market the page is in. */
  current: {
    flag: ReactNode;
    country: string;
    language: string;
    htmlLang: string;
    currency: string;
  };
  /** The trigger's accessible name ("Country and language: Cyprus, Ελληνικά, EUR"). */
  triggerLabel: string;
  title: string;
  description: string;
  closeLabel: string;
  /** The list of countries' name. */
  listLabel: string;
  countries: MarketSwitcherCountry[];
  /** `auto`: both triggers, one shown per breakpoint. `popover` or `drawer`: that form alone. */
  form?: "auto" | "popover" | "drawer";
  /** Opens at first render; only with a `form`, because `auto` would open two popups. */
  defaultOpen?: boolean;
  /** `false` leaves the page behind reachable (the design system's open states). */
  modal?: boolean;
  /** Classes for the popup (the popover's content, the sheet). */
  popupClassName?: string;
  /**
   * Below `lg` the trigger shows the flag alone, in a 32 px square (`size-8`) with a 44 px `::after`
   * hit area (`after:-inset-[7px]`) and no frame, the size of the header's other icons (W5: a
   * header's narrow row has no room for the words). Its name is the same.
   */
  compact?: boolean;
};

const triggerClass = "h-auto min-w-0 max-w-full justify-between gap-2 py-2 text-start";
const compactTriggerClass =
  "max-lg:size-8 max-lg:after:-inset-[7px] max-lg:justify-center max-lg:border-transparent max-lg:bg-transparent max-lg:p-0 max-lg:shadow-none";

function TriggerFace({ current, compact }: Pick<MarketSwitcherClientProps, "current" | "compact">) {
  return (
    <>
      <span aria-hidden="true" className="shrink-0">
        {current.flag}
      </span>
      <span className={cn("min-w-0 flex-1 text-start wrap-anywhere", compact && "max-lg:hidden")}>
        <span className="font-medium">{current.country}</span>
        <span aria-hidden="true"> · </span>
        <span lang={current.htmlLang}>{current.language}</span>
        <span aria-hidden="true"> · </span>
        <span>{current.currency}</span>
      </span>
      <Icon icon={ChevronDownIcon} className={cn("shrink-0", compact && "max-lg:hidden")} />
    </>
  );
}

function MarketSwitcherTrigger({
  form,
  triggerClassName,
  current,
  triggerLabel,
  title,
  description,
  closeLabel,
  listLabel,
  countries,
  defaultOpen,
  modal,
  popupClassName,
  compact,
}: Omit<MarketSwitcherClientProps, "form"> & {
  form: "popover" | "drawer";
  triggerClassName?: string;
}) {
  const popupId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [triggerEl, setTriggerEl] = useState<HTMLButtonElement | null>(null);
  const bindTrigger = useCallback((node: HTMLButtonElement | null) => {
    triggerRef.current = node;
    setTriggerEl(node);
  }, []);
  const mountedRef = useRef(true);
  const dismissedOnPointerDown = useRef(false);
  const dismissCleanupRef = useRef<(() => void) | undefined>(undefined);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const providedPopup = useContext(MarketSwitcherPopupContext);
  const [loadedPopup, setLoadedPopup] = useState<MarketSwitcherPopupComponent | undefined>(() =>
    getLoadedMarketSwitcherPopup(),
  );
  const Popup = providedPopup ?? loadedPopup;
  const [open, setOpen] = useState(defaultOpen === true);
  const [openedByDefault, setOpenedByDefault] = useState(defaultOpen === true);

  const clearDismissTracking = useCallback(() => {
    dismissCleanupRef.current?.();
    dismissCleanupRef.current = undefined;
    if (dismissTimerRef.current !== undefined) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = undefined;
    }
    dismissedOnPointerDown.current = false;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearDismissTracking();
    };
  }, [clearDismissTracking]);

  useEffect(() => {
    if (!open || Popup !== undefined) return;
    let cancelled = false;
    loadMarketSwitcherPopup().then(
      (Component) => {
        if (!cancelled) setLoadedPopup(() => Component);
      },
      () => {
        if (!cancelled) setOpen(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, Popup]);

  function prefetch() {
    if (Popup !== undefined) return;
    void loadMarketSwitcherPopup().then(
      (Component) => {
        if (mountedRef.current) setLoadedPopup(() => Component);
      },
      () => undefined,
    );
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    clearDismissTracking();
    if (open && Popup !== undefined) {
      dismissedOnPointerDown.current = true;
      const onPointerUp = () => {
        dismissCleanupRef.current?.();
        dismissCleanupRef.current = undefined;
        dismissTimerRef.current = setTimeout(() => {
          dismissedOnPointerDown.current = false;
          dismissTimerRef.current = undefined;
        }, 0);
      };
      const onPointerCancel = () => {
        clearDismissTracking();
      };
      window.addEventListener("pointerup", onPointerUp, { once: true });
      window.addEventListener("pointercancel", onPointerCancel, { once: true });
      dismissCleanupRef.current = () => {
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerCancel);
      };
      return;
    }
    prefetch();
  }

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    const wasDismissed = dismissedOnPointerDown.current;
    clearDismissTracking();
    if (wasDismissed && event.detail !== 0) {
      setOpen(false);
      setOpenedByDefault(false);
      return;
    }
    if (open) {
      setOpen(false);
      setOpenedByDefault(false);
      return;
    }
    setOpenedByDefault(false);
    setOpen(true);
    if (Popup === undefined) {
      void loadMarketSwitcherPopup().then(
        (Component) => {
          if (mountedRef.current) setLoadedPopup(() => Component);
        },
        () => {
          if (mountedRef.current) setOpen(false);
        },
      );
    }
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setOpenedByDefault(false);
  }

  const isExpanded = open && Popup !== undefined;

  return (
    <>
      <Button
        ref={bindTrigger}
        type="button"
        variant="outline"
        data-slot="market-switcher-trigger"
        aria-label={triggerLabel}
        aria-haspopup="dialog"
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? popupId : undefined}
        onPointerEnter={prefetch}
        onPointerDown={handlePointerDown}
        onPointerCancel={clearDismissTracking}
        onBlur={clearDismissTracking}
        onFocus={prefetch}
        onClick={handleClick}
        className={cn(triggerClass, compact && compactTriggerClass, triggerClassName)}
      >
        <TriggerFace current={current} compact={compact} />
      </Button>
      {Popup === undefined ? null : (
        <LoadedMarketSwitcherPopup
          component={Popup}
          form={form}
          open={open}
          onOpenChange={handleOpenChange}
          popupId={popupId}
          anchor={triggerEl}
          finalFocus={triggerRef}
          openedByDefault={openedByDefault}
          title={title}
          description={description}
          closeLabel={closeLabel}
          listLabel={listLabel}
          countries={countries}
          modal={modal}
          popupClassName={popupClassName}
        />
      )}
    </>
  );
}

function LoadedMarketSwitcherPopup({
  component,
  ...props
}: { component: MarketSwitcherPopupComponent } & ComponentProps<MarketSwitcherPopupComponent>) {
  return createElement(component, props);
}

function MarketSwitcherOverlay({ form = "auto", ...props }: MarketSwitcherClientProps) {
  // `auto` draws both, so it never opens either at first render: two popups would open at once.
  const shared = { ...props, defaultOpen: form === "auto" ? undefined : props.defaultOpen };
  return (
    <>
      {form === "drawer" ? null : (
        <MarketSwitcherTrigger
          {...shared}
          form="popover"
          triggerClassName={form === "auto" ? "max-md:hidden" : undefined}
        />
      )}
      {form === "popover" ? null : (
        <MarketSwitcherTrigger
          {...shared}
          form="drawer"
          triggerClassName={form === "auto" ? "md:hidden" : undefined}
        />
      )}
    </>
  );
}

export { MarketSwitcherOverlay };
export type { MarketSwitcherClientProps, MarketSwitcherCountry, MarketSwitcherLanguage };
