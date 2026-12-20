// M7 D143 (T108): Cloudflare's Turnstile widget inside a form, drawn only when both keys are set
// (`challenge.tsx` passes the site key from `turnstileSiteKey()`). Nothing of it is in a first
// load: `turnstile-island.tsx` imports this module once it has mounted (`first-load.ts` keeps it
// out, marker `shopblok:turnstile`), and Cloudflare's script is fetched on the form's first focus or
// press. The widget renders into the island's box with `appearance: "interaction-only"`, so it
// shows only when Cloudflare asks the visitor to act. Its token goes into the form as
// `cf-turnstile-response`, which the action checks first (`lib/security/turnstile.ts`).
//
// A press of the button before the token is there is held and sent again once it is, so a visitor
// with scripts is never taken as one without them (that path is limited to once an hour). If the
// script cannot load, or the widget fails, the form goes as it is: the server's limits decide then.
// A token is good for one check, so the widget starts again after each sending. The box says
// `data-ready` once it holds the form's presses. Without scripts, `challenge.tsx`'s `<noscript>`
// line says the form can be sent once an hour.

/**
 * `first-load.ts`'s marker for this module: a literal no other source has. The box's `data-ready`
 * holds it, so the bundler keeps it.
 */
export const TURNSTILE_MARKER = "shopblok:turnstile";

const API = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** Below Turnstile's `flexible` minimum, the widget is drawn `compact`. */
const FLEXIBLE_MIN_WIDTH = 300;

type TurnstileOptions = {
  sitekey: string;
  language: string;
  appearance: "interaction-only";
  size: "flexible" | "compact";
  callback: (token: string) => void;
  "error-callback": () => boolean;
  "expired-callback": () => void;
  "unsupported-callback": () => void;
  "before-interactive-callback"?: () => void;
  "after-interactive-callback"?: () => void;
};

type TurnstileApi = {
  render(container: HTMLElement, options: TurnstileOptions): string | null | undefined;
  reset(widget: string): void;
  remove(widget: string): void;
  getResponse(widget: string): string | undefined;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | undefined;

/** Cloudflare's script, once per page (its URL may not be copied or proxied, by Cloudflare's rule). */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile !== undefined) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = API;
    script.async = true;
    script.onload = () =>
      window.turnstile === undefined
        ? reject(new Error("turnstile: the script has no API"))
        : resolve(window.turnstile);
    script.onerror = () => reject(new Error("turnstile: the script did not load"));
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export type TurnstileState = "idle" | "verifying" | "interactive";

export type TurnstileSettings = {
  siteKey: string;
  /** The market's language (`el`, `de`): the widget's own words. */
  language: string;
  /** A press the island held before this module loaded: held here too, and the widget starts. */
  press?: { submitter: HTMLElement | null } | undefined;
  /** Called as Turnstile holds a submit or presents an interactive challenge. */
  onStateChange?: (state: TurnstileState) => void;
};

/**
 * Holds `element`'s form's presses until the widget has a token (see above), and draws the widget
 * into `element` on the form's first focus or press. Returns what undoes it.
 */
export function attachTurnstile(
  element: HTMLElement,
  { siteKey, language, press, onStateChange }: TurnstileSettings,
): () => void {
  const form = element.closest("form");
  if (form === null) return () => undefined;
  let widget: string | undefined;
  let token = "";
  /** Whether the widget cannot give a token: the form then goes without one. */
  let broken = false;
  let held: HTMLElement | null | undefined;
  let stopped = false;

  const setBusy = (busy: boolean) => {
    if (busy) form.setAttribute("aria-busy", "true");
    else form.removeAttribute("aria-busy");
  };
  const release = () => {
    setBusy(false);
    onStateChange?.("idle");
    if (held === undefined) return;
    const submitter = held;
    held = undefined;
    form.requestSubmit(
      submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement
        ? submitter
        : undefined,
    );
  };
  const fail = () => {
    broken = true;
    release();
  };
  const start = () => {
    form.removeEventListener("focusin", start);
    form.removeEventListener("pointerdown", start);
    loadTurnstile()
      .then((api) => {
        if (stopped || widget !== undefined) return;
        widget =
          api.render(element, {
            sitekey: siteKey,
            language,
            appearance: "interaction-only",
            size: element.clientWidth < FLEXIBLE_MIN_WIDTH ? "compact" : "flexible",
            callback: (value) => {
              token = value;
              broken = false;
              release();
            },
            // `true`: handled here, so Turnstile does not log it again.
            "error-callback": () => {
              token = "";
              fail();
              return true;
            },
            "expired-callback": () => {
              token = "";
            },
            "unsupported-callback": fail,
            "before-interactive-callback": () => {
              if (stopped) return;
              onStateChange?.("interactive");
              element.scrollIntoView?.({ block: "nearest" });
              const target = element.querySelector<HTMLElement>("iframe") ?? element;
              target.focus?.();
            },
            "after-interactive-callback": () => {
              if (stopped) return;
              onStateChange?.(held !== undefined ? "verifying" : "idle");
            },
          }) ?? undefined;
        if (widget === undefined) fail();
      })
      .catch(fail);
  };
  const submitted = (event: SubmitEvent) => {
    if (token === "" && !broken) {
      // Not yet: hold the press until the widget answers (React never sees this event).
      event.preventDefault();
      event.stopImmediatePropagation();
      held = event.submitter;
      setBusy(true);
      onStateChange?.("verifying");
      start();
      return;
    }
    // The token is spent on this sending (React has read the form by the next task).
    token = "";
    const id = widget;
    if (id !== undefined && !broken) setTimeout(() => window.turnstile?.reset(id), 0);
  };
  form.addEventListener("focusin", start);
  form.addEventListener("pointerdown", start);
  form.addEventListener("submit", submitted);
  element.dataset.ready = TURNSTILE_MARKER;
  if (press !== undefined) {
    held = press.submitter;
    setBusy(true);
    onStateChange?.("verifying");
    start();
  }
  return () => {
    stopped = true;
    setBusy(false);
    form.removeEventListener("focusin", start);
    form.removeEventListener("pointerdown", start);
    form.removeEventListener("submit", submitted);
    if (widget !== undefined) window.turnstile?.remove(widget);
  };
}
