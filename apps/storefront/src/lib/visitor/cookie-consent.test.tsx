// @vitest-environment happy-dom
// Ours (T36, SETUP.md "Footers and site organisms (T36)"). The storefront's tests have no DOM and no
// Testing Library, so the pragma above runs this file in happy-dom (a dev dependency of the app since
// SETUP.md "Audit after M4") and the island is driven with react-dom and `act`.
import { readFileSync } from "node:fs";
import path from "node:path";
import { commerceFixtures } from "@shopblok/fixtures";
import { catalogs } from "@shopblok/i18n";
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadCookieConsent,
  resetCookieConsentForTest,
  VisitorCookieConsent,
  type VisitorCookieConsentProps,
} from "./cookie-consent";
import { consentRecordFromCookieHeader, readConsentCookie } from "./consent-cookie";
import { getSnapshot, resetVisitor, setVisitor } from "./store";

// D44 (T36): the cookie banner as an island. The storefront's tests have no Testing Library, so this
// file runs in happy-dom (the comment above) and drives React with `act` and the DOM by hand. What the
// organism does with the choice it is given (the buttons, the dialog, the focus, the reserved
// space) is the ui package's test; this one is about the store: nothing on the server, the banner
// after hydration when the visitor has not chosen, and each answer recorded and the banner gone.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The cart's server action (D124): each choice is sent to it.
const syncCartConsent = vi.hoisted(() =>
  vi.fn(
    async (_market?: unknown, _choice?: unknown, _cart?: unknown): Promise<string | null> => null,
  ),
);
vi.mock("../actions/consent", () => ({ syncCartConsent }));

const { site } = commerceFixtures.en;
const props: VisitorCookieConsentProps = {
  ...site.cookieConsent.copy,
  copy: catalogs.en.organisms.cookieConsent,
  locale: "en-US",
  prefetch: false,
};
const island = (more: Partial<VisitorCookieConsentProps> = {}) => (
  <VisitorCookieConsent {...props} {...more} />
);

const roots: { root: Root; container: HTMLElement }[] = [];

/** Mounts the island in the page the way a client render does. */
async function mount(more?: Partial<VisitorCookieConsentProps>) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push({ root, container });
  await act(async () => root.render(island(more)));
  return container;
}

beforeEach(() => {
  resetVisitor();
});

afterEach(async () => {
  for (const { root, container } of roots.splice(0)) {
    await act(async () => root.unmount());
    container.remove();
  }
  resetVisitor();
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  vi.restoreAllMocks();
});

const slot = (name: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-slot="${name}"]`);
const banner = () => slot("cookie-consent");
const click = async (element: HTMLElement | null) => {
  if (element === null) throw new Error("nothing to click");
  await act(async () => element.click());
};

/** Lets the dialog finish opening or closing: Base UI waits for the popup's animations. */
async function settle(until: () => boolean) {
  for (let attempt = 0; attempt < 50 && !until(); attempt++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
  expect(until()).toBe(true);
}

/** Opens the dialog from the banner's "choose" button. */
async function openDialog() {
  await click(slot("cookie-consent-choose"));
  await settle(() => slot("cookie-consent-dialog") !== null);
}

const switchOf = (category: "analytics" | "marketing") =>
  document.querySelector<HTMLElement>(
    `[data-slot="cookie-consent-category"][data-category="${category}"] [data-slot="cookie-consent-switch"]`,
  );
/**
 * A press on a category's label, which is around its switch and toggles it. The switch itself is
 * not clicked with `element.click()`: happy-dom answers a click that reaches a label from inside it
 * with a second click on the control, so the switch toggles twice, which a browser does not do
 * (checked in Chromium). The ui package's tests press the switch with user-event.
 */
const toggle = (category: "analytics" | "marketing") =>
  switchOf(category)?.closest<HTMLElement>("label") ?? null;

describe("VisitorCookieConsent", () => {
  beforeAll(async () => {
    await loadCookieConsent();
  });

  describe("before the browser knows the visitor", () => {
    it("draws nothing on the server, even when the store holds a visitor who has not chosen", () => {
      setVisitor({ cartCount: 0, consent: null });
      expect(getSnapshot()).toMatchObject({ cartCount: 0, consent: null });
      expect(renderToString(island())).toBe("");
    });

    it("draws nothing in the browser while the store does not know the visitor", async () => {
      expect(getSnapshot()).toBe("unknown");
      const container = await mount();
      expect(container.innerHTML).toBe("");
      expect(banner()).toBeNull();
    });

    it("hydrates the server's empty markup with no mismatch, then shows the banner", async () => {
      // The store holds the visitor when the page is hydrated: the first render still draws nothing.
      setVisitor({ cartCount: 0, consent: null });
      const container = document.createElement("div");
      document.body.append(container);
      container.innerHTML = renderToString(island());
      expect(container.innerHTML).toBe("");
      const onRecoverableError = vi.fn();
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      let root!: Root;
      await act(async () => {
        root = hydrateRoot(container, island(), { onRecoverableError });
      });
      roots.push({ root, container });
      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      // `useSyncExternalStore` renders the client snapshot straight after hydration.
      expect(banner()).not.toBeNull();
      expect(banner()?.getAttribute("aria-label")).toBe(catalogs.en.organisms.cookieConsent.region);
    });
  });

  describe("once the browser knows the visitor", () => {
    it("draws the banner when the visitor has not chosen", async () => {
      await mount();
      expect(banner()).toBeNull();
      await act(async () => setVisitor({ cartCount: 0, consent: null }));
      expect(banner()).not.toBeNull();
      expect(slot("cookie-consent-accept")).not.toBeNull();
      expect(slot("cookie-consent-reject")).not.toBeNull();
      expect(slot("cookie-consent-choose")).not.toBeNull();
    });

    it.each([
      ["accepted", { analytics: true, marketing: true }],
      ["rejected", { analytics: false, marketing: false }],
      ["partly", { analytics: true, marketing: false }],
    ])("draws nothing for a visitor who has chosen (%s)", async (_name, consent) => {
      await mount();
      await act(async () => setVisitor({ cartCount: 2, consent }));
      expect(banner()).toBeNull();
    });

    it("goes when the visitor is forgotten, and comes back with the next one", async () => {
      await mount();
      await act(async () => setVisitor({ cartCount: 0, consent: null }));
      expect(banner()).not.toBeNull();
      await act(async () => resetVisitor());
      expect(banner()).toBeNull();
      await act(async () => setVisitor({ cartCount: 0, consent: null }));
      expect(banner()).not.toBeNull();
    });

    it("hands its props on: the policy link and the shop's own sentence", async () => {
      await mount({ ...site.cookieConsent.message });
      await act(async () => setVisitor({ cartCount: 0, consent: null }));
      const message = slot("cookie-consent-message");
      expect(message?.textContent).toContain(site.cookieConsent.message.message);
      const link = message?.querySelector("a");
      expect(link?.getAttribute("href")).toBe(site.cookieConsent.message.policyHref);
    });
  });

  describe("recording what the visitor chose", () => {
    const visit = async () => {
      await mount();
      await act(async () => setVisitor({ cartCount: 4, consent: null }));
      expect(banner()).not.toBeNull();
    };

    it("accept all records both and the banner goes", async () => {
      await visit();
      await click(slot("cookie-consent-accept"));
      expect(getSnapshot()).toMatchObject({
        cartCount: 4,
        consent: { analytics: true, marketing: true },
      });
      expect(banner()).toBeNull();
    });

    it("reject all records neither and the banner goes", async () => {
      await visit();
      await click(slot("cookie-consent-reject"));
      expect(getSnapshot()).toMatchObject({
        cartCount: 4,
        consent: { analytics: false, marketing: false },
      });
      expect(banner()).toBeNull();
    });

    it("save records the switches as the visitor left them, and the banner goes", async () => {
      await visit();
      await openDialog();
      await click(toggle("analytics"));
      expect(switchOf("analytics")?.getAttribute("aria-checked")).toBe("true");
      expect(switchOf("marketing")?.getAttribute("aria-checked")).toBe("false");
      await click(slot("cookie-consent-dialog-save"));
      await settle(() => banner() === null);
      expect(getSnapshot()).toMatchObject({
        cartCount: 4,
        consent: { analytics: true, marketing: false },
      });
      expect(slot("cookie-consent-dialog")).toBeNull();
    });

    it("save with the switches as they were records a rejection (nothing is on until the visitor says so)", async () => {
      await visit();
      await openDialog();
      expect(switchOf("analytics")?.getAttribute("aria-checked")).toBe("false");
      expect(switchOf("marketing")?.getAttribute("aria-checked")).toBe("false");
      await click(slot("cookie-consent-dialog-save"));
      await settle(() => banner() === null);
      expect(getSnapshot()).toMatchObject({
        cartCount: 4,
        consent: { analytics: false, marketing: false },
      });
    });

    it("saves the marketing switch alone, and both together", async () => {
      await visit();
      await openDialog();
      await click(toggle("marketing"));
      await click(slot("cookie-consent-dialog-save"));
      await settle(() => banner() === null);
      expect(getSnapshot()).toMatchObject({
        cartCount: 4,
        consent: { analytics: false, marketing: true },
      });
    });

    it("the dialog's accept all and reject all record what the banner's do", async () => {
      await visit();
      await openDialog();
      await click(slot("cookie-consent-dialog-accept"));
      await settle(() => banner() === null);
      expect(getSnapshot()).toMatchObject({
        cartCount: 4,
        consent: { analytics: true, marketing: true },
      });
      await act(async () => setVisitor({ cartCount: 4, consent: null }));
      await openDialog();
      await click(slot("cookie-consent-dialog-reject"));
      await settle(() => banner() === null);
      expect(getSnapshot()).toMatchObject({
        cartCount: 4,
        consent: { analytics: false, marketing: false },
      });
    });

    it("closing the dialog without an answer records nothing, and the banner stays", async () => {
      await visit();
      await openDialog();
      await click(toggle("analytics"));
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await settle(() => slot("cookie-consent-dialog") === null);
      expect(getSnapshot()).toMatchObject({ cartCount: 4, consent: null });
      expect(banner()).not.toBeNull();
    });

    it("keeps the cart's count, which is not the banner's to change", async () => {
      await visit();
      await click(slot("cookie-consent-accept"));
      const visitor = getSnapshot();
      expect(visitor === "unknown" ? undefined : visitor.cartCount).toBe(4);
    });

    it("takes the banner away from every island on the page, not only the one that was used", async () => {
      await mount();
      await mount();
      await act(async () => setVisitor({ cartCount: 0, consent: null }));
      expect(document.querySelectorAll('[data-slot="cookie-consent"]')).toHaveLength(2);
      await click(document.querySelector<HTMLElement>('[data-slot="cookie-consent-reject"]'));
      expect(document.querySelectorAll('[data-slot="cookie-consent"]')).toHaveLength(0);
    });
  });
});

describe("Cookie settings and the kept choice (M6 D123, T97)", () => {
  beforeAll(async () => {
    await loadCookieConsent();
  });
  const chosen = { analytics: true, marketing: false };
  afterEach(() => {
    document.cookie = "_shopblok_consent=; Path=/; Max-Age=0";
    syncCartConsent.mockClear();
  });

  /** A footer's "Cookie settings" link on the page. */
  function settingsLink() {
    const link = document.createElement("a");
    link.href = `${window.location.origin}/us/privacy#cookie-settings`;
    link.textContent = "Cookie settings";
    document.body.append(link);
    return link;
  }
  const dialogOpen = () => slot("cookie-consent-dialog") !== null;

  it("keeps a choice in the cookie and sends it to the cart", async () => {
    await mount();
    await act(async () => setVisitor({ cartCount: 0, consent: null }));
    await click(slot("cookie-consent-accept"));
    expect(readConsentCookie()).toEqual({ analytics: true, marketing: true });
    // M7 D145: the same action records the choice, for the page's market (and, keyless, tells
    // the cart).
    expect(syncCartConsent).toHaveBeenCalledTimes(1);
    expect(syncCartConsent).toHaveBeenCalledWith(
      expect.any(String),
      { analytics: true, marketing: true },
      true,
    );
  });

  it("records two quick choices one after the other, and an earlier answer never puts back the earlier choice (D145, PR 156 review)", async () => {
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const answers: ((value: string | null) => void)[] = [];
    const sent: unknown[] = [];
    syncCartConsent.mockImplementation(async (_market, choice) => {
      // The id the request would carry: what the cookie holds when the action is sent.
      sent.push([choice, consentRecordFromCookieHeader(document.cookie)?.id]);
      return new Promise<string | null>((resolve) => answers.push(resolve));
    });
    await mount();
    await act(async () => setVisitor({ cartCount: 0, consent: null }));
    await click(slot("cookie-consent-accept"));
    // A second choice (a withdrawal) before the first record answered.
    const { chooseConsent } = await import("./consent");
    await act(async () => chooseConsent({ analytics: false, marketing: false }));
    expect(sent).toEqual([[{ analytics: true, marketing: true }, undefined]]);
    await act(async () => answers[0]!(id));
    // The id joins the cookie as it is now: the withdrawal stays.
    expect(consentRecordFromCookieHeader(document.cookie)).toMatchObject({
      choice: { analytics: false, marketing: false },
      id,
    });
    // Only then is the second record sent, with the id.
    await settle(() => sent.length === 2);
    expect(sent[1]).toEqual([{ analytics: false, marketing: false }, id]);
    await act(async () => answers[1]!(id));
    expect(readConsentCookie()).toEqual({ analytics: false, marketing: false });
    syncCartConsent.mockReset();
    syncCartConsent.mockImplementation(async () => null);
  });

  it('opens the dialog from a "Cookie settings" link, with the switches as chosen', async () => {
    await mount();
    await act(async () => setVisitor({ cartCount: 0, consent: chosen }));
    expect(banner()).toBeNull();
    const link = settingsLink();
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    await act(async () => link.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    await settle(dialogOpen);
    const switches = [...document.querySelectorAll<HTMLElement>('[role="switch"]')].map((each) =>
      each.getAttribute("aria-checked"),
    );
    // Necessary (always on), analytics as chosen, marketing as chosen.
    expect(switches).toEqual(["true", "true", "false"]);
  });

  it("leaves a click with a modifier to the browser (a new tab opens the policy page)", async () => {
    await mount();
    await act(async () => setVisitor({ cartCount: 0, consent: chosen }));
    const link = settingsLink();
    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
      ctrlKey: true,
    });
    link.addEventListener("click", (each) => each.preventDefault());
    await act(async () => link.dispatchEvent(event));
    expect(dialogOpen()).toBe(false);
  });

  it("withdraws from the dialog: the cookie says no, and the cart is told", async () => {
    await mount();
    await act(async () => setVisitor({ cartCount: 0, consent: chosen }));
    await act(async () =>
      settingsLink().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
    );
    await settle(dialogOpen);
    await click(slot("cookie-consent-dialog-reject") ?? slot("cookie-consent-reject"));
    expect(readConsentCookie()).toEqual({ analytics: false, marketing: false });
    expect(getSnapshot()).toMatchObject({ consent: { analytics: false, marketing: false } });
    expect(syncCartConsent).toHaveBeenCalled();
  });
});

describe("lazy loading (M9 T136)", () => {
  afterEach(() => {
    resetCookieConsentForTest();
    document.cookie = "_shopblok_consent=; Path=/; Max-Age=0";
  });

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it("does not load CookieConsent for returning visitors who already consented, and opens #cookie-settings when clicked before resolve", async () => {
    const { CookieConsent } = await import("@shopblok/ui/organisms/cookie-consent");
    const gate = deferred<typeof CookieConsent>();
    const loader = vi.fn(() => gate.promise);
    resetCookieConsentForTest(loader);

    await mount();
    await act(async () =>
      setVisitor({ cartCount: 0, consent: { analytics: true, marketing: false } }),
    );
    expect(loader).not.toHaveBeenCalled();
    expect(banner()).toBeNull();

    const link = document.createElement("a");
    link.href = `${window.location.origin}/us/privacy#cookie-settings`;
    link.textContent = "Cookie settings";
    document.body.append(link);
    link.focus();

    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(loader).toHaveBeenCalledTimes(1);
    expect(slot("cookie-consent-dialog")).toBeNull();

    await act(async () => {
      gate.resolve(CookieConsent);
      await gate.promise;
    });
    await settle(() => slot("cookie-consent-dialog") !== null);

    // Toggling marketing and saving still persists via onOpenChangeComplete and returns focus.
    await click(toggle("marketing"));
    await click(slot("cookie-consent-dialog-save"));
    await settle(() => slot("cookie-consent-dialog") === null);
    expect(readConsentCookie()).toEqual({ analytics: true, marketing: true });
    expect(document.activeElement).toBe(link);
  });

  it("loads CookieConsent on demand for first-time visitors and retries after a fetch error", async () => {
    const { CookieConsent } = await import("@shopblok/ui/organisms/cookie-consent");
    const first = deferred<typeof CookieConsent>();
    const second = deferred<typeof CookieConsent>();
    const loader = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    resetCookieConsentForTest(loader);

    const link = document.createElement("a");
    link.href = `${window.location.origin}/us/privacy#cookie-settings`;
    link.textContent = "Cookie settings";
    document.body.append(link);

    await mount();
    await act(async () =>
      setVisitor({ cartCount: 0, consent: { analytics: false, marketing: false } }),
    );
    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(loader).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.reject(new Error("chunk failed"));
      await first.promise.catch(() => undefined);
    });
    expect(slot("cookie-consent-dialog")).toBeNull();

    // First-time visitor state triggers a clean retry and renders the banner on resolve.
    await act(async () => setVisitor({ cartCount: 0, consent: null }));
    expect(loader).toHaveBeenCalledTimes(2);
    await act(async () => {
      second.resolve(CookieConsent);
      await second.promise;
    });
    expect(banner()).not.toBeNull();
  });

  it("retries on #cookie-settings clicks after a failed initial load for a first-time visitor (consent: null)", async () => {
    const { CookieConsent } = await import("@shopblok/ui/organisms/cookie-consent");
    const first = deferred<typeof CookieConsent>();
    const second = deferred<typeof CookieConsent>();
    const third = deferred<typeof CookieConsent>();
    const loader = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    resetCookieConsentForTest(loader);

    const link = document.createElement("a");
    link.href = `${window.location.origin}/us/privacy#cookie-settings`;
    link.textContent = "Cookie settings";
    document.body.append(link);

    await mount();
    await act(async () => setVisitor({ cartCount: 0, consent: null }));
    expect(loader).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.reject(new Error("initial chunk failed"));
      await first.promise.catch(() => undefined);
    });
    expect(banner()).toBeNull();

    // Clicking #cookie-settings must retry even though `known === null` kept `needed` true.
    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(loader).toHaveBeenCalledTimes(2);

    // If that retry also fails, `settings.open` resets to false so a subsequent click retries again.
    await act(async () => {
      second.reject(new Error("second chunk failed"));
      await second.promise.catch(() => undefined);
    });
    expect(slot("cookie-consent-dialog")).toBeNull();
    expect(loader).toHaveBeenCalledTimes(2);

    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(loader).toHaveBeenCalledTimes(3);

    await act(async () => {
      third.resolve(CookieConsent);
      await third.promise;
    });
    await settle(() => slot("cookie-consent-dialog") !== null);
    expect(slot("cookie-consent-dialog")).not.toBeNull();
  });
});

describe("the file", () => {
  const source = readFileSync(path.join(import.meta.dirname, "cookie-consent.tsx"), "utf8");

  it("is a client module (it reads a store with a hook)", () => {
    expect(source).toMatch(/^"use client";?$/m);
  });

  it("wraps the ui organism and the store, and nothing else of ours", () => {
    expect(source).toContain('from "@shopblok/ui/organisms/cookie-consent"');
    expect(source).toContain('from "./consent"');
    expect(source).toContain('from "./use-visitor"');
    expect(source).not.toMatch(
      /@shopblok\/(?:fixtures|registry\/(?!contracts)|i18n["'/](?!format))/,
    );
  });

  it("uses no em dash", () => {
    expect(source).not.toContain(String.fromCharCode(0x2014));
  });
});
