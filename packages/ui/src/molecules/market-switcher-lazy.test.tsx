import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.unmock("@shopblok/ui/molecules/market-switcher-overlay-loader");

import { MarketSwitcherOverlay, type MarketSwitcherClientProps } from "./market-switcher-client";
import { MarketSwitcherPopup, type MarketSwitcherPopupProps } from "./market-switcher-overlay";
import {
  MarketSwitcherPopupProvider,
  resetMarketSwitcherPopupForTest,
} from "./market-switcher-overlay-loader";

const flag = (code: string) => <svg data-testid={`flag-${code}`} role="img" aria-label={code} />;

const baseProps: MarketSwitcherClientProps = {
  current: {
    flag: flag("CY"),
    country: "Cyprus",
    language: "Ελληνικά",
    htmlLang: "el-CY",
    currency: "EUR",
  },
  triggerLabel: "Country and language: Cyprus, Ελληνικά, EUR",
  title: "Country and language",
  description: "Your country sets the currency.",
  closeLabel: "Close",
  listLabel: "Countries and languages",
  countries: [
    {
      country: "CY",
      name: "Cyprus",
      currency: "EUR",
      flag: flag("CY"),
      languages: [
        {
          language: "el",
          htmlLang: "el-CY",
          name: "Ελληνικά",
          label: "Ελληνικά, Cyprus",
          href: "/",
          current: true,
        },
      ],
    },
    {
      country: "US",
      name: "United States",
      currency: "USD",
      flag: flag("US"),
      languages: [
        {
          language: "en",
          htmlLang: "en-US",
          name: "English",
          label: "English, United States",
          href: "/us",
          current: false,
        },
      ],
    },
  ],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  resetMarketSwitcherPopupForTest();
});

describe("MarketSwitcher lazy overlay loading (M9 T136)", () => {
  it("does not fetch the overlay chunk on initial closed render, and prefetches on pointerEnter/focus", async () => {
    const gate = deferred<React.ComponentType<MarketSwitcherPopupProps>>();
    const loader = vi.fn(() => gate.promise);
    resetMarketSwitcherPopupForTest(loader);

    render(<MarketSwitcherOverlay {...baseProps} form="popover" />);
    const trigger = screen.getByRole("button", { name: baseProps.triggerLabel });
    expect(loader).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-controls")).toBeNull();

    fireEvent.pointerEnter(trigger);
    expect(loader).toHaveBeenCalledTimes(1);
    fireEvent.focus(trigger);
    // Shares the same in-flight promise.
    expect(loader).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve(MarketSwitcherPopup);
      await gate.promise;
    });
    // Prefetching alone never opens the popup.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("never drops a click before the overlay chunk resolves, wires aria-controls, preserves the trigger DOM node, and returns focus on Escape (popover)", async () => {
    const gate = deferred<React.ComponentType<MarketSwitcherPopupProps>>();
    const loader = vi.fn(() => gate.promise);
    resetMarketSwitcherPopupForTest(loader);
    const user = userEvent.setup();

    render(<MarketSwitcherOverlay {...baseProps} form="popover" />);
    const opener = screen.getByRole("button", { name: baseProps.triggerLabel });
    expect(opener.getAttribute("aria-controls")).toBeNull();
    opener.focus();
    await user.keyboard("{Enter}");
    expect(loader).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      gate.resolve(MarketSwitcherPopup);
      await gate.promise;
    });

    const dialog = await screen.findByRole("dialog", { name: "Country and language" });
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    expect(opener.getAttribute("aria-controls")).toBe(dialog.id);
    // The exact same trigger DOM node remains mounted across lazy load.
    expect(document.querySelector("[data-slot=market-switcher-trigger]")).toBe(opener);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    expect(opener.getAttribute("aria-controls")).toBeNull();
  });

  it("never drops a click before the overlay chunk resolves, wires aria-controls, and returns focus on Escape (drawer)", async () => {
    const gate = deferred<React.ComponentType<MarketSwitcherPopupProps>>();
    const loader = vi.fn(() => gate.promise);
    resetMarketSwitcherPopupForTest(loader);
    const user = userEvent.setup();

    render(<MarketSwitcherOverlay {...baseProps} form="drawer" />);
    const opener = screen.getByRole("button", { name: baseProps.triggerLabel });
    expect(opener.getAttribute("aria-controls")).toBeNull();
    await user.click(opener);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      gate.resolve(MarketSwitcherPopup);
      await gate.promise;
    });

    const dialog = await screen.findByRole("dialog", { name: "Country and language" });
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    expect(opener.getAttribute("aria-controls")).toBe(dialog.id);
    expect(document.querySelector("[data-slot=market-switcher-trigger]")).toBe(opener);
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    expect(opener.getAttribute("aria-controls")).toBeNull();
  });

  it("closes without reopening when clicking the trigger while the popover is open", async () => {
    const user = userEvent.setup();
    render(
      <MarketSwitcherPopupProvider popup={MarketSwitcherPopup}>
        <MarketSwitcherOverlay {...baseProps} form="popover" />
      </MarketSwitcherPopupProvider>,
    );
    const trigger = screen.getByRole("button", { name: baseProps.triggerLabel });

    await user.click(trigger);
    await screen.findByRole("dialog", { name: "Country and language" });

    await user.click(trigger);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("does not swallow keyboard Enter after pointerDown without click or right-click while open (MF-2)", async () => {
    const user = userEvent.setup();
    render(
      <MarketSwitcherPopupProvider popup={MarketSwitcherPopup}>
        <MarketSwitcherOverlay {...baseProps} form="popover" />
      </MarketSwitcherPopupProvider>,
    );
    const trigger = screen.getByRole("button", { name: baseProps.triggerLabel });

    await user.click(trigger);
    await screen.findByRole("dialog", { name: "Country and language" });

    // Right-click while open never primes dismissedOnPointerDown.
    fireEvent.pointerDown(trigger, { button: 2 });
    // Left pointerDown without a following click (e.g. drag-off) closes via outside press.
    fireEvent.pointerDown(trigger, { button: 0 });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Keyboard activation (detail === 0) must still open on the very next press.
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Country and language" })).toBeTruthy();

    // Drag-off pointerup also resets pointer state cleanly for the next click.
    fireEvent.pointerDown(trigger, { button: 0 });
    fireEvent.pointerUp(window);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(trigger);
    expect(await screen.findByRole("dialog", { name: "Country and language" })).toBeTruthy();
  });

  it("scopes synchronous popup rendering to MarketSwitcherPopupProvider without mutating module state (MF-3)", async () => {
    const gate = deferred<React.ComponentType<MarketSwitcherPopupProps>>();
    const loader = vi.fn(() => gate.promise);
    resetMarketSwitcherPopupForTest(loader);

    render(
      <>
        <MarketSwitcherPopupProvider popup={MarketSwitcherPopup}>
          <MarketSwitcherOverlay {...baseProps} form="popover" defaultOpen modal={false} />
        </MarketSwitcherPopupProvider>
        <MarketSwitcherOverlay
          {...baseProps}
          triggerLabel="Outside provider trigger"
          form="popover"
        />
      </>,
    );

    // Inside provider: defaultOpen renders synchronously without calling the lazy loader.
    expect(await screen.findByRole("dialog", { name: "Country and language" })).toBeTruthy();
    expect(loader).not.toHaveBeenCalled();

    // Outside provider: module state was never mutated, so clicking still uses the lazy loader.
    const outsideTrigger = screen.getByRole("button", { name: "Outside provider trigger" });
    fireEvent.click(outsideTrigger);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("resets open state on fetch failure and retries cleanly on the next click", async () => {
    const first = deferred<React.ComponentType<MarketSwitcherPopupProps>>();
    const second = deferred<React.ComponentType<MarketSwitcherPopupProps>>();
    const loader = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    resetMarketSwitcherPopupForTest(loader);
    const user = userEvent.setup();

    render(<MarketSwitcherOverlay {...baseProps} form="drawer" />);
    const trigger = screen.getByRole("button", { name: baseProps.triggerLabel });
    await user.click(trigger);
    expect(loader).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.reject(new Error("chunk network error"));
      await first.promise.catch(() => undefined);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    // A later hover prefetches without auto-opening because the failed click was cleared.
    fireEvent.pointerEnter(trigger);
    expect(loader).toHaveBeenCalledTimes(2);
    await act(async () => {
      second.resolve(MarketSwitcherPopup);
      await second.promise;
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    // Clicking now opens immediately from the cached module.
    await user.click(trigger);
    expect(await screen.findByRole("dialog", { name: "Country and language" })).toBeTruthy();
  });

  it("keeps Drawer and Popover imports out of market-switcher-client.tsx and keeps flag/i18n out of market-switcher-overlay.tsx", () => {
    const clientSource = readFileSync(
      path.join(import.meta.dirname, "market-switcher-client.tsx"),
      "utf8",
    );
    const overlaySource = readFileSync(
      path.join(import.meta.dirname, "market-switcher-overlay.tsx"),
      "utf8",
    );
    expect(clientSource).not.toMatch(
      /primitives\/(?:drawer|popover)|@base-ui\/react\/(?:drawer|popover)/,
    );
    expect(overlaySource).toContain('displayName = "shopblok:market-switcher-overlay"');
    expect(overlaySource).not.toMatch(
      /atoms\/flag|country-flag-icons|@shopblok\/(?:i18n|registry|fixtures)/,
    );
  });
});
