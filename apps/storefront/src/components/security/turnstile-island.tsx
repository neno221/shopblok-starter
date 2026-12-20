// M7 D143 (T108): the Turnstile widget's box in a form. All its code is `turnstile-widget.ts`,
// imported once the island has mounted, so no route's first load holds it (D102; `first-load.ts`
// keeps it out); `challenge.tsx` draws the `<noscript>` line on the server.
"use client";

import { useEffect, useRef, useState } from "react";

const DEFAULT_VERIFYING = "Verifying your request…";
const DEFAULT_INTERACTIVE = "Please complete the security check below.";

type TurnstileIslandProps = {
  siteKey: string;
  /** The market's language (`el`, `de`): the widget's own words. */
  language: string;
  /** Status announcements while holding a submit or when interactive verification appears. */
  words?: {
    verifying?: string;
    interactive?: string;
  };
};

export function TurnstileIsland({ siteKey, language, words }: TurnstileIslandProps) {
  const box = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<{ text: string; seq: number }>({ text: "", seq: 0 });
  const verifyingText = words?.verifying ?? DEFAULT_VERIFYING;
  const interactiveText = words?.interactive ?? DEFAULT_INTERACTIVE;

  useEffect(() => {
    const element = box.current;
    const form = element?.closest("form");
    if (!element || !form) return;
    let undo: (() => void) | undefined;
    let stopped = false;
    // Until the widget's module is here, a press is held (never taken as one without scripts) and
    // handed over to it (the review of PR 153); if the module cannot load, it goes as it is.
    let press: { submitter: HTMLElement | null } | undefined;
    const announce = (text: string) => {
      if (stopped) return;
      setStatus((prev) => ({ text, seq: text === "" ? prev.seq : prev.seq + 1 }));
    };
    const hold = (event: SubmitEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      press = { submitter: event.submitter };
      form.setAttribute("aria-busy", "true");
      announce(verifyingText);
    };
    form.addEventListener("submit", hold);
    void import("./turnstile-widget").then(
      ({ attachTurnstile }) => {
        form.removeEventListener("submit", hold);
        if (!stopped) {
          undo = attachTurnstile(element, {
            siteKey,
            language,
            press,
            onStateChange: (next) => {
              if (next === "verifying") announce(verifyingText);
              else if (next === "interactive") announce(interactiveText);
              else announce("");
            },
          });
        }
      },
      () => {
        form.removeEventListener("submit", hold);
        if (press) {
          form.removeAttribute("aria-busy");
          announce("");
        }
        if (!stopped && press) form.requestSubmit(press.submitter);
      },
    );
    return () => {
      stopped = true;
      form.removeEventListener("submit", hold);
      if (press && !undo) form.removeAttribute("aria-busy");
      undo?.();
    };
  }, [siteKey, language, verifyingText, interactiveText]);

  return (
    <>
      <div ref={box} data-slot="turnstile-box" tabIndex={-1} />
      <p role="status" aria-live="polite" data-slot="turnstile-status" className="sr-only">
        {status.text ? <span key={status.seq}>{status.text}</span> : null}
      </p>
    </>
  );
}
